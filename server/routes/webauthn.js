const express = require('express');
const crypto = require('node:crypto');
const config = require('../config');
const { db, safeUser, getSettings, logAudit } = require('../db');
const { requireAuth, requireUnlocked } = require('../auth');
const {
  createRateLimiter,
  checkPinLockout,
  recordPinFailure,
  resetPinFailures,
} = require('../security');

const router = express.Router();

const CHALLENGE_TTL_MS = 3 * 60 * 1000;
const MAX_CREDENTIALS_PER_USER = 10;

const webauthnLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 30,
  keyFn: (req) => `webauthn:${req.user?.id || 'anon'}:${req.ip}`,
  message: 'Too many biometric requests. Please wait a moment and try again.',
});

// ---------------------------------------------------------------------------
// Base64URL & timing-safe helpers
// ---------------------------------------------------------------------------
function toBase64Url(buf) {
  return Buffer.from(buf).toString('base64url');
}

function fromBase64Url(str) {
  if (typeof str !== 'string' || !str || str.length > 16384 || !/^[A-Za-z0-9_-]+={0,2}$/.test(str)) {
    throw new Error('Invalid base64url payload.');
  }
  return Buffer.from(str, 'base64url');
}

function safeEqualText(a, b) {
  const ab = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function resolveRpAndOrigin(req) {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const host = typeof req.headers.host === 'string' ? req.headers.host.trim() : '';
  const expectedHttp = host ? `http://${host}` : '';
  const expectedHttps = host ? `https://${host}` : '';

  let expectedOrigin = '';
  if (originHeader) {
    if (
      originHeader === expectedHttp ||
      originHeader === expectedHttps ||
      config.allowedOrigins.has(originHeader)
    ) {
      expectedOrigin = originHeader;
    } else {
      throw new Error('Origin is not permitted for WebAuthn.');
    }
  } else if (host) {
    expectedOrigin = `${req.protocol === 'https' ? 'https' : 'http'}://${host}`;
  } else {
    expectedOrigin = config.appPublicUrl;
  }

  const parsed = new URL(expectedOrigin);
  return {
    rpId: parsed.hostname,
    expectedOrigin: parsed.origin,
  };
}

function defaultDeviceLabel(req) {
  const ua = String(req.headers['user-agent'] || '');
  let kind = 'Device biometric';
  if (/Windows/i.test(ua)) kind = 'Windows Hello';
  else if (/iPhone|iPad/i.test(ua)) kind = 'Face ID / Touch ID';
  else if (/Mac OS X|Macintosh/i.test(ua)) kind = 'Touch ID';
  else if (/Android/i.test(ua)) kind = 'Android Biometrics';
  return kind;
}

// ---------------------------------------------------------------------------
// Strict minimal RFC 8949 CBOR decoder (definite lengths only)
// ---------------------------------------------------------------------------
function readLength(buf, offset, additional) {
  if (additional < 24) return { value: additional, next: offset };
  if (additional === 24) {
    if (offset + 1 > buf.length) throw new Error('Truncated CBOR uint8.');
    return { value: buf.readUInt8(offset), next: offset + 1 };
  }
  if (additional === 25) {
    if (offset + 2 > buf.length) throw new Error('Truncated CBOR uint16.');
    return { value: buf.readUInt16BE(offset), next: offset + 2 };
  }
  if (additional === 26) {
    if (offset + 4 > buf.length) throw new Error('Truncated CBOR uint32.');
    return { value: buf.readUInt32BE(offset), next: offset + 4 };
  }
  throw new Error('Unsupported CBOR length encoding.');
}

function decodeCborItem(buf, offset, depth = 0) {
  if (depth > 8) throw new Error('CBOR nesting limit exceeded.');
  if (offset >= buf.length) throw new Error('Unexpected end of CBOR data.');
  const initial = buf[offset];
  const major = initial >> 5;
  const additional = initial & 0x1f;
  let pos = offset + 1;

  if (major === 0) {
    const { value, next } = readLength(buf, pos, additional);
    return { value, next };
  }
  if (major === 1) {
    const { value, next } = readLength(buf, pos, additional);
    return { value: -1 - value, next };
  }
  if (major === 2) {
    const { value: len, next } = readLength(buf, pos, additional);
    if (next + len > buf.length) throw new Error('Truncated CBOR byte string.');
    return { value: buf.subarray(next, next + len), next: next + len };
  }
  if (major === 3) {
    const { value: len, next } = readLength(buf, pos, additional);
    if (next + len > buf.length) throw new Error('Truncated CBOR text string.');
    return { value: buf.subarray(next, next + len).toString('utf8'), next: next + len };
  }
  if (major === 4) {
    const { value: count, next } = readLength(buf, pos, additional);
    if (count > 256) throw new Error('CBOR array too large.');
    const arr = [];
    pos = next;
    for (let i = 0; i < count; i++) {
      const item = decodeCborItem(buf, pos, depth + 1);
      arr.push(item.value);
      pos = item.next;
    }
    return { value: arr, next: pos };
  }
  if (major === 5) {
    const { value: count, next } = readLength(buf, pos, additional);
    if (count > 256) throw new Error('CBOR map too large.');
    const map = new Map();
    pos = next;
    for (let i = 0; i < count; i++) {
      const k = decodeCborItem(buf, pos, depth + 1);
      const v = decodeCborItem(buf, k.next, depth + 1);
      map.set(k.value, v.value);
      pos = v.next;
    }
    return { value: map, next: pos };
  }
  if (major === 7) {
    if (additional === 20) return { value: false, next: pos };
    if (additional === 21) return { value: true, next: pos };
    if (additional === 22) return { value: null, next: pos };
    if (additional === 23) return { value: undefined, next: pos };
  }
  throw new Error(`Unsupported CBOR major type (${major}).`);
}

function decodeCborExact(buf) {
  const { value, next } = decodeCborItem(buf, 0, 0);
  if (next !== buf.length) throw new Error('Trailing bytes in CBOR payload.');
  return value;
}

function coseKeyToPem(coseMap) {
  if (!(coseMap instanceof Map)) throw new Error('Invalid COSE public key.');
  const kty = coseMap.get(1);
  const alg = coseMap.get(3);

  // EC2 P-256 (ES256)
  if (kty === 2 && alg === -7) {
    const crv = coseMap.get(-1);
    const x = coseMap.get(-2);
    const y = coseMap.get(-3);
    if (crv !== 1 || !Buffer.isBuffer(x) || !Buffer.isBuffer(y) || x.length !== 32 || y.length !== 32) {
      throw new Error('Invalid ES256 P-256 public key parameters.');
    }
    const keyObj = crypto.createPublicKey({
      key: { kty: 'EC', crv: 'P-256', x: toBase64Url(x), y: toBase64Url(y) },
      format: 'jwk',
    });
    return { alg: -7, pem: keyObj.export({ type: 'spki', format: 'pem' }).toString() };
  }

  // RSA (RS256)
  if (kty === 3 && alg === -257) {
    const n = coseMap.get(-1);
    const e = coseMap.get(-2);
    if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e) || n.length < 256 || e.length < 1) {
      throw new Error('Invalid RS256 public key parameters.');
    }
    const keyObj = crypto.createPublicKey({
      key: { kty: 'RSA', n: toBase64Url(n), e: toBase64Url(e) },
      format: 'jwk',
    });
    return { alg: -257, pem: keyObj.export({ type: 'spki', format: 'pem' }).toString() };
  }

  throw new Error('Unsupported biometric key algorithm (expected ES256 or RS256).');
}

