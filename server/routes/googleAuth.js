const express = require('express');
const crypto = require('node:crypto');
const config = require('../config');
const { db, createFreshUser, logAudit } = require('../db');
const { createSession, requireAuth, requireUnlocked } = require('../auth');
const { createRateLimiter } = require('../security');
const { encryptSecretToken, decryptSecretToken } = require('../tokenCrypto');

const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

const router = express.Router();

const oauthLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 30,
  keyFn: (req) => `oauth:${req.ip}`,
  message: 'Too many Google OAuth requests. Please try again shortly.',
});

function isConfigured() {
  return Boolean(config.googleClientId && config.googleClientSecret);
}

function base64Url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function cleanupExpiredStates() {
  db.prepare(`DELETE FROM oauth_states WHERE expires_at <= ?`).run(new Date().toISOString());
}

function redirectApp(res, params) {
  const qs = new URLSearchParams(params).toString();
  return res.redirect(`${config.appPublicUrl}/${qs ? `?${qs}` : ''}`);
}

router.get('/auth/google/status', (_req, res) => {
  return res.json({
    configured: isConfigured(),
    redirectUri: config.googleRedirectUri,
    scopes: ['openid', 'email', 'profile'],
    driveScope: DRIVE_APPDATA_SCOPE,
    missingKeys: [
      ...(!config.googleClientId ? ['GOOGLE_CLIENT_ID'] : []),
      ...(!config.googleClientSecret ? ['GOOGLE_CLIENT_SECRET'] : []),
    ],
  });
});

router.get('/auth/google/start', oauthLimiter, (req, res) => {
  if (!isConfigured()) {
    return redirectApp(res, {
      google: 'unconfigured',
      reason: 'Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env and restart the server.',
    });
  }

  const intent = req.query.intent === 'drive' ? 'drive' : req.query.intent === 'link' ? 'link' : 'login';
  if (intent === 'link' || intent === 'drive') {
    if (!req.user || !req.session) {
      return redirectApp(res, { google: 'error', reason: 'Sign in first before connecting Google.' });
    }
    if (req.user.pin_enabled && req.session.is_locked) {
      return redirectApp(res, { google: 'error', reason: 'Unlock your diary with your PIN before connecting Google.' });
    }
  }

  cleanupExpiredStates();

  // Cryptographic CSRF state + PKCE S256 verifier/challenge
  const state = base64Url(crypto.randomBytes(24));
  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO oauth_states (state, code_verifier, intent, user_id, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    state,
    codeVerifier,
    intent,
    intent === 'link' || intent === 'drive' ? req.user.id : null,
    expiresAt,
    now.toISOString()
  );

  const scopes = intent === 'drive' ? `openid email profile ${DRIVE_APPDATA_SCOPE}` : 'openid email profile';
  const params = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: config.googleRedirectUri,
    response_type: 'code',
    scope: scopes,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: intent === 'drive' ? 'consent select_account' : 'select_account',
    access_type: intent === 'drive' ? 'offline' : 'online',
    ...(intent === 'drive' ? { include_granted_scopes: 'true' } : {}),
  });

  return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

