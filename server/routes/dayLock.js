const express = require('express');
const crypto = require('node:crypto');
const config = require('../config');
const { db, safeUser, logAudit } = require('../db');
const { hashSecretAsync, verifySecretAsync, hashToken, requireAuth, requireUnlocked } = require('../auth');
const { createRateLimiter } = require('../security');
const { isValidDateKey, validateLockPassword, maskEmail } = require('../dayLock');
const { getMailStatus, isMailConfigured, sendMail } = require('../mailer');

const router = express.Router();

// Must work even if global PIN is already locked so auto-lock / tab-close always clears day & past-edit unlocks!
router.post('/security/lock-all', requireAuth, (req, res) => {
  db.prepare(`DELETE FROM session_unlocked_entries WHERE session_id = ?`).run(req.session.id);
  db.prepare(`DELETE FROM session_unlocked_dates WHERE session_id = ?`).run(req.session.id);
  db.prepare(`UPDATE sessions SET past_edit_unlocked = 0 WHERE id = ?`).run(req.session.id);
  if (req.user.pin_enabled) {
    db.prepare(`UPDATE sessions SET is_locked = 1 WHERE id = ?`).run(req.session.id);
  }
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 40) : 'manual';
  logAudit(req.user.id, 'LOCK_ALL', reason, req);
  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.session.id);
  return res.json({ ok: true, user: safeUser(updated, session) });
});

router.use(requireAuth, requireUnlocked);

const forgotLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 4,
  keyFn: (req) => `daylock-forgot:${req.user.id}:${req.ip}`,
  message: 'Too many reset code requests. Please wait 15 minutes and try again.',
});

function checkDayLockLockout(userId) {
  const rec = db.prepare(`SELECT fails, locked_until FROM day_lock_attempts WHERE user_id = ?`).get(userId);
  if (!rec) return null;
  const now = Date.now();
  if (rec.locked_until && now < rec.locked_until) {
    return Math.ceil((rec.locked_until - now) / 1000);
  }
  if (rec.locked_until && now >= rec.locked_until) {
    db.prepare(`DELETE FROM day_lock_attempts WHERE user_id = ?`).run(userId);
  }
  return null;
}

function recordDayLockFailure(userId) {
  const now = Date.now();
  const prev = db.prepare(`SELECT fails, locked_until FROM day_lock_attempts WHERE user_id = ?`).get(userId);
  const fails = prev && (!prev.locked_until || now >= prev.locked_until) ? Number(prev.fails) + 1 : 1;
  let lockedUntil = 0;
  let lockedOut = false;
  if (fails >= config.pinMaxAttempts) {
    lockedUntil = now + config.pinLockoutMs;
    lockedOut = true;
  }
  db.prepare(`
    INSERT INTO day_lock_attempts (user_id, fails, locked_until, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      fails = excluded.fails,
      locked_until = excluded.locked_until,
      updated_at = excluded.updated_at
  `).run(userId, fails, lockedUntil, now);
  return {
    fails,
    remaining: Math.max(0, config.pinMaxAttempts - fails),
    lockedOut,
    lockoutSec: Math.ceil(config.pinLockoutMs / 1000),
  };
}

function resetDayLockFailures(userId) {
  db.prepare(`DELETE FROM day_lock_attempts WHERE user_id = ?`).run(userId);
}

async function verifyDayLockPassword(user, password, req) {
  const lockedSec = checkDayLockLockout(user.id);
  if (lockedSec !== null) {
    return {
      ok: false,
      status: 429,
      error: `Too many wrong lock password attempts. Try again in ${lockedSec}s.`,
      retryAfterSec: lockedSec,
    };
  }
  const valid = Boolean(password && user.day_lock_hash && (await verifySecretAsync(password, user.day_lock_hash)));
  if (!valid) {
    const fail = recordDayLockFailure(user.id);
    if (fail.lockedOut) {
      logAudit(user.id, 'DAY_LOCK_LOCKOUT', `Locked for ${fail.lockoutSec}s after ${fail.fails} failures`, req);
      return {
        ok: false,
        status: 429,
        error: `Too many wrong attempts. Day lock is paused for ${Math.ceil(fail.lockoutSec / 60)} minutes.`,
      };
    }
    logAudit(user.id, 'DAY_LOCK_FAIL', `${fail.remaining} attempt(s) remaining`, req);
    return {
      ok: false,
      status: 403,
      error: `Incorrect day-lock password (${fail.remaining} attempt${fail.remaining === 1 ? '' : 's'} left).`,
    };
  }
  resetDayLockFailures(user.id);
  return { ok: true };
}

