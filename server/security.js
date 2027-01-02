const fs = require('node:fs');
const crypto = require('node:crypto');
const config = require('./config');
const { db } = require('./db');

// ---------------------------------------------------------------------------
// HTTP Security Headers (CSP, X-Frame-Options, nosniff, Referrer, Permissions)
// ---------------------------------------------------------------------------
function securityHeaders(_req, res, next) {
  const csp = [
    "default-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "form-action 'self'",
    "script-src 'self' https://apis.google.com https://www.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob:",
    "frame-src 'self' https://velvetjournal-31c50.firebaseapp.com https://accounts.google.com",
    "connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://api.open-meteo.com https://geocoding-api.open-meteo.com https://en.wikipedia.org",
  ].join('; ');

  res.setHeader('Content-Security-Policy', csp);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.setHeader('Permissions-Policy', 'camera=(), payment=(), usb=(), microphone=(self), geolocation=(self)');
  if (config.cookieSecure) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  return next();
}

// ---------------------------------------------------------------------------
// Scoped CORS + CSRF Origin Validation
// ---------------------------------------------------------------------------
function corsMiddleware(req, res, next) {
  const origin = req.headers.origin;
  if (origin && config.allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-Local-Today');
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  return next();
}

function csrfOriginGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (!origin) {
    // Block cross-site state-changing browser requests lacking an Origin header
    if (secFetchSite === 'cross-site') {
      return res.status(403).json({ error: 'Blocked cross-site request (CSRF protection).' });
    }
    return next(); // Same-origin curl / Electron / non-browser client
  }

  const host = req.headers.host;
  const expectedHttp = host ? `http://${host}` : '';
  const expectedHttps = host ? `https://${host}` : '';

  if (
    origin === expectedHttp ||
    origin === expectedHttps ||
    config.allowedOrigins.has(origin)
  ) {
    return next();
  }
  return res.status(403).json({ error: 'Blocked cross-site request (CSRF origin check).' });
}

function noStoreHeaders(_req, res, next) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Pragma', 'no-cache');
  return next();
}

// ---------------------------------------------------------------------------
// Sliding-Window Rate Limiter & Brute-Force Lockout
// ---------------------------------------------------------------------------
function createRateLimiter({ windowMs, max, maxBuckets = 10000, keyFn, message = 'Too many requests. Please try again later.' }) {
  const buckets = new Map();
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of buckets.entries()) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  }, Math.min(windowMs, 60000));
  cleanup.unref?.();

  return (req, res, next) => {
    const key = keyFn ? keyFn(req) : String(req.ip || req.socket?.remoteAddress || 'anon');
    const now = Date.now();
    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      if (!entry && buckets.size >= maxBuckets) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) buckets.delete(oldestKey);
      }
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }
    entry.count += 1;
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    if (entry.count > max) {
      const retrySec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({ error: message, retryAfterSec: retrySec });
    }
    return next();
  };
}

// Persistent SQLite-backed PIN brute-force lockout (survives server restarts!)
function checkPinLockout(userId) {
  const rec = db.prepare(`SELECT fails, locked_until FROM pin_attempts WHERE user_id = ?`).get(userId);
  if (!rec) return null;
  const now = Date.now();
  if (rec.locked_until && now < rec.locked_until) {
    return Math.ceil((rec.locked_until - now) / 1000);
  }
  if (rec.locked_until && now >= rec.locked_until) {
    db.prepare(`DELETE FROM pin_attempts WHERE user_id = ?`).run(userId);
  }
  return null;
}

