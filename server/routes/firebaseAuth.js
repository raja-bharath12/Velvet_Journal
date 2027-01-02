const express = require('express');
const crypto = require('node:crypto');
const config = require('../config');
const { db, createFreshUser, safeUser, getSettings, logAudit } = require('../db');
const { createSession, requireAuth, requireUnlocked } = require('../auth');
const { createRateLimiter } = require('../security');

const router = express.Router();

const firebaseLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 30,
  keyFn: (req) => `fb:${req.ip}`,
  message: 'Too many Firebase authentication requests. Please try again shortly.',
});

// Public Google x509 cert cache for zero-dependency RS256 Firebase ID Token verification
let certCache = { certs: null, expiresAt: 0 };

async function getFirebasePublicCerts() {
  if (certCache.certs && Date.now() < certCache.expiresAt) {
    return certCache.certs;
  }
  const res = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
    { signal: AbortSignal.timeout(8000) }
  );
  if (!res.ok) throw new Error('Could not fetch Firebase signing certificates.');
  const cc = res.headers.get('cache-control') || '';
  const m = /max-age=(\d+)/i.exec(cc);
  const ttlMs = m ? Math.min(24 * 3600, Math.max(60, Number(m[1]))) * 1000 : 3600 * 1000;
  const certs = await res.json();
  certCache = { certs, expiresAt: Date.now() + ttlMs };
  return certs;
}

// Pre-warm Google public signing certs on startup so the first Firebase login avoids cold network latency
getFirebasePublicCerts().catch(() => {});

function decodeBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(str.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
}

async function verifyFirebaseIdToken(idToken) {
  const token = String(idToken || '').trim();
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed Firebase ID token.');

  const header = JSON.parse(decodeBase64Url(parts[0]).toString('utf8'));
  const payload = JSON.parse(decodeBase64Url(parts[1]).toString('utf8'));
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Firebase token algorithm.');
  }

  const certs = await getFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    // Force refresh once in case Google just rotated signing keys
    certCache.expiresAt = 0;
    const fresh = await getFirebasePublicCerts();
    if (!fresh[header.kid]) throw new Error('Unknown Firebase signing key.');
    const ok = crypto
      .createVerify('RSA-SHA256')
      .update(`${parts[0]}.${parts[1]}`)
      .verify(fresh[header.kid], decodeBase64Url(parts[2]));
    if (!ok) throw new Error('Invalid Firebase token signature.');
  } else {
    const ok = crypto
      .createVerify('RSA-SHA256')
      .update(`${parts[0]}.${parts[1]}`)
      .verify(certPem, decodeBase64Url(parts[2]));
    if (!ok) throw new Error('Invalid Firebase token signature.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const projectId = config.firebaseProjectId;
  const expectedIss = `https://securetoken.google.com/${projectId}`;

  if (payload.aud !== projectId) throw new Error('Firebase token audience mismatch.');
  if (payload.iss !== expectedIss) throw new Error('Firebase token issuer mismatch.');
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Invalid Firebase subject.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase token expired. Please sign in again.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Firebase token issued-at time is invalid.');
  }
  if (payload.auth_time !== undefined && (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + 300)) {
    throw new Error('Firebase token auth_time is invalid.');
  }

  const googleSub = payload.firebase?.identities?.['google.com']?.[0]
    ? String(payload.firebase.identities['google.com'][0])
    : null;

  return {
    uid: payload.sub,
    googleSub,
    email: typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '',
    emailVerified: Boolean(payload.email_verified),
    name: typeof payload.name === 'string' ? payload.name.trim().slice(0, 80) : '',
    picture:
      typeof payload.picture === 'string' && /^https:\/\//i.test(payload.picture)
        ? payload.picture.slice(0, 400)
        : null,
  };
}