router.get('/security/mail-status', (_req, res) => {
  return res.json(getMailStatus());
});

router.get('/security/entry-lock', (req, res) => {
  const user = db.prepare(`SELECT day_lock_hash, day_lock_enabled, email, google_email FROM users WHERE id = ?`).get(req.user.id);
  const lockedEntryIds = db
    .prepare(`SELECT entry_id FROM locked_entries WHERE user_id = ? ORDER BY created_at ASC`)
    .all(req.user.id)
    .map((r) => r.entry_id);
  const unlockedEntryIds = db
    .prepare(`SELECT entry_id FROM session_unlocked_entries WHERE session_id = ? ORDER BY unlocked_at ASC`)
    .all(req.session.id)
    .map((r) => r.entry_id);
  return res.json({
    hasPassword: Boolean(user?.day_lock_enabled && user?.day_lock_hash),
    lockedEntryIds,
    unlockedEntryIds,
    mail: getMailStatus(),
    recoveryEmail: maskEmail(user?.email || user?.google_email || ''),
    hasRecoveryEmail: Boolean(user?.email || user?.google_email),
  });
});

async function handleSetEntryLockPassword(req, res) {
  const newPassword = String(req.body?.newPassword || '');
  const currentPassword = String(req.body?.currentPassword || '');
  const err = validateLockPassword(newPassword);
  if (err) return res.status(400).json({ error: err });

  const isChanging = Boolean(req.user.day_lock_enabled && req.user.day_lock_hash);
  if (isChanging) {
    const check = await verifyDayLockPassword(req.user, currentPassword, req);
    if (!check.ok) return res.status(check.status).json({ error: check.error, retryAfterSec: check.retryAfterSec });
  }

  db.prepare(`UPDATE users SET day_lock_hash = ?, day_lock_enabled = 1, updated_at = ? WHERE id = ?`).run(
    await hashSecretAsync(newPassword),
    new Date().toISOString(),
    req.user.id
  );
  resetDayLockFailures(req.user.id);
  logAudit(req.user.id, isChanging ? 'ENTRY_LOCK_PW_CHANGED' : 'ENTRY_LOCK_PW_SET', req.session.device_label, req);

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.session.id);
  return res.json({ ok: true, user: safeUser(updated, session) });
}

router.post('/security/entry-lock/password', handleSetEntryLockPassword);

