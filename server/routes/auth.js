const express = require('express');
const crypto = require('node:crypto');
const path = require('node:path');
const multer = require('multer');
const config = require('../config');
const {
  db,
  UPLOADS_DIR,
  createFreshUser,
  getOrCreateDefaultUser,
  safeUser,
  getSettings,
  getUserStorageBytes,
  removeUploadedFile,
  logAudit,
} = require('../db');
const {
  hashSecretAsync,
  verifySecretAsync,
  validatePasswordStrength,
  createSession,
  clearSessionCookie,
  cookieOpts,
  requireAuth,
  requireUnlocked,
  ensureAutoSession,
} = require('../auth');
const {
  createRateLimiter,
  checkPinLockout,
  recordPinFailure,
  resetPinFailures,
  checkLoginLockout,
  recordLoginFailure,
  resetLoginFailures,
  hasValidMagicBytes,
} = require('../security');

const router = express.Router();

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: config.authRateLimitMax,
  keyFn: (req) => `auth:${req.ip}:${String(req.body?.email || '').toLowerCase().slice(0, 60)}`,
  message: 'Too many authentication attempts. Please wait 15 minutes.',
});

const authIpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: Math.max(30, config.authRateLimitMax * 3),
  keyFn: (req) => `auth-ip:${req.ip}`,
  message: 'Too many authentication requests from this network. Please wait 15 minutes.',
});

const avatarStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext) ? ext : '.png';
    cb(null, `avatar-${crypto.randomUUID()}${safeExt}`);
  },
});

const uploadAvatar = multer({
  storage: avatarStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype);
    cb(ok ? null : new Error('Only JPEG, PNG, WebP, or GIF images are allowed'), ok);
  },
});

async function verifyPinWithLockout(user, pin, req) {
  const lockedSec = checkPinLockout(user.id);
  if (lockedSec !== null) {
    return { ok: false, status: 429, error: `Too many wrong PIN attempts. Try again in ${lockedSec}s.`, retryAfterSec: lockedSec };
  }
  const ok = Boolean(pin && /^\d{4}$/.test(pin) && (await verifySecretAsync(pin, user.pin_hash)));
  if (!ok) {
    const fail = recordPinFailure(user.id);
    if (fail.lockedOut) {
      logAudit(user.id, 'PIN_LOCKOUT', `Locked for ${fail.lockoutSec}s after ${fail.fails} failures`, req);
      return { ok: false, status: 429, error: `Too many wrong attempts. PIN locked for ${Math.ceil(fail.lockoutSec / 60)} minutes.` };
    }
    logAudit(user.id, 'PIN_UNLOCK_FAIL', `${fail.remaining} attempt(s) remaining`, req);
    return { ok: false, status: 403, error: `Incorrect PIN code (${fail.remaining} attempt${fail.remaining === 1 ? '' : 's'} left).` };
  }
  resetPinFailures(user.id);
  return { ok: true };
}

router.get('/me', (req, res) => {
  const { user, session } = ensureAutoSession(req, res);
  if (!user) {
    return res.json({ user: null, settings: null, sessionId: null, allowGuestMode: config.allowGuestMode });
  }
  const activeSessions = db.prepare(`SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ?`).get(user.id).cnt;
  const locked = Boolean(user.pin_enabled && session.is_locked);
  return res.json({
    user: safeUser(user, session),
    // Never expose user settings content while session is PIN-locked!
    settings: locked ? null : getSettings(user.id),
    sessionId: session.id,
    activeSessions,
    allowGuestMode: config.allowGuestMode,
  });
});

router.post('/auth/guest', authLimiter, (req, res) => {
  if (!config.allowGuestMode) {
    return res.status(403).json({ error: 'Guest mode is disabled by server configuration.' });
  }
  res.clearCookie('pd_signed_out', { path: '/' });
  res.clearCookie('vj_signed_out', { path: '/' });
  const user = getOrCreateDefaultUser();
  const session = createSession(user.id, req, res);
  logAudit(user.id, 'LOGIN_GUEST', session.device_label, req);
  const activeSessions = db.prepare(`SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ?`).get(user.id).cnt;
  return res.json({
    user: safeUser(user, session),
    settings: user.pin_enabled && session.is_locked ? null : getSettings(user.id),
    sessionId: session.id,
    activeSessions,
  });
});

router.post('/auth/register', authLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const name = String(req.body?.name || '').trim().slice(0, 80);

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  const pwErr = validatePasswordStrength(password);
  if (pwErr) return res.status(400).json({ error: pwErr });

  const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const passwordHash = await hashSecretAsync(password);
  const user = createFreshUser({
    email,
    passwordHash,
    name,
    isGuest: 0,
    seed: false,
  });
  res.clearCookie('pd_signed_out', { path: '/' });
  res.clearCookie('vj_signed_out', { path: '/' });
  const session = createSession(user.id, req, res);
  logAudit(user.id, 'REGISTER', `Created account ${email}`, req);
  return res.status(201).json({
    user: safeUser(user, session),
    settings: getSettings(user.id),
    sessionId: session.id,
    activeSessions: 1,
  });
});