// Sign in or register using a verified Firebase ID Token
router.post('/auth/firebase', firebaseLimiter, async (req, res) => {
  try {
    const fb = await verifyFirebaseIdToken(req.body?.idToken);
    if (!fb.email || !fb.emailVerified) {
      return res.status(400).json({ error: 'A verified Google email is required to sign in.' });
    }

    const nowIso = new Date().toISOString();
    let user = db.prepare(`SELECT * FROM users WHERE firebase_uid = ?`).get(fb.uid);
    if (!user && fb.googleSub) {
      user = db.prepare(`SELECT * FROM users WHERE google_sub = ?`).get(fb.googleSub);
    }

    if (!user) {
      const emailOwner = db.prepare(`SELECT id FROM users WHERE email = ?`).get(fb.email);
      if (emailOwner) {
        return res.status(409).json({
          error:
            'An email/password account already uses this email. Sign in with your password first to link your Google account.',
        });
      }
      user = createFreshUser({
        email: fb.email,
        passwordHash: null,
        name: fb.name,
        isGuest: 0,
        seed: false,
      });
      db.prepare(`
        UPDATE users
        SET firebase_uid = ?,
            google_sub = COALESCE(google_sub, ?),
            google_linked = 1,
            google_email = ?,
            google_picture = ?,
            avatar_url = COALESCE(avatar_url, ?),
            updated_at = ?
        WHERE id = ?
      `).run(fb.uid, fb.googleSub, fb.email, fb.picture, fb.picture, nowIso, user.id);
      user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(user.id);
      logAudit(user.id, 'REGISTER_FIREBASE_GOOGLE', fb.email, req);
    } else {
      db.prepare(`
        UPDATE users
        SET firebase_uid = COALESCE(firebase_uid, ?),
            google_sub = COALESCE(google_sub, ?),
            google_linked = 1,
            google_email = ?,
            google_picture = COALESCE(?, google_picture),
            updated_at = ?
        WHERE id = ?
      `).run(fb.uid, fb.googleSub, fb.email, fb.picture, nowIso, user.id);
      user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(user.id);
      logAudit(user.id, 'LOGIN_FIREBASE_GOOGLE', fb.email, req);
    }

    res.clearCookie('pd_signed_out', { path: '/' });
    res.clearCookie('vj_signed_out', { path: '/' });
    const session = createSession(user.id, req, res);
    const activeSessions = db.prepare(`SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ?`).get(user.id).cnt;
    return res.json({
      user: safeUser(user, session),
      settings: user.pin_enabled && session.is_locked ? null : getSettings(user.id),
      sessionId: session.id,
      activeSessions,
    });
  } catch (err) {
    return res.status(401).json({ error: err.message || 'Firebase authentication failed.' });
  }
});

// Link a verified Firebase Google identity to an existing signed-in Velvet Journal account
router.post('/auth/firebase/link', requireAuth, requireUnlocked, firebaseLimiter, async (req, res) => {
  try {
    const fb = await verifyFirebaseIdToken(req.body?.idToken);
    if (!fb.email || !fb.emailVerified) {
      return res.status(400).json({ error: 'Verified Google email required.' });
    }
    const conflict = db
      .prepare(`SELECT id FROM users WHERE firebase_uid = ? AND id != ?`)
      .get(fb.uid, req.user.id);
    if (conflict) {
      return res.status(409).json({
        error: 'This Google account is already linked to another Velvet Journal account.',
      });
    }
    const nowIso = new Date().toISOString();
    db.prepare(`
      UPDATE users
      SET firebase_uid = ?,
          google_sub = COALESCE(google_sub, ?),
          google_linked = 1,
          google_email = ?,
          google_picture = COALESCE(?, google_picture),
          name = CASE WHEN name = '' THEN ? ELSE name END,
          avatar_url = COALESCE(avatar_url, ?),
          updated_at = ?
      WHERE id = ?
    `).run(fb.uid, fb.googleSub, fb.email, fb.picture, fb.name, fb.picture, nowIso, req.user.id);
    logAudit(req.user.id, 'FIREBASE_GOOGLE_LINKED', fb.email, req);
    const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
    return res.json({ user: safeUser(updated, req.session) });
  } catch (err) {
    return res.status(401).json({ error: err.message || 'Could not link Firebase Google account.' });
  }
});

module.exports = router;