router.post('/security/entry-lock/toggle', async (req, res) => {
  const entryId = String(req.body?.entryId || '').trim();
  const locked = Boolean(req.body?.locked);
  const password = String(req.body?.password || '');
  if (!entryId) return res.status(400).json({ error: 'Missing entryId.' });

  const entry = db.prepare(`SELECT id FROM entries WHERE id = ? AND user_id = ?`).get(entryId, req.user.id);
  if (!entry) return res.status(404).json({ error: 'Entry not found.' });

  if (locked) {
    if (!req.user.day_lock_enabled || !req.user.day_lock_hash) {
      return res.status(400).json({ error: 'Set an entry-lock password first.', needsPassword: true });
    }
    const nowIso = new Date().toISOString();
    db.prepare(`INSERT OR IGNORE INTO locked_entries (user_id, entry_id, created_at) VALUES (?, ?, ?)`).run(
      req.user.id,
      entryId,
      nowIso
    );
    // Lock immediately in this session so user sees protection take effect right away
    db.prepare(`DELETE FROM session_unlocked_entries WHERE session_id = ? AND entry_id = ?`).run(req.session.id, entryId);
    logAudit(req.user.id, 'ENTRY_LOCK_ENABLED', entryId, req);
  } else {
    const unlockedNow = db
      .prepare(`SELECT 1 FROM session_unlocked_entries WHERE session_id = ? AND entry_id = ?`)
      .get(req.session.id, entryId);
    if (!unlockedNow) {
      const check = await verifyDayLockPassword(req.user, password, req);
      if (!check.ok) return res.status(check.status).json({ error: check.error, retryAfterSec: check.retryAfterSec });
    }
    db.prepare(`DELETE FROM locked_entries WHERE user_id = ? AND entry_id = ?`).run(req.user.id, entryId);
    db.prepare(`DELETE FROM session_unlocked_entries WHERE session_id = ? AND entry_id = ?`).run(req.session.id, entryId);
    logAudit(req.user.id, 'ENTRY_LOCK_DISABLED', entryId, req);
  }

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.session.id);
  return res.json({ ok: true, user: safeUser(updated, session) });
});

router.post('/security/entry-lock/unlock', async (req, res) => {
  const entryId = String(req.body?.entryId || '').trim();
  const unlockAll = Boolean(req.body?.unlockAll);
  const password = String(req.body?.password || '');

  if (!unlockAll && !entryId) {
    return res.status(400).json({ error: 'Missing entryId.' });
  }
  if (!unlockAll) {
    const entry = db.prepare(`SELECT id FROM entries WHERE id = ? AND user_id = ?`).get(entryId, req.user.id);
    if (!entry) return res.status(404).json({ error: 'Entry not found.' });
  }

  const check = await verifyDayLockPassword(req.user, password, req);
  if (!check.ok) return res.status(check.status).json({ error: check.error, retryAfterSec: check.retryAfterSec });

  const nowIso = new Date().toISOString();
  if (unlockAll) {
    const lockedRows = db.prepare(`SELECT entry_id FROM locked_entries WHERE user_id = ?`).all(req.user.id);
    const ins = db.prepare(`INSERT OR IGNORE INTO session_unlocked_entries (session_id, entry_id, unlocked_at) VALUES (?, ?, ?)`);
    for (const r of lockedRows) ins.run(req.session.id, r.entry_id, nowIso);
    logAudit(req.user.id, 'ENTRY_LOCK_UNLOCKED_ALL', req.session.device_label, req);
  } else {
    db.prepare(`INSERT OR IGNORE INTO session_unlocked_entries (session_id, entry_id, unlocked_at) VALUES (?, ?, ?)`).run(
      req.session.id,
      entryId,
      nowIso
    );
    logAudit(req.user.id, 'ENTRY_LOCK_UNLOCKED', entryId, req);
  }

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.session.id);
  return res.json({ ok: true, user: safeUser(updated, session) });
});

router.post('/security/entry-lock/relock', (req, res) => {
  const entryId = String(req.body?.entryId || '').trim();
  if (entryId) {
    db.prepare(`DELETE FROM session_unlocked_entries WHERE session_id = ? AND entry_id = ?`).run(req.session.id, entryId);
  } else {
    db.prepare(`DELETE FROM session_unlocked_entries WHERE session_id = ?`).run(req.session.id);
  }
  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.session.id);
  return res.json({ ok: true, user: safeUser(updated, session) });
});

router.get('/security/day-lock', (req, res) => {
  const user = db.prepare(`SELECT day_lock_hash, day_lock_enabled, email, google_email FROM users WHERE id = ?`).get(req.user.id);
  const lockedEntryIds = db
    .prepare(`SELECT entry_id FROM locked_entries WHERE user_id = ? ORDER BY created_at ASC`)
    .all(req.user.id)
    .map((r) => r.entry_id);
  const unlockedEntryIds = db
    .prepare(`SELECT entry_id FROM session_unlocked_entries WHERE session_id = ? ORDER BY unlocked_at ASC`)
    .all(req.session.id)
    .map((r) => r.entry_id);
  return res.json({
    hasPassword: Boolean(user?.day_lock_enabled && user?.day_lock_hash),
    lockedDates: [],
    unlockedDates: [],
    lockedEntryIds,
    unlockedEntryIds,
    mail: getMailStatus(),
    recoveryEmail: maskEmail(user?.email || user?.google_email || ''),
    hasRecoveryEmail: Boolean(user?.email || user?.google_email),
  });
});