router.get('/auth/google/callback', oauthLimiter, async (req, res) => {
  if (!isConfigured()) {
    return redirectApp(res, { google: 'unconfigured', reason: 'Google OAuth is not configured on this server.' });
  }

  if (req.query.error) {
    const desc = String(req.query.error_description || req.query.error).slice(0, 120);
    return redirectApp(res, { google: 'error', reason: desc });
  }

  const code = String(req.query.code || '');
  const state = String(req.query.state || '');
  if (!code || !state) {
    return redirectApp(res, { google: 'error', reason: 'Missing Google authorization code or state.' });
  }

  cleanupExpiredStates();

  // Atomically consume single-use state (blocks CSRF & replay attacks)
  const stored = db.prepare(`SELECT * FROM oauth_states WHERE state = ?`).get(state);
  if (!stored || Date.parse(stored.expires_at) <= Date.now()) {
    return redirectApp(res, { google: 'error', reason: 'Invalid or expired Google sign-in session. Please try again.' });
  }
  db.prepare(`DELETE FROM oauth_states WHERE state = ?`).run(state);

  try {
    // 1. Exchange authorization code + PKCE verifier for Google tokens
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.googleClientId,
        client_secret: config.googleClientSecret,
        redirect_uri: config.googleRedirectUri,
        grant_type: 'authorization_code',
        code_verifier: stored.code_verifier,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!tokenRes.ok) {
      return redirectApp(res, { google: 'error', reason: 'Google token exchange failed. Check your redirect URI and secret.' });
    }
    const tokens = await tokenRes.json();
    if (!tokens.access_token) {
      return redirectApp(res, { google: 'error', reason: 'Google did not return an access token.' });
    }

    // 2. Fetch verified OpenID Connect userinfo
    const infoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!infoRes.ok) {
      return redirectApp(res, { google: 'error', reason: 'Could not read your Google profile.' });
    }
    const profile = await infoRes.json();
    const googleSub = String(profile.sub || '').trim();
    const googleEmail = String(profile.email || '').trim().toLowerCase();
    const emailVerified = Boolean(profile.email_verified);
    const googleName = String(profile.name || '').trim().slice(0, 80);
    const googlePicture =
      typeof profile.picture === 'string' && /^https:\/\//i.test(profile.picture)
        ? profile.picture.slice(0, 400)
        : null;

    if (!googleSub || !googleEmail || !emailVerified) {
      return redirectApp(res, { google: 'error', reason: 'Google account email must be verified.' });
    }

    const nowIso = new Date().toISOString();

    if (stored.intent === 'drive') {
      if (!stored.user_id) {
        return redirectApp(res, { google: 'error', reason: 'Drive link session missing user identity.' });
      }
      const grantedScope = String(tokens.scope || '');
      if (!grantedScope.includes('drive.appdata')) {
        return redirectApp(res, {
          google: 'error',
          reason: 'Google Drive app-data permission was not granted. Please allow it to enable encrypted sync.',
        });
      }
      const target = db.prepare(`SELECT * FROM users WHERE id = ?`).get(stored.user_id);
      if (!target) {
        return redirectApp(res, { google: 'error', reason: 'Account no longer exists.' });
      }
      const encRefresh = tokens.refresh_token
        ? encryptSecretToken(tokens.refresh_token)
        : target.google_drive_refresh_token_enc;
      if (!encRefresh) {
        return redirectApp(res, {
          google: 'error',
          reason: 'Google did not issue a refresh token. Remove Velvet Journal in Google Account permissions and try again.',
        });
      }
      db.prepare(`
        UPDATE users
        SET google_drive_connected = 1,
            google_drive_email = ?,
            google_drive_refresh_token_enc = ?,
            updated_at = ?
        WHERE id = ?
      `).run(googleEmail, encRefresh, nowIso, stored.user_id);
      logAudit(stored.user_id, 'GOOGLE_DRIVE_CONNECTED', googleEmail, req);
      return redirectApp(res, { google: 'drive_connected', email: googleEmail });
    }

    if (stored.intent === 'link') {
      if (!stored.user_id) {
        return redirectApp(res, { google: 'error', reason: 'Link session missing user identity.' });
      }
      const conflict = db
        .prepare(`SELECT id FROM users WHERE google_sub = ? AND id != ?`)
        .get(googleSub, stored.user_id);
      if (conflict) {
        return redirectApp(res, {
          google: 'error',
          reason: 'This Google account is already linked to a different Velvet Journal user.',
        });
      }
      const target = db.prepare(`SELECT * FROM users WHERE id = ?`).get(stored.user_id);
      if (!target) {
        return redirectApp(res, { google: 'error', reason: 'Account no longer exists.' });
      }
      db.prepare(`
        UPDATE users
        SET google_sub = ?, google_linked = 1, google_email = ?, google_picture = ?,
            name = CASE WHEN name = '' THEN ? ELSE name END,
            avatar_url = CASE WHEN avatar_url IS NULL THEN ? ELSE avatar_url END,
            updated_at = ?
        WHERE id = ?
      `).run(googleSub, googleEmail, googlePicture, googleName, googlePicture, nowIso, stored.user_id);
      logAudit(stored.user_id, 'GOOGLE_LINKED', googleEmail, req);
      return redirectApp(res, { google: 'linked', email: googleEmail });
    }

    // intent === 'login': match strictly by immutable google_sub!
    let user = db.prepare(`SELECT * FROM users WHERE google_sub = ?`).get(googleSub);
    if (!user) {
      // Avoid silent account takeover by refusing to auto-merge onto an existing password account
      const emailOwner = db.prepare(`SELECT id, password_hash FROM users WHERE email = ?`).get(googleEmail);
      if (emailOwner) {
        return redirectApp(res, {
          google: 'error',
          reason: 'An email/password account already uses this email. Sign in with your password and click Link Google in Profile.',
        });
      }
      user = createFreshUser({
        email: googleEmail,
        passwordHash: null,
        name: googleName,
        isGuest: 0,
        seed: false,
      });
      db.prepare(`
        UPDATE users
        SET google_sub = ?, google_linked = 1, google_email = ?, google_picture = ?, avatar_url = ?, updated_at = ?
        WHERE id = ?
      `).run(googleSub, googleEmail, googlePicture, googlePicture, nowIso, user.id);
      user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(user.id);
      logAudit(user.id, 'REGISTER_GOOGLE', googleEmail, req);
    } else {
      db.prepare(`
        UPDATE users
        SET google_email = ?, google_picture = ?, updated_at = ?
        WHERE id = ?
      `).run(googleEmail, googlePicture, nowIso, user.id);
      logAudit(user.id, 'LOGIN_GOOGLE', googleEmail, req);
    }

    res.clearCookie('pd_signed_out', { path: '/' });
    res.clearCookie('vj_signed_out', { path: '/' });
    createSession(user.id, req, res);
    return redirectApp(res, { google: 'success', email: googleEmail });
  } catch {
    return redirectApp(res, { google: 'error', reason: 'Network error while communicating with Google.' });
  }
});