const DUMMY_PASSWORD_HASH = '0123456789abcdef0123456789abcdef:' + '0'.repeat(128);

router.post('/auth/login', authIpLimiter, authLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const lockedSec = checkLoginLockout(email);
  if (lockedSec !== null) {
    return res.status(429).json({
      error: `Too many failed login attempts. Try again in ${Math.ceil(lockedSec / 60)} minute(s).`,
      retryAfterSec: lockedSec,
    });
  }
  const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email);
  // Always run scrypt even when account doesn't exist to mitigate timing user enumeration
  const valid = await verifySecretAsync(password, user?.password_hash || DUMMY_PASSWORD_HASH);
  if (!user || !user.password_hash || !valid) {
    const fail = recordLoginFailure(email);
    if (user) logAudit(user.id, 'LOGIN_FAIL', 'Invalid password attempt', req);
    if (fail.lockedOut) {
      return res.status(429).json({
        error: `Too many failed login attempts. Account paused for ${Math.ceil(fail.lockoutSec / 60)} minutes.`,
        retryAfterSec: fail.lockoutSec,
      });
    }
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  resetLoginFailures(email);
  res.clearCookie('pd_signed_out', { path: '/' });
  res.clearCookie('vj_signed_out', { path: '/' });
  const session = createSession(user.id, req, res);
  logAudit(user.id, 'LOGIN_OK', session.device_label, req);
  const activeSessions = db.prepare(`SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ?`).get(user.id).cnt;
  return res.json({
    user: safeUser(user, session),
    settings: user.pin_enabled && session.is_locked ? null : getSettings(user.id),
    sessionId: session.id,
    activeSessions,
  });
});

router.post('/auth/logout', (req, res) => {
  if (req.session) {
    logAudit(req.user?.id, 'LOGOUT', req.session.device_label, req);
    db.prepare(`DELETE FROM sessions WHERE id = ?`).run(req.session.id);
  }
  clearSessionCookie(res);
  res.cookie('vj_signed_out', '1', cookieOpts(1000 * 60 * 60 * 24 * 365));
  return res.json({ ok: true });
});

router.patch('/profile', requireAuth, requireUnlocked, (req, res) => {
  const fields = [];
  const params = [];

  if (typeof req.body?.name === 'string') {
    fields.push('name = ?');
    params.push(req.body.name.trim().slice(0, 80));
  }
  if (typeof req.body?.gender === 'string') {
    fields.push('gender = ?');
    params.push(req.body.gender.trim().slice(0, 40));
  }
  if (typeof req.body?.age === 'string' || typeof req.body?.age === 'number') {
    fields.push('age = ?');
    params.push(String(req.body.age).trim().slice(0, 20));
  }
  if (typeof req.body?.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.avatarColor)) {
    fields.push('avatar_color = ?');
    params.push(req.body.avatarColor);
  }
  if (typeof req.body?.webauthnEnabled === 'boolean') {
    if (req.body.webauthnEnabled) {
      const cnt = db
        .prepare(`SELECT COUNT(*) AS cnt FROM webauthn_credentials WHERE user_id = ?`)
        .get(req.user.id).cnt;
      if (cnt === 0) {
        return res.status(400).json({ error: 'Register a fingerprint or face device first.' });
      }
    }
    fields.push('webauthn_enabled = ?');
    params.push(req.body.webauthnEnabled ? 1 : 0);
  }

  if (fields.length > 0) {
    fields.push('updated_at = ?');
    params.push(new Date().toISOString());
    params.push(req.user.id);
    db.prepare(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`).run(...params);
  }

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  return res.json({ user: safeUser(updated, req.session) });
});

router.post('/profile/avatar', requireAuth, requireUnlocked, (req, res) => {
  uploadAvatar.single('avatar')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Avatar upload failed' });
    if (!req.file) return res.status(400).json({ error: 'No image file provided' });

    if (!hasValidMagicBytes(req.file.path, req.file.mimetype)) {
      removeUploadedFile(req.file.filename);
      return res.status(400).json({ error: 'Invalid or corrupted image file signature.' });
    }
    const maxBytes = config.maxUserStorageMb * 1024 * 1024;
    if (getUserStorageBytes(req.user.id) + req.file.size > maxBytes) {
      removeUploadedFile(req.file.filename);
      return res.status(413).json({
        error: `Storage limit reached (${config.maxUserStorageMb} MB). Delete old voice notes or export a backup to free space.`,
      });
    }

    if (req.user.avatar_url && req.user.avatar_url.startsWith('/uploads/')) {
      removeUploadedFile(req.user.avatar_url.replace('/uploads/', ''));
    }
    const avatarUrl = `/uploads/${req.file.filename}`;
    db.prepare(`UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?`).run(
      avatarUrl,
      new Date().toISOString(),
      req.user.id
    );
    const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
    return res.json({ user: safeUser(updated, req.session) });
  });
});

router.delete('/profile/avatar', requireAuth, requireUnlocked, (req, res) => {
  if (req.user.avatar_url && req.user.avatar_url.startsWith('/uploads/')) {
    removeUploadedFile(req.user.avatar_url.replace('/uploads/', ''));
  }
  db.prepare(`UPDATE users SET avatar_url = NULL, updated_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    req.user.id
  );
  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  return res.json({ user: safeUser(updated, req.session) });
});