router.post('/security/day-lock/password', handleSetEntryLockPassword);

router.post('/security/day-lock/toggle', (_req, res) => {
  return res.status(400).json({ error: 'Locks are now per-entry instead of per-day. Use /api/security/entry-lock/toggle.' });
});

router.post('/security/day-lock/unlock', async (req, res) => {
  const dateKey = String(req.body?.date || '').trim();
  const unlockAll = Boolean(req.body?.unlockAll);
  const password = String(req.body?.password || '');

  if (!unlockAll && !isValidDateKey(dateKey)) {
    return res.status(400).json({ error: 'Invalid date (expected YYYY-MM-DD).' });
  }
  const check = await verifyDayLockPassword(req.user, password, req);
  if (!check.ok) return res.status(check.status).json({ error: check.error, retryAfterSec: check.retryAfterSec });

  const nowIso = new Date().toISOString();
  const ins = db.prepare(`INSERT OR IGNORE INTO session_unlocked_entries (session_id, entry_id, unlocked_at) VALUES (?, ?, ?)`);
  if (unlockAll) {
    const lockedRows = db.prepare(`SELECT entry_id FROM locked_entries WHERE user_id = ?`).all(req.user.id);
    for (const r of lockedRows) ins.run(req.session.id, r.entry_id, nowIso);
  } else {
    const rows = db
      .prepare(`SELECT id FROM entries WHERE user_id = ? AND substr(entry_date, 1, 10) = ?`)
      .all(req.user.id, dateKey);
    for (const r of rows) ins.run(req.session.id, r.id, nowIso);
  }
  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.session.id);
  return res.json({ ok: true, user: safeUser(updated, session) });
});

router.post('/security/day-lock/relock', (req, res) => {
  db.prepare(`DELETE FROM session_unlocked_entries WHERE session_id = ?`).run(req.session.id);
  db.prepare(`DELETE FROM session_unlocked_dates WHERE session_id = ?`).run(req.session.id);
  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.session.id);
  return res.json({ ok: true, user: safeUser(updated, session) });
});