function consumeChallenge(userId, sessionId, purpose) {
  const row = db
    .prepare(
      `SELECT * FROM webauthn_challenges
       WHERE user_id = ? AND session_id = ? AND purpose = ?
       ORDER BY expires_at DESC LIMIT 1`
    )
    .get(userId, sessionId, purpose);
  db.prepare(`DELETE FROM webauthn_challenges WHERE user_id = ? AND session_id = ? AND purpose = ?`).run(
    userId,
    sessionId,
    purpose
  );
  if (!row) throw new Error('Biometric challenge missing or already used. Please try again.');
  if (Date.now() > Date.parse(row.expires_at)) {
    throw new Error('Biometric prompt expired. Please try again.');
  }
  return row;
}

function verifyClientData(clientDataBuf, expectedType, expectedChallenge, expectedOrigin) {
  let clientData;
  try {
    clientData = JSON.parse(clientDataBuf.toString('utf8'));
  } catch {
    throw new Error('Malformed clientDataJSON.');
  }
  if (clientData.type !== expectedType) {
    throw new Error('Unexpected WebAuthn ceremony type.');
  }
  if (!safeEqualText(clientData.challenge, expectedChallenge)) {
    throw new Error('WebAuthn challenge mismatch.');
  }
  if (clientData.origin !== expectedOrigin) {
    throw new Error('WebAuthn origin mismatch.');
  }
  if (clientData.crossOrigin === true) {
    throw new Error('Cross-origin WebAuthn requests are not allowed.');
  }
}