router.post('/profile/unlink-google', requireAuth, requireUnlocked, (req, res) => {
  if (!req.user.is_guest && !req.user.password_hash) {
    return res.status(400).json({
      error: 'Cannot unlink Google because it is your only sign-in method. Delete account or add a password first.',
    });
  }
  db.prepare(`
    UPDATE users
    SET google_sub = NULL, firebase_uid = NULL, google_linked = 0, google_email = NULL, google_picture = NULL, updated_at = ?
    WHERE id = ?
  `).run(new Date().toISOString(), req.user.id);
  logAudit(req.user.id, 'GOOGLE_UNLINKED', req.user.google_email || '', req);
  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  return res.json({ user: safeUser(updated, req.session) });
});

router.delete('/profile', requireAuth, requireUnlocked, async (req, res) => {
  if (req.user.pin_enabled && req.user.pin_hash) {
    const check = await verifyPinWithLockout(req.user, String(req.body?.pin || '').trim(), req);
    if (!check.ok) return res.status(check.status).json({ error: check.error });
  } else if (req.user.password_hash) {
    const currentPassword = String(req.body?.currentPassword || '');
    if (!currentPassword) {
      return res.status(400).json({ error: 'Enter your account password to confirm deletion.' });
    }
    const valid = await verifySecretAsync(currentPassword, req.user.password_hash);
    if (!valid) {
      logAudit(req.user.id, 'DELETE_ACCOUNT_FAIL', 'Invalid password confirmation', req);
      return res.status(401).json({ error: 'Incorrect password.' });
    }
  } else if (!req.user.is_guest) {
    const confirmText = String(req.body?.confirmDelete || '').trim().toUpperCase();
    if (confirmText !== 'DELETE') {
      return res.status(400).json({ error: 'Type DELETE to confirm permanent account deletion.' });
    }
  }
  const attachments = db.prepare(`SELECT filename FROM attachments WHERE user_id = ?`).all(req.user.id);
  for (const a of attachments) removeUploadedFile(a.filename);
  if (req.user.avatar_url && req.user.avatar_url.startsWith('/uploads/')) {
    removeUploadedFile(req.user.avatar_url.replace('/uploads/', ''));
  }
  db.prepare(`DELETE FROM users WHERE id = ?`).run(req.user.id);
  clearSessionCookie(res);
  res.cookie('vj_signed_out', '1', cookieOpts(1000 * 60 * 60 * 24 * 365));
  return res.json({ ok: true });
});

router.get('/sessions', requireAuth, requireUnlocked, (req, res) => {
  const rows = db
    .prepare(`SELECT id, device_label, is_locked, created_at, last_active_at, expires_at FROM sessions WHERE user_id = ? ORDER BY last_active_at DESC`)
    .all(req.user.id);
  return res.json({
    sessions: rows.map((r) => ({
      id: r.id,
      deviceLabel: r.device_label,
      isCurrent: r.id === req.session.id,
      isLocked: Boolean(r.is_locked),
      createdAt: r.created_at,
      lastActiveAt: r.last_active_at,
      expiresAt: r.expires_at,
    })),
  });
});

router.delete('/sessions/:id', requireAuth, requireUnlocked, (req, res) => {
  const targetId = req.params.id;
  db.prepare(`DELETE FROM sessions WHERE id = ? AND user_id = ?`).run(targetId, req.user.id);
  logAudit(req.user.id, 'SESSION_REVOKED', targetId === req.session.id ? 'Current session' : `Session ${targetId.slice(0, 8)}`, req);
  if (targetId === req.session.id) clearSessionCookie(res);
  const activeSessions = db.prepare(`SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ?`).get(req.user.id).cnt;
  return res.json({ ok: true, activeSessions, signedOutCurrent: targetId === req.session.id });
});