// Safe Email OTP Recovery — NEVER sends plaintext passwords!
async function handleEntryLockForgot(req, res) {
  if (!isMailConfigured()) {
    return res.status(503).json({
      error: 'Email recovery is not configured on this server yet. Add SMTP_* (Gmail App Password) or RESEND_API_KEY to .env.',
    });
  }
  const recipient = String(req.user.email || req.user.google_email || '').trim().toLowerCase();
  if (!recipient || !recipient.includes('@')) {
    return res.status(400).json({
      error: 'No email address is linked to this account. Add or link an email first.',
    });
  }

  // Cleanup expired tokens
  db.prepare(`DELETE FROM lock_reset_tokens WHERE expires_at <= ?`).run(new Date().toISOString());
  // Invalidate prior unused tokens for this user
  db.prepare(`DELETE FROM lock_reset_tokens WHERE user_id = ? AND purpose = 'day_lock' AND used_at IS NULL`).run(req.user.id);

  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashToken(`${req.user.id}:${code}`);
  const id = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO lock_reset_tokens (id, user_id, code_hash, purpose, attempts, expires_at, used_at, created_at)
    VALUES (?, ?, ?, 'day_lock', 0, ?, NULL, ?)
  `).run(id, req.user.id, codeHash, expiresAt, now.toISOString());

  try {
    await sendMail({
      to: recipient,
      subject: 'Velvet Journal — Your Entry-Lock Reset Code',
      text:
        `Hello${req.user.name ? ` ${req.user.name}` : ''},\n\n` +
        `Your 6-digit Velvet Journal entry-lock reset code is: ${code}\n\n` +
        `This code expires in 10 minutes and can only be used once.\n` +
        `For your security, Velvet Journal never stores or emails your old password in plain text.\n\n` +
        `If you didn't request this, you can safely ignore this email.`,
      html:
        `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#161221;color:#f4f0ff;border-radius:14px;">` +
        `<h2 style="margin:0 0 10px;color:#b78aff;">Velvet Journal</h2>` +
        `<p style="color:#d6cef0;line-height:1.5;">Use this one-time 6-digit code to set a new <strong>entry-lock password</strong>:</p>` +
        `<div style="font-size:32px;letter-spacing:8px;font-weight:700;text-align:center;padding:16px;margin:16px 0;background:#241e35;border-radius:10px;color:#ffffff;">${code}</div>` +
        `<p style="font-size:13px;color:#a89ec9;">Expires in <strong>10 minutes</strong>. For your security, Velvet Journal never stores or emails your old password in plain text.</p>` +
        `</div>`,
    });
  } catch (err) {
    db.prepare(`DELETE FROM lock_reset_tokens WHERE id = ?`).run(id);
    console.error('Mail delivery error:', err.message);
    return res.status(502).json({
      error: 'Could not send reset email. Check SMTP/Resend credentials on the server.',
    });
  }

  logAudit(req.user.id, 'ENTRY_LOCK_RESET_REQUESTED', maskEmail(recipient), req);
  return res.json({
    ok: true,
    maskedEmail: maskEmail(recipient),
    expiresInSec: 600,
    appPublicUrl: config.appPublicUrl,
  });
}

router.post('/security/entry-lock/forgot', forgotLimiter, handleEntryLockForgot);
router.post('/security/day-lock/forgot', forgotLimiter, handleEntryLockForgot);

async function handleEntryLockReset(req, res) {
  const code = String(req.body?.code || '').replace(/\s+/g, '');
  const newPassword = String(req.body?.newPassword || '');
  if (!/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: 'Enter the 6-digit code from your email.' });
  }
  const pwErr = validateLockPassword(newPassword);
  if (pwErr) return res.status(400).json({ error: pwErr });

  const token = db
    .prepare(`SELECT * FROM lock_reset_tokens WHERE user_id = ? AND purpose = 'day_lock' AND used_at IS NULL ORDER BY created_at DESC LIMIT 1`)
    .get(req.user.id);

  if (!token || Date.parse(token.expires_at) <= Date.now()) {
    return res.status(400).json({ error: 'Reset code expired or not found. Request a new code.' });
  }
  if (Number(token.attempts) >= 5) {
    db.prepare(`DELETE FROM lock_reset_tokens WHERE id = ?`).run(token.id);
    return res.status(429).json({ error: 'Too many invalid attempts. Request a new reset code.' });
  }

  const providedHash = Buffer.from(hashToken(`${req.user.id}:${code}`), 'hex');
  const expectedHash = Buffer.from(token.code_hash, 'hex');
  const matches = providedHash.length === expectedHash.length && crypto.timingSafeEqual(providedHash, expectedHash);
  if (!matches) {
    const nextAttempts = Number(token.attempts) + 1;
    db.prepare(`UPDATE lock_reset_tokens SET attempts = ? WHERE id = ?`).run(nextAttempts, token.id);
    const left = Math.max(0, 5 - nextAttempts);
    return res.status(403).json({ error: `Incorrect reset code (${left} attempt${left === 1 ? '' : 's'} left).` });
  }

  const nowIso = new Date().toISOString();
  db.prepare(`UPDATE lock_reset_tokens SET used_at = ? WHERE id = ?`).run(nowIso, token.id);
  db.prepare(`UPDATE users SET day_lock_hash = ?, day_lock_enabled = 1, updated_at = ? WHERE id = ?`).run(
    await hashSecretAsync(newPassword),
    nowIso,
    req.user.id
  );
  resetDayLockFailures(req.user.id);
  logAudit(req.user.id, 'ENTRY_LOCK_RESET_VIA_EMAIL', req.session.device_label, req);

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.session.id);
  return res.json({ ok: true, user: safeUser(updated, session) });
}