// ---------------------------------------------------------------------------
// Encrypted Google Drive Vault (appDataFolder) token broker
// Backend NEVER sees diary entries, photos, or decryption keys — only mints
// short-lived (~1h) Google access tokens from an AES-256-GCM encrypted refresh token.
// ---------------------------------------------------------------------------
router.get('/drive/status', requireAuth, requireUnlocked, (req, res) => {
  const row = db
    .prepare(`SELECT google_drive_connected, google_drive_email, google_drive_refresh_token_enc FROM users WHERE id = ?`)
    .get(req.user.id);
  const connected = Boolean(row?.google_drive_connected && row?.google_drive_refresh_token_enc);
  return res.json({
    configured: isConfigured(),
    connected,
    email: connected ? row.google_drive_email || null : null,
    scope: DRIVE_APPDATA_SCOPE,
    redirectUri: config.googleRedirectUri,
  });
});

router.post('/drive/token', requireAuth, requireUnlocked, oauthLimiter, async (req, res) => {
  if (!isConfigured()) {
    return res.status(503).json({ error: 'Google OAuth is not configured on this server.' });
  }
  const row = db
    .prepare(`SELECT google_drive_connected, google_drive_email, google_drive_refresh_token_enc FROM users WHERE id = ?`)
    .get(req.user.id);
  if (!row?.google_drive_connected || !row?.google_drive_refresh_token_enc) {
    return res.status(409).json({ error: 'Google Drive is not connected yet.', needsConnect: true });
  }
  const refreshToken = decryptSecretToken(row.google_drive_refresh_token_enc);
  if (!refreshToken) {
    db.prepare(`UPDATE users SET google_drive_connected = 0, google_drive_refresh_token_enc = NULL WHERE id = ?`).run(
      req.user.id
    );
    return res.status(409).json({
      error: 'Saved Google Drive token could not be decrypted. Please reconnect Google Drive.',
      needsReconnect: true,
    });
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.googleClientId,
        client_secret: config.googleClientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !data.access_token) {
      if (data.error === 'invalid_grant') {
        db.prepare(`UPDATE users SET google_drive_connected = 0, google_drive_refresh_token_enc = NULL WHERE id = ?`).run(
          req.user.id
        );
        logAudit(req.user.id, 'GOOGLE_DRIVE_REVOKED', row.google_drive_email || '', req);
        return res.status(401).json({
          error: 'Google Drive access was revoked or expired. Please reconnect Google Drive.',
          needsReconnect: true,
        });
      }
      return res.status(502).json({ error: 'Failed to refresh Google Drive access token.' });
    }
    return res.json({
      accessToken: data.access_token,
      expiresIn: Number(data.expires_in || 3500),
      email: row.google_drive_email || null,
    });
  } catch {
    return res.status(502).json({ error: 'Network error while contacting Google OAuth.' });
  }
});

router.post('/drive/disconnect', requireAuth, requireUnlocked, async (req, res) => {
  const row = db
    .prepare(`SELECT google_drive_email, google_drive_refresh_token_enc FROM users WHERE id = ?`)
    .get(req.user.id);
  if (row?.google_drive_refresh_token_enc) {
    const refreshToken = decryptSecretToken(row.google_drive_refresh_token_enc);
    if (refreshToken) {
      // Best-effort revoke at Google; never blocks disconnect if offline
      fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: refreshToken }),
        signal: AbortSignal.timeout(5000),
      }).catch(() => {});
    }
  }
  db.prepare(`
    UPDATE users
    SET google_drive_connected = 0, google_drive_email = NULL, google_drive_refresh_token_enc = NULL, updated_at = ?
    WHERE id = ?
  `).run(new Date().toISOString(), req.user.id);
  logAudit(req.user.id, 'GOOGLE_DRIVE_DISCONNECTED', row?.google_drive_email || '', req);
  return res.json({ ok: true });
});

module.exports = router;