router.post('/security/password', requireAuth, requireUnlocked, authLimiter, async (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  if (!req.user.email || !req.user.password_hash) {
    return res.status(400).json({ error: 'Password changes are only available for email accounts.' });
  }
  if (!(await verifySecretAsync(currentPassword, req.user.password_hash))) {
    logAudit(req.user.id, 'PASSWORD_CHANGE_FAIL', 'Wrong current password', req);
    return res.status(403).json({ error: 'Current password is incorrect.' });
  }
  const pwErr = validatePasswordStrength(newPassword);
  if (pwErr) return res.status(400).json({ error: pwErr });

  db.prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`).run(
    await hashSecretAsync(newPassword),
    new Date().toISOString(),
    req.user.id
  );
  // Revoke all OTHER active sessions after password change!
  db.prepare(`DELETE FROM sessions WHERE user_id = ? AND id != ?`).run(req.user.id, req.session.id);
  logAudit(req.user.id, 'PASSWORD_CHANGED', 'Other sessions revoked', req);
  return res.json({ ok: true });
});

router.post('/security/pin', requireAuth, requireUnlocked, async (req, res) => {
  const pin = String(req.body?.pin || '').trim();
  const currentPin = String(req.body?.currentPin || '').trim();
  if (!/^\d{4}$/.test(pin)) {
    return res.status(400).json({ error: 'PIN must be exactly 4 digits.' });
  }
  const isChanging = Boolean(req.user.pin_enabled && req.user.pin_hash);
  if (isChanging) {
    const check = await verifyPinWithLockout(req.user, currentPin, req);
    if (!check.ok) return res.status(check.status).json({ error: check.error });
  }
  const pinHash = await hashSecretAsync(pin);
  db.prepare(`UPDATE users SET pin_hash = ?, pin_enabled = 1, updated_at = ? WHERE id = ?`).run(
    pinHash,
    new Date().toISOString(),
    req.user.id
  );
  db.prepare(`UPDATE sessions SET is_locked = 0 WHERE id = ?`).run(req.session.id);
  resetPinFailures(req.user.id);
  logAudit(req.user.id, isChanging ? 'PIN_CHANGED' : 'PIN_SET', req.session.device_label, req);
  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.session.id);
  return res.json({ user: safeUser(updated, session) });
});

router.post('/security/pin/disable', requireAuth, requireUnlocked, async (req, res) => {
  const pin = String(req.body?.pin || '').trim();
  if (req.user.pin_enabled && req.user.pin_hash) {
    const check = await verifyPinWithLockout(req.user, pin, req);
    if (!check.ok) return res.status(check.status).json({ error: check.error });
  }
  db.prepare(`UPDATE users SET pin_hash = NULL, pin_enabled = 0, updated_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    req.user.id
  );
  db.prepare(`UPDATE sessions SET is_locked = 0 WHERE user_id = ?`).run(req.user.id);
  logAudit(req.user.id, 'PIN_DISABLED', req.session.device_label, req);
  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.session.id);
  return res.json({ user: safeUser(updated, session) });
});

router.post('/security/pin/verify', requireAuth, async (req, res) => {
  const pin = String(req.body?.pin || '').trim();
  if (!req.user.pin_enabled || !req.user.pin_hash) {
    db.prepare(`UPDATE sessions SET is_locked = 0 WHERE id = ?`).run(req.session.id);
    return res.json({ ok: true, settings: getSettings(req.user.id) });
  }
  const check = await verifyPinWithLockout(req.user, pin, req);
  if (!check.ok) {
    return res.status(check.status).json({ error: check.error, retryAfterSec: check.retryAfterSec });
  }
  db.prepare(`UPDATE sessions SET is_locked = 0 WHERE id = ?`).run(req.session.id);
  logAudit(req.user.id, 'PIN_UNLOCK_OK', req.session.device_label, req);
  return res.json({ ok: true, settings: getSettings(req.user.id) });
});

router.post('/security/lock', requireAuth, (req, res) => {
  if (!req.user.pin_enabled) {
    return res.status(400).json({ error: 'Set a PIN code first.' });
  }
  db.prepare(`UPDATE sessions SET is_locked = 1 WHERE id = ?`).run(req.session.id);
  logAudit(req.user.id, 'PIN_LOCK', req.session.device_label, req);
  return res.json({ ok: true, isLocked: true });
});

router.post('/security/unlock', requireAuth, (_req, res) => {
  return res.status(403).json({
    error: 'Use your 4-digit PIN or verified WebAuthn biometric flow (/api/security/webauthn/unlock/*) to unlock.',
  });
});

router.get('/security/audit', requireAuth, requireUnlocked, (req, res) => {
  const rows = db
    .prepare(`SELECT id, action, detail, ip, user_agent, created_at FROM audit_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
    .all(req.user.id);
  return res.json({
    logs: rows.map((r) => ({
      id: r.id,
      action: r.action,
      detail: r.detail,
      ip: r.ip,
      createdAt: r.created_at,
    })),
  });
});

module.exports = router;