router.post('/security/entry-lock/reset', handleEntryLockReset);
router.post('/security/day-lock/reset', handleEntryLockReset);

// ---------------------------------------------------------------------------
// Past-Date Edit Lock (Read-only review of past dates unless unlocked!)
// ---------------------------------------------------------------------------
function checkPastEditLockout(userId) {
  const rec = db.prepare(`SELECT fails, locked_until FROM past_edit_lock_attempts WHERE user_id = ?`).get(userId);
  if (!rec) return null;
  const now = Date.now();
  if (rec.locked_until && now < rec.locked_until) {
    return Math.ceil((rec.locked_until - now) / 1000);
  }
  if (rec.locked_until && now >= rec.locked_until) {
    db.prepare(`DELETE FROM past_edit_lock_attempts WHERE user_id = ?`).run(userId);
  }
  return null;
}

function recordPastEditFailure(userId) {
  const now = Date.now();
  const prev = db.prepare(`SELECT fails, locked_until FROM past_edit_lock_attempts WHERE user_id = ?`).get(userId);
  const fails = prev && (!prev.locked_until || now >= prev.locked_until) ? Number(prev.fails) + 1 : 1;
  let lockedUntil = 0;
  let lockedOut = false;
  if (fails >= config.pinMaxAttempts) {
    lockedUntil = now + config.pinLockoutMs;
    lockedOut = true;
  }
  db.prepare(`
    INSERT INTO past_edit_lock_attempts (user_id, fails, locked_until, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      fails = excluded.fails,
      locked_until = excluded.locked_until,
      updated_at = excluded.updated_at
  `).run(userId, fails, lockedUntil, now);
  return {
    fails,
    remaining: Math.max(0, config.pinMaxAttempts - fails),
    lockedOut,
    lockoutSec: Math.ceil(config.pinLockoutMs / 1000),
  };
}

function resetPastEditFailures(userId) {
  db.prepare(`DELETE FROM past_edit_lock_attempts WHERE user_id = ?`).run(userId);
}

async function verifyPastEditPassword(user, password, req) {
  const lockedSec = checkPastEditLockout(user.id);
  if (lockedSec !== null) {
    return {
      ok: false,
      status: 429,
      error: `Too many wrong edit-lock password attempts. Try again in ${lockedSec}s.`,
      retryAfterSec: lockedSec,
    };
  }
  const valid = Boolean(password && user.past_edit_lock_hash && (await verifySecretAsync(password, user.past_edit_lock_hash)));
  if (!valid) {
    const fail = recordPastEditFailure(user.id);
    if (fail.lockedOut) {
      logAudit(user.id, 'PAST_EDIT_LOCKOUT', `Locked for ${fail.lockoutSec}s`, req);
      return {
        ok: false,
        status: 429,
        error: `Too many wrong attempts. Past-edit unlock is paused for ${Math.ceil(fail.lockoutSec / 60)} minutes.`,
      };
    }
    logAudit(user.id, 'PAST_EDIT_FAIL', `${fail.remaining} attempt(s) remaining`, req);
    return {
      ok: false,
      status: 403,
      error: `Incorrect past-date edit password (${fail.remaining} attempt${fail.remaining === 1 ? '' : 's'} left).`,
    };
  }
  resetPastEditFailures(user.id);
  return { ok: true };
}