function verifyRpIdHashAndFlags(authData, rpId, requireAttested) {
  if (!Buffer.isBuffer(authData) || authData.length < 37) {
    throw new Error('Authenticator data is too short.');
  }
  const actualHash = authData.subarray(0, 32);
  const expectedHash = crypto.createHash('sha256').update(rpId, 'utf8').digest();
  if (!crypto.timingSafeEqual(actualHash, expectedHash)) {
    throw new Error('WebAuthn relying party hash mismatch.');
  }
  const flags = authData[32];
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  const attestedData = (flags & 0x40) !== 0;
  if (!userPresent) throw new Error('User presence was not confirmed.');
  if (!userVerified) throw new Error('Fingerprint / face verification was not completed.');
  if (requireAttested && !attestedData) {
    throw new Error('Authenticator did not provide credential data.');
  }
  return authData.readUInt32BE(33);
}

// ---------------------------------------------------------------------------
// Management Routes (requireAuth + requireUnlocked)
// ---------------------------------------------------------------------------
router.get('/security/webauthn/credentials', requireAuth, requireUnlocked, (req, res) => {
  const rows = db
    .prepare(
      `SELECT id, device_label, rp_id, created_at, last_used_at
       FROM webauthn_credentials
       WHERE user_id = ?
       ORDER BY created_at DESC`
    )
    .all(req.user.id);
  return res.json({
    credentials: rows.map((r) => ({
      id: r.id,
      deviceLabel: r.device_label,
      rpId: r.rp_id,
      createdAt: r.created_at,
      lastUsedAt: r.last_used_at,
    })),
  });
});

router.delete('/security/webauthn/credentials/:id', requireAuth, requireUnlocked, (req, res) => {
  const id = String(req.params.id || '');
  const info = db
    .prepare(`DELETE FROM webauthn_credentials WHERE id = ? AND user_id = ?`)
    .run(id, req.user.id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Biometric device not found.' });
  }
  const remaining = db
    .prepare(`SELECT COUNT(*) AS cnt FROM webauthn_credentials WHERE user_id = ?`)
    .get(req.user.id).cnt;
  if (remaining === 0) {
    db.prepare(`UPDATE users SET webauthn_enabled = 0, updated_at = ? WHERE id = ?`).run(
      new Date().toISOString(),
      req.user.id
    );
  }
  logAudit(req.user.id, 'WEBAUTHN_REMOVED', id, req);
  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  return res.json({ ok: true, user: safeUser(updated, req.session) });
});

// ---------------------------------------------------------------------------
// Registration (Enroll Fingerprint / Face / Windows Hello)
// ---------------------------------------------------------------------------
router.post('/security/webauthn/register/options', requireAuth, requireUnlocked, webauthnLimiter, (req, res) => {
  if (!req.user.pin_enabled) {
    return res.status(400).json({ error: 'Enable a 4-digit PIN first as a backup unlock method.' });
  }
  const existingCount = db
    .prepare(`SELECT COUNT(*) AS cnt FROM webauthn_credentials WHERE user_id = ?`)
    .get(req.user.id).cnt;
  if (existingCount >= MAX_CREDENTIALS_PER_USER) {
    return res.status(400).json({ error: `Maximum ${MAX_CREDENTIALS_PER_USER} biometric devices reached.` });
  }

  let rpId;
  let expectedOrigin;
  try {
    ({ rpId, expectedOrigin } = resolveRpAndOrigin(req));
  } catch (err) {
    return res.status(403).json({ error: err.message });
  }

  const challenge = toBase64Url(crypto.randomBytes(32));
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS).toISOString();

  db.prepare(`DELETE FROM webauthn_challenges WHERE user_id = ? AND session_id = ? AND purpose = 'register'`).run(
    req.user.id,
    req.session.id
  );
  db.prepare(
    `INSERT INTO webauthn_challenges (id, user_id, session_id, purpose, challenge, rp_id, expected_origin, expires_at)
     VALUES (?, ?, ?, 'register', ?, ?, ?, ?)`
  ).run(crypto.randomUUID(), req.user.id, req.session.id, challenge, rpId, expectedOrigin, expiresAt);

  const existing = db
    .prepare(`SELECT credential_id, transports FROM webauthn_credentials WHERE user_id = ? AND rp_id = ?`)
    .all(req.user.id, rpId);

  return res.json({
    options: {
      challenge,
      rp: { name: 'Velvet Journal', id: rpId },
      user: {
        id: toBase64Url(Buffer.from(req.user.id, 'utf8')),
        name: req.user.email || req.user.name || 'velvet-journal-user',
        displayName: req.user.name || req.user.email || 'Velvet Journal User',
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },
        { alg: -257, type: 'public-key' },
      ],
      timeout: 45000,
      attestation: 'none',
      hints: ['client-device'],
      excludeCredentials: existing.map((r) => {
        let transports = [];
        try {
          const parsed = JSON.parse(r.transports || '[]');
          if (Array.isArray(parsed)) transports = parsed.filter((t) => typeof t === 'string');
        } catch {}
        return { id: r.credential_id, type: 'public-key', transports: transports.length ? transports : ['internal'] };
      }),
      // Device-bound platform biometric (skips cloud Google Password Manager passkey picker)
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'discouraged',
        requireResidentKey: false,
        userVerification: 'required',
      },
    },
  });
});

