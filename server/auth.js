const crypto = require('node:crypto');
const config = require('./config');
const { db, getOrCreateDefaultUser } = require('./db');

const SESSION_COOKIE = 'vj_session';
const LEGACY_COOKIE = 'pd_session';
const SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000;

// Hourly cleanup of expired sessions, stale OAuth PKCE states, reset tokens, and old audit logs
const cleanupTimer = setInterval(() => {
  try {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const auditCutoffIso = new Date(now - config.auditRetentionDays * 86400000).toISOString();
    db.prepare(`DELETE FROM sessions WHERE expires_at IS NOT NULL AND expires_at <= ?`).run(nowIso);
    db.prepare(`DELETE FROM oauth_states WHERE expires_at <= ?`).run(nowIso);
    db.prepare(`DELETE FROM lock_reset_tokens WHERE expires_at <= ?`).run(nowIso);
    db.prepare(`DELETE FROM webauthn_challenges WHERE expires_at <= ?`).run(nowIso);
    db.prepare(`DELETE FROM audit_logs WHERE created_at <= ?`).run(auditCutoffIso);
  } catch {
    // ignore cleanup tick errors
  }
}, 60 * 60 * 1000);
cleanupTimer.unref?.();

function hashSecret(secret) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(secret), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifySecret(secret, stored) {
  if (!stored || !secret) return false;
  const parts = String(stored).split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(String(secret), salt, 64);
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function hashSecretAsync(secret) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(String(secret), salt, 64, (err, derived) => {
      if (err) return reject(err);
      resolve(`${salt}:${derived.toString('hex')}`);
    });
  });
}

function verifySecretAsync(secret, stored) {
  return new Promise((resolve) => {
    if (!stored || !secret) return resolve(false);
    const parts = String(stored).split(':');
    if (parts.length !== 2) return resolve(false);
    const [salt, keyHex] = parts;
    const expected = Buffer.from(keyHex, 'hex');
    crypto.scrypt(String(secret), salt, 64, (err, derived) => {
      if (err || derived.length !== expected.length) return resolve(false);
      resolve(crypto.timingSafeEqual(derived, expected));
    });
  });
}

function validatePasswordStrength(password) {
  const pw = String(password || '');
  if (pw.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[a-zA-Z]/.test(pw) || !/[0-9]/.test(pw)) {
    return 'Password must include both letters and numbers.';
  }
  return null;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function parseDeviceLabel(ua) {
  const agent = String(ua || '');
  let browser = 'Browser';
  if (/Edg\//i.test(agent)) browser = 'Edge';
  else if (/OPR\//i.test(agent)) browser = 'Opera';
  else if (/Chrome\//i.test(agent)) browser = 'Chrome';
  else if (/Firefox\//i.test(agent)) browser = 'Firefox';
  else if (/Safari\//i.test(agent)) browser = 'Safari';

  let os = 'Desktop';
  if (/Windows/i.test(agent)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(agent)) os = 'macOS';
  else if (/Android/i.test(agent)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(agent)) os = 'iOS';
  else if (/Linux/i.test(agent)) os = 'Linux';

  return `${browser} on ${os}`;
}

function cookieOpts(maxAgeMs) {
  return {
    httpOnly: true,
    sameSite: config.cookieSameSite,
    secure: config.cookieSecure,
    maxAge: maxAgeMs,
    path: '/',
  };
}

function createSession(userId, req, res) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const id = crypto.randomUUID();
  const ua = String(req.headers['user-agent'] || '').slice(0, 240);
  const deviceLabel = parseDeviceLabel(ua);
  const now = new Date();
  const nowIso = now.toISOString();
  const ttlMs = config.sessionTtlDays * 86400000;
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();

  const user = db.prepare(`SELECT pin_enabled FROM users WHERE id = ?`).get(userId);
  const startLocked = user && user.pin_enabled ? 1 : 0;

  db.prepare(`
    INSERT INTO sessions (id, user_id, token_hash, device_label, user_agent, is_locked, created_at, last_active_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, userId, tokenHash, deviceLabel, ua, startLocked, nowIso, nowIso, expiresAt);

  res.cookie(SESSION_COOKIE, rawToken, cookieOpts(ttlMs));
  res.clearCookie(LEGACY_COOKIE, { path: '/' });

  return db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(id);
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.clearCookie(LEGACY_COOKIE, { path: '/' });
}

function attachSession(req, res, next) {
  const token = req.cookies?.[SESSION_COOKIE] || req.cookies?.[LEGACY_COOKIE];
  if (token) {
    const tokenHash = hashToken(token);
    const session = db.prepare(`SELECT * FROM sessions WHERE token_hash = ?`).get(tokenHash);
    if (session) {
      // Enforce session expiry TTL
      if (session.expires_at && Date.now() > Date.parse(session.expires_at)) {
        db.prepare(`DELETE FROM sessions WHERE id = ?`).run(session.id);
        clearSessionCookie(res);
      } else {
        const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(session.user_id);
        if (user) {
          const nowMs = Date.now();
          const lastMs = session.last_active_at ? Date.parse(session.last_active_at) : 0;
          // Throttle session write amplification: only UPDATE SQLite every 5 minutes
          if (!lastMs || Number.isNaN(lastMs) || nowMs - lastMs >= SESSION_TOUCH_INTERVAL_MS) {
            const newExpires = new Date(nowMs + config.sessionTtlDays * 86400000).toISOString();
            db.prepare(`UPDATE sessions SET last_active_at = ?, expires_at = ? WHERE id = ?`).run(
              new Date(nowMs).toISOString(),
              newExpires,
              session.id
            );
          }
          req.session = session;
          req.user = user;
          return next();
        }
      }
    }
  }
  req.session = null;
  req.user = null;
  return next();
}

function requireAuth(req, res, next) {
  if (!req.user || !req.session) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  return next();
}

// Role-based access control gate for privileged/admin endpoints
function requireRole(...allowedRoles) {
  const allowed = new Set(allowedRoles);
  return (req, res, next) => {
    if (!req.user || !req.session) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const role = req.user.role === 'admin' ? 'admin' : 'user';
    if (!allowed.has(role)) {
      return res.status(403).json({ error: 'Insufficient permissions.' });
    }
    return next();
  };
}

// Strict server-side authorization gate: rejects data access while PIN-locked!
function requireUnlocked(req, res, next) {
  if (!req.user || !req.session) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (req.user.pin_enabled && req.session.is_locked) {
    return res.status(423).json({ error: 'Diary is locked. Enter your 4-digit PIN to unlock.', locked: true });
  }
  return next();
}

function ensureAutoSession(req, res) {
  if (req.user && req.session) return { user: req.user, session: req.session };
  if (!config.allowGuestMode) return { user: null, session: null };
  if (req.cookies?.pd_signed_out === '1' || req.cookies?.vj_signed_out === '1') {
    return { user: null, session: null };
  }
  const user = getOrCreateDefaultUser();
  const session = createSession(user.id, req, res);
  req.user = user;
  req.session = session;
  return { user, session };
}

module.exports = {
  SESSION_COOKIE,
  hashSecret,
  verifySecret,
  hashSecretAsync,
  verifySecretAsync,
  validatePasswordStrength,
  hashToken,
  createSession,
  clearSessionCookie,
  cookieOpts,
  attachSession,
  requireAuth,
  requireRole,
  requireUnlocked,
  ensureAutoSession,
};