router.post('/security/past-edit/password', async (req, res) => {
  const newPassword = String(req.body?.newPassword || '');
  const currentPassword = String(req.body?.currentPassword || '');
  const err = validateLockPassword(newPassword);
  if (err) return res.status(400).json({ error: err });

  const isChanging = Boolean(req.user.past_edit_lock_enabled && req.user.past_edit_lock_hash);
  if (isChanging) {
    const check = await verifyPastEditPassword(req.user, currentPassword, req);
    if (!check.ok) return res.status(check.status).json({ error: check.error, retryAfterSec: check.retryAfterSec });
  }

  db.prepare(`UPDATE users SET past_edit_lock_hash = ?, past_edit_lock_enabled = 1, updated_at = ? WHERE id = ?`).run(
    await hashSecretAsync(newPassword),
    new Date().toISOString(),
    req.user.id
  );
  // Start locked so the user immediately sees past dates become read-only
  db.prepare(`UPDATE sessions SET past_edit_unlocked = 0 WHERE id = ?`).run(req.session.id);
  resetPastEditFailures(req.user.id);
  logAudit(req.user.id, isChanging ? 'PAST_EDIT_PW_CHANGED' : 'PAST_EDIT_PW_SET', req.session.device_label, req);

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.session.id);
  return res.json({ ok: true, user: safeUser(updated, session) });
});

router.post('/security/past-edit/disable', async (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  if (req.user.past_edit_lock_enabled && req.user.past_edit_lock_hash) {
    const check = await verifyPastEditPassword(req.user, currentPassword, req);
    if (!check.ok) return res.status(check.status).json({ error: check.error, retryAfterSec: check.retryAfterSec });
  }
  db.prepare(`UPDATE users SET past_edit_lock_hash = NULL, past_edit_lock_enabled = 0, updated_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    req.user.id
  );
  db.prepare(`UPDATE sessions SET past_edit_unlocked = 0 WHERE user_id = ?`).run(req.user.id);
  resetPastEditFailures(req.user.id);
  logAudit(req.user.id, 'PAST_EDIT_LOCK_DISABLED', req.session.device_label, req);

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.session.id);
  return res.json({ ok: true, user: safeUser(updated, session) });
});

router.post('/security/past-edit/unlock', async (req, res) => {
  const password = String(req.body?.password || '');
  const check = await verifyPastEditPassword(req.user, password, req);
  if (!check.ok) return res.status(check.status).json({ error: check.error, retryAfterSec: check.retryAfterSec });
  db.prepare(`UPDATE sessions SET past_edit_unlocked = 1 WHERE id = ?`).run(req.session.id);
  logAudit(req.user.id, 'PAST_EDIT_UNLOCKED', req.session.device_label, req);

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.session.id);
  return res.json({ ok: true, user: safeUser(updated, session) });
});

router.post('/security/past-edit/relock', (req, res) => {
  db.prepare(`UPDATE sessions SET past_edit_unlocked = 0 WHERE id = ?`).run(req.session.id);
  logAudit(req.user.id, 'PAST_EDIT_RELOCKED', req.session.device_label, req);

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.session.id);
  return res.json({ ok: true, user: safeUser(updated, session) });
});

router.post('/security/past-edit/forgot', forgotLimiter, async (req, res) => {
  if (!isMailConfigured()) {
    return res.status(503).json({
      error: 'Email recovery is not configured on this server yet. Add SMTP_* or RESEND_API_KEY to .env.',
    });
  }
  const recipient = String(req.user.email || req.user.google_email || '').trim().toLowerCase();
  if (!recipient || !recipient.includes('@')) {
    return res.status(400).json({ error: 'No email address is linked to this account.' });
  }
  db.prepare(`DELETE FROM lock_reset_tokens WHERE expires_at <= ?`).run(new Date().toISOString());
  db.prepare(`DELETE FROM lock_reset_tokens WHERE user_id = ? AND purpose = 'past_edit_lock' AND used_at IS NULL`).run(req.user.id);

  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashToken(`${req.user.id}:past_edit_lock:${code}`);
  const id = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO lock_reset_tokens (id, user_id, code_hash, purpose, attempts, expires_at, used_at, created_at)
    VALUES (?, ?, ?, 'past_edit_lock', 0, ?, NULL, ?)
  `).run(id, req.user.id, codeHash, expiresAt, now.toISOString());

  try {
    await sendMail({
      to: recipient,
      subject: 'Velvet Journal — Your Past-Date Edit Lock Reset Code',
      text:
        `Hello${req.user.name ? ` ${req.user.name}` : ''},\n\n` +
        `Your 6-digit Velvet Journal past-date edit lock reset code is: ${code}\n\n` +
        `This code expires in 10 minutes and can only be used once.\n`,
      html:
        `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#161221;color:#f4f0ff;border-radius:14px;">` +
        `<h2 style="margin:0 0 10px;color:#b78aff;">Velvet Journal</h2>` +
        `<p style="color:#d6cef0;line-height:1.5;">Use this one-time 6-digit code to set a new <strong>past-date edit password</strong>:</p>` +
        `<div style="font-size:32px;letter-spacing:8px;font-weight:700;text-align:center;padding:16px;margin:16px 0;background:#241e35;border-radius:10px;color:#ffffff;">${code}</div>` +
        `<p style="font-size:13px;color:#a89ec9;">Expires in <strong>10 minutes</strong>. Single-use only.</p>` +
        `</div>`,
    });
  } catch (err) {
    db.prepare(`DELETE FROM lock_reset_tokens WHERE id = ?`).run(id);
    console.error('Mail delivery error:', err.message);
    return res.status(502).json({ error: 'Could not send reset email. Check SMTP/Resend settings.' });
  }

  logAudit(req.user.id, 'PAST_EDIT_RESET_REQUESTED', maskEmail(recipient), req);
  return res.json({ ok: true, maskedEmail: maskEmail(recipient), expiresInSec: 600 });
});

