const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');

let cachedKey = null;

function getEncryptionKey() {
  if (cachedKey) return cachedKey;

  if (config.tokenEncryptionKey) {
    cachedKey = crypto.createHash('sha256').update(config.tokenEncryptionKey).digest();
    return cachedKey;
  }

  fs.mkdirSync(config.dataDir, { recursive: true });
  const keyFile = path.join(config.dataDir, '.token_key');
  if (fs.existsSync(keyFile)) {
    const raw = fs.readFileSync(keyFile, 'utf8').trim();
    const buf = Buffer.from(raw, 'hex');
    if (buf.length === 32) {
      cachedKey = buf;
      return cachedKey;
    }
  }

  const generated = crypto.randomBytes(32);
  fs.writeFileSync(keyFile, generated.toString('hex'), { mode: 0o600 });
  if (config.isProd) {
    console.warn(
      'Notice: TOKEN_ENCRYPTION_KEY is not set. Generated local key file inside DIARY_DATA_DIR (.token_key). Back it up or set TOKEN_ENCRYPTION_KEY in env.'
    );
  }
  cachedKey = generated;
  return cachedKey;
}

function encryptSecretToken(plaintext) {
  const s = String(plaintext || '');
  if (!s) return null;
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(s, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

function decryptSecretToken(stored) {
  if (!stored || typeof stored !== 'string') return null;
  const parts = stored.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  try {
    const key = getEncryptionKey();
    const iv = Buffer.from(parts[1], 'hex');
    const tag = Buffer.from(parts[2], 'hex');
    const enc = Buffer.from(parts[3], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

module.exports = {
  encryptSecretToken,
  decryptSecretToken,
};