router.post('/security/webauthn/register/verify', requireAuth, requireUnlocked, webauthnLimiter, (req, res) => {
  try {
    const ch = consumeChallenge(req.user.id, req.session.id, 'register');
    const cred = req.body?.credential;
    if (!cred || typeof cred !== 'object' || !cred.response) {
      return res.status(400).json({ error: 'Missing biometric credential payload.' });
    }

    const clientDataBuf = fromBase64Url(cred.response.clientDataJSON);
    const attestationBuf = fromBase64Url(cred.response.attestationObject);
    verifyClientData(clientDataBuf, 'webauthn.create', ch.challenge, ch.expected_origin);

    const att = decodeCborExact(attestationBuf);
    if (!(att instanceof Map)) throw new Error('Invalid attestation object.');
    const authData = att.get('authData');
    const signCount = verifyRpIdHashAndFlags(authData, ch.rp_id, true);

    if (authData.length < 55) throw new Error('Attested credential data is missing.');
    const credIdLen = authData.readUInt16BE(53);
    if (credIdLen <= 0 || credIdLen > 1024 || 55 + credIdLen >= authData.length) {
      throw new Error('Invalid credential ID length.');
    }
    const credIdBuf = authData.subarray(55, 55 + credIdLen);
    const credIdB64 = toBase64Url(credIdBuf);
    if (cred.id && cred.id !== credIdB64) {
      throw new Error('Credential ID mismatch.');
    }

    const coseResult = decodeCborItem(authData, 55 + credIdLen, 0);
    const { alg, pem } = coseKeyToPem(coseResult.value);

    const existing = db
      .prepare(`SELECT id FROM webauthn_credentials WHERE credential_id = ?`)
      .get(credIdB64);
    if (existing) {
      return res.status(409).json({ error: 'This device biometric is already registered.' });
    }

    const rawTransports = Array.isArray(cred.response.transports)
      ? cred.response.transports.filter((t) => typeof t === 'string' && t.length <= 24).slice(0, 8)
      : [];
    const safeTransports = rawTransports.includes('internal') ? ['internal'] : rawTransports.length ? rawTransports : ['internal'];
    const customLabel = typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 60) : '';
    const deviceLabel = customLabel || defaultDeviceLabel(req);
    const nowIso = new Date().toISOString();

    db.prepare(
      `INSERT INTO webauthn_credentials
       (id, user_id, credential_id, public_key_pem, cose_alg, sign_count, rp_id, transports, device_label, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      req.user.id,
      credIdB64,
      pem,
      alg,
      signCount,
      ch.rp_id,
      JSON.stringify(safeTransports),
      deviceLabel,
      nowIso
    );
    db.prepare(`UPDATE users SET webauthn_enabled = 1, updated_at = ? WHERE id = ?`).run(nowIso, req.user.id);
    logAudit(req.user.id, 'WEBAUTHN_REGISTER', deviceLabel, req);

    const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
    return res.status(201).json({ ok: true, user: safeUser(updated, req.session) });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Biometric registration failed.' });
  }
});

// ---------------------------------------------------------------------------
// Unlock (Requires auth session only — explicitly works while PIN-locked!)
// ---------------------------------------------------------------------------
router.post('/security/webauthn/unlock/options', requireAuth, webauthnLimiter, (req, res) => {
  const lockedSec = checkPinLockout(req.user.id);
  if (lockedSec) {
    return res.status(429).json({
      error: `Too many failed unlock attempts. Try again in ${lockedSec}s.`,
      retryAfterSec: lockedSec,
    });
  }
  if (!req.user.pin_enabled || !req.user.webauthn_enabled) {
    return res.status(400).json({ error: 'Biometric unlock is not enabled for this account.' });
  }

  let rpId;
  let expectedOrigin;
  try {
    ({ rpId, expectedOrigin } = resolveRpAndOrigin(req));
  } catch (err) {
    return res.status(403).json({ error: err.message });
  }

  const creds = db
    .prepare(`SELECT credential_id, transports FROM webauthn_credentials WHERE user_id = ? AND rp_id = ?`)
    .all(req.user.id, rpId);
  if (creds.length === 0) {
    return res.status(400).json({
      error: 'No fingerprint or face key is registered for this domain. Unlock with your PIN and add this device in Settings → Security.',
    });
  }

  const challenge = toBase64Url(crypto.randomBytes(32));
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS).toISOString();

  db.prepare(`DELETE FROM webauthn_challenges WHERE user_id = ? AND session_id = ? AND purpose = 'unlock'`).run(
    req.user.id,
    req.session.id
  );
  db.prepare(
    `INSERT INTO webauthn_challenges (id, user_id, session_id, purpose, challenge, rp_id, expected_origin, expires_at)
     VALUES (?, ?, ?, 'unlock', ?, ?, ?, ?)`
  ).run(crypto.randomUUID(), req.user.id, req.session.id, challenge, rpId, expectedOrigin, expiresAt);

  return res.json({
    options: {
      challenge,
      rpId,
      timeout: 45000,
      userVerification: 'required',
      hints: ['client-device'],
      allowCredentials: creds.map((r) => {
        let transports = [];
        try {
          const parsed = JSON.parse(r.transports || '[]');
          if (Array.isArray(parsed)) transports = parsed.filter((t) => typeof t === 'string');
        } catch {}
        const fastTransports = transports.includes('internal') ? ['internal'] : transports.length ? transports : ['internal'];
        return { id: r.credential_id, type: 'public-key', transports: fastTransports };
      }),
    },
  });
});

router.post('/security/webauthn/unlock/verify', requireAuth, webauthnLimiter, (req, res) => {
  const lockedSec = checkPinLockout(req.user.id);
  if (lockedSec) {
    return res.status(429).json({
      error: `Too many failed unlock attempts. Try again in ${lockedSec}s.`,
      retryAfterSec: lockedSec,
    });
  }

  try {
    const ch = consumeChallenge(req.user.id, req.session.id, 'unlock');
    const cred = req.body?.credential;
    if (!cred || typeof cred !== 'object' || !cred.id || !cred.response) {
      throw new Error('Missing biometric assertion payload.');
    }

    const stored = db
      .prepare(
        `SELECT * FROM webauthn_credentials WHERE credential_id = ? AND user_id = ? AND rp_id = ?`
      )
      .get(String(cred.id), req.user.id, ch.rp_id);
    if (!stored) throw new Error('Unrecognized biometric credential.');

    const clientDataBuf = fromBase64Url(cred.response.clientDataJSON);
    const authDataBuf = fromBase64Url(cred.response.authenticatorData);
    const signatureBuf = fromBase64Url(cred.response.signature);

    verifyClientData(clientDataBuf, 'webauthn.get', ch.challenge, ch.expected_origin);
    const newSignCount = verifyRpIdHashAndFlags(authDataBuf, ch.rp_id, false);

    if ((newSignCount > 0 || stored.sign_count > 0) && newSignCount <= stored.sign_count) {
      throw new Error('Authenticator signature counter did not advance (possible clone detected).');
    }

    const clientDataHash = crypto.createHash('sha256').update(clientDataBuf).digest();
    const signedData = Buffer.concat([authDataBuf, clientDataHash]);
    const ok = crypto
      .createVerify('SHA256')
      .update(signedData)
      .verify(stored.public_key_pem, signatureBuf);
    if (!ok) throw new Error('Invalid biometric cryptographic signature.');

    const nowIso = new Date().toISOString();
    resetPinFailures(req.user.id);
    db.prepare(`UPDATE webauthn_credentials SET sign_count = ?, last_used_at = ? WHERE id = ?`).run(
      newSignCount,
      nowIso,
      stored.id
    );
    db.prepare(`UPDATE sessions SET is_locked = 0 WHERE id = ?`).run(req.session.id);
    logAudit(req.user.id, 'WEBAUTHN_UNLOCK', stored.device_label, req);

    return res.json({
      ok: true,
      isLocked: false,
      settings: getSettings(req.user.id),
    });
  } catch (err) {
    const info = recordPinFailure(req.user.id);
    logAudit(req.user.id, 'WEBAUTHN_UNLOCK_FAIL', err.message || 'Verification failed', req);
    return res.status(info.lockedOut ? 429 : 403).json({
      error: info.lockedOut
        ? `Too many failed unlock attempts. Locked for ${info.lockoutSec}s.`
        : err.message || 'Biometric unlock failed. Please use your 4-digit PIN.',
    });
  }
});

module.exports = router;