router.post('/security/past-edit/reset', async (req, res) => {
  const code = String(req.body?.code || '').replace(/\s+/g, '');
  const newPassword = String(req.body?.newPassword || '');
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Enter the 6-digit code from your email.' });
  const pwErr = validateLockPassword(newPassword);
  if (pwErr) return res.status(400).json({ error: pwErr });

  const token = db
    .prepare(`SELECT * FROM lock_reset_tokens WHERE user_id = ? AND purpose = 'past_edit_lock' AND used_at IS NULL ORDER BY created_at DESC LIMIT 1`)
    .get(req.user.id);
  if (!token || Date.parse(token.expires_at) <= Date.now()) {
    return res.status(400).json({ error: 'Reset code expired or not found. Request a new code.' });
  }
  if (Number(token.attempts) >= 5) {
    db.prepare(`DELETE FROM lock_reset_tokens WHERE id = ?`).run(token.id);
    return res.status(429).json({ error: 'Too many invalid attempts. Request a new reset code.' });
  }
  const providedHash = Buffer.from(hashToken(`${req.user.id}:past_edit_lock:${code}`), 'hex');
  const expectedHash = Buffer.from(token.code_hash, 'hex');
  const matches = providedHash.length === expectedHash.length && crypto.timingSafeEqual(providedHash, expectedHash);
  if (!matches) {
    const nextAttempts = Number(token.attempts) + 1;
    db.prepare(`UPDATE lock_reset_tokens SET attempts = ? WHERE id = ?`).run(nextAttempts, token.id);
    return res.status(403).json({ error: `Incorrect reset code (${Math.max(0, 5 - nextAttempts)} attempt(s) left).` });
  }
  const nowIso = new Date().toISOString();
  db.prepare(`UPDATE lock_reset_tokens SET used_at = ? WHERE id = ?`).run(nowIso, token.id);
  db.prepare(`UPDATE users SET past_edit_lock_hash = ?, past_edit_lock_enabled = 1, updated_at = ? WHERE id = ?`).run(
    await hashSecretAsync(newPassword),
    nowIso,
    req.user.id
  );
  resetPastEditFailures(req.user.id);
  logAudit(req.user.id, 'PAST_EDIT_RESET_VIA_EMAIL', req.session.device_label, req);

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.session.id);
  return res.json({ ok: true, user: safeUser(updated, session) });
});

router.verifyDayLockPassword = verifyDayLockPassword;
module.exports = router;