function recordPinFailure(userId) {
  const now = Date.now();
  const prev = db.prepare(`SELECT fails, locked_until FROM pin_attempts WHERE user_id = ?`).get(userId);
  const fails = prev && (!prev.locked_until || now >= prev.locked_until) ? Number(prev.fails) + 1 : 1;
  let lockedUntil = 0;
  let lockedOut = false;
  if (fails >= config.pinMaxAttempts) {
    lockedUntil = now + config.pinLockoutMs;
    lockedOut = true;
  }
  db.prepare(`
    INSERT INTO pin_attempts (user_id, fails, locked_until, updated_at)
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

function resetPinFailures(userId) {
  db.prepare(`DELETE FROM pin_attempts WHERE user_id = ?`).run(userId);
}

// ---------------------------------------------------------------------------
// Magic-Byte File Signature Verification (Prevents disguised file uploads)
// ---------------------------------------------------------------------------
function hasValidMagicBytes(filePath, mimeType) {
  let fd;
  try {
    const buf = Buffer.alloc(16);
    fd = fs.openSync(filePath, 'r');
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    if (bytesRead < 4) return false;

    const mime = String(mimeType || '').toLowerCase();
    // JPEG: FF D8 FF
    if (mime === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (mime === 'image/png') {
      return bytesRead >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    }
    // GIF: GIF87a or GIF89a
    if (mime === 'image/gif') {
      const hdr = buf.subarray(0, 6).toString('ascii');
      return hdr === 'GIF87a' || hdr === 'GIF89a';
    }
    // WebP: RIFF....WEBP
    if (mime === 'image/webp') {
      return bytesRead >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    }
    // WebM/EBML audio: 1A 45 DF A3
    if (mime.startsWith('audio/webm')) {
      return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
    }
    // OGG: OggS
    if (mime.startsWith('audio/ogg')) return buf.subarray(0, 4).toString('ascii') === 'OggS';
    // WAV: RIFF....WAVE
    if (mime.startsWith('audio/wav')) {
      return bytesRead >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE';
    }
    // MP3: ID3 or frame sync FF FB / FF F3 / FF F2
    if (mime.startsWith('audio/mpeg')) {
      return buf.subarray(0, 3).toString('ascii') === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
    }
    // MP4 / M4A: ....ftyp
    if (mime.startsWith('audio/mp4') || mime.startsWith('audio/m4a') || mime.startsWith('audio/x-m4a') || mime.startsWith('audio/aac')) {
      return (bytesRead >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp') || (buf[0] === 0xff && (buf[1] & 0xf0) === 0xf0);
    }
    return false;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

// Persistent SQLite-backed login brute-force lockout per email (survives restarts & IP rotation!)
const LOGIN_MAX_ATTEMPTS = 10;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

function loginKey(email) {
  return crypto.createHash('sha256').update(String(email || '').trim().toLowerCase()).digest('hex');
}

function checkLoginLockout(email) {
  if (!email) return null;
  const rec = db.prepare(`SELECT fails, locked_until FROM login_attempts WHERE email_hash = ?`).get(loginKey(email));
  if (!rec) return null;
  const now = Date.now();
  if (rec.locked_until && now < rec.locked_until) {
    return Math.ceil((rec.locked_until - now) / 1000);
  }
  if (rec.locked_until && now >= rec.locked_until) {
    db.prepare(`DELETE FROM login_attempts WHERE email_hash = ?`).run(loginKey(email));
  }
  return null;
}

function recordLoginFailure(email) {
  if (!email) return { lockedOut: false, lockoutSec: 0 };
  const key = loginKey(email);
  const now = Date.now();
  const prev = db.prepare(`SELECT fails, locked_until FROM login_attempts WHERE email_hash = ?`).get(key);
  const fails = prev && (!prev.locked_until || now >= prev.locked_until) ? Number(prev.fails) + 1 : 1;
  let lockedUntil = 0;
  let lockedOut = false;
  if (fails >= LOGIN_MAX_ATTEMPTS) {
    lockedUntil = now + LOGIN_LOCKOUT_MS;
    lockedOut = true;
  }
  db.prepare(`
    INSERT INTO login_attempts (email_hash, fails, locked_until, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(email_hash) DO UPDATE SET
      fails = excluded.fails,
      locked_until = excluded.locked_until,
      updated_at = excluded.updated_at
  `).run(key, fails, lockedUntil, now);
  return { fails, lockedOut, lockoutSec: Math.ceil(LOGIN_LOCKOUT_MS / 1000) };
}

function resetLoginFailures(email) {
  if (!email) return;
  db.prepare(`DELETE FROM login_attempts WHERE email_hash = ?`).run(loginKey(email));
}

module.exports = {
  securityHeaders,
  corsMiddleware,
  csrfOriginGuard,
  noStoreHeaders,
  createRateLimiter,
  checkPinLockout,
  recordPinFailure,
  resetPinFailures,
  checkLoginLockout,
  recordLoginFailure,
  resetLoginFailures,
  hasValidMagicBytes,
};
