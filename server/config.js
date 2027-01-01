const fs = require('node:fs');
const path = require('node:path');

// Minimal zero-dependency .env loader (does not overwrite real env vars)
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

function toBool(v, fallback = false) {
  if (v === undefined || v === '') return fallback;
  return /^(1|true|yes|on)$/i.test(String(v).trim());
}

function toNum(v, fallback, min, max) {
  const n = Number(v);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

const DEFAULT_ORIGINS = [
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3456',
  'http://127.0.0.1:3456',
  'http://127.0.0.1:3457',
];

const extraOrigins = String(process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const isProd = process.env.NODE_ENV === 'production';

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  port: toNum(process.env.PORT, 3456, 1, 65535),
  host: process.env.HOST || '127.0.0.1',
  trustProxy: toBool(process.env.TRUST_PROXY, false),
  dataDir: process.env.DIARY_DATA_DIR
    ? path.resolve(process.env.DIARY_DATA_DIR)
    : path.join(__dirname, 'data'),
  uploadsDir: process.env.DIARY_UPLOADS_DIR
    ? path.resolve(process.env.DIARY_UPLOADS_DIR)
    : path.join(__dirname, 'uploads'),
  cookieSecure: toBool(process.env.COOKIE_SECURE, isProd),
  cookieSameSite: ['lax', 'strict', 'none'].includes(String(process.env.COOKIE_SAMESITE || '').toLowerCase())
    ? String(process.env.COOKIE_SAMESITE).toLowerCase()
    : 'lax',
  sessionTtlDays: toNum(process.env.SESSION_TTL_DAYS, 30, 1, 365),
  auditRetentionDays: toNum(process.env.AUDIT_RETENTION_DAYS, 90, 7, 3650),
  maxUserStorageMb: toNum(process.env.MAX_USER_STORAGE_MB, 500, 10, 50000),
  allowGuestMode: toBool(process.env.ALLOW_GUEST_MODE, true),
  tokenEncryptionKey: String(process.env.TOKEN_ENCRYPTION_KEY || '').trim(),
  allowedOrigins: new Set([...DEFAULT_ORIGINS, ...extraOrigins]),
  rateLimitWindowMs: toNum(process.env.RATE_LIMIT_WINDOW_MS, 60 * 1000, 5000, 3600000),
  rateLimitMax: toNum(process.env.RATE_LIMIT_MAX, 300, 20, 10000),
  authRateLimitMax: toNum(process.env.AUTH_RATE_LIMIT_MAX, 12, 3, 200),
  pinMaxAttempts: toNum(process.env.PIN_MAX_ATTEMPTS, 5, 3, 20),
  pinLockoutMs: toNum(process.env.PIN_LOCKOUT_MS, 5 * 60 * 1000, 10000, 24 * 3600000),
  enableWorldApis: toBool(process.env.ENABLE_WORLD_APIS, true),
  // Google OAuth 2.0 (OpenID Connect + PKCE)
  googleClientId: String(process.env.GOOGLE_CLIENT_ID || '').trim(),
  googleClientSecret: String(process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  googleRedirectUri: String(
    process.env.GOOGLE_REDIRECT_URI ||
      `http://localhost:${toNum(process.env.PORT, 3456, 1, 65535)}/api/auth/google/callback`
  ).trim(),
  appPublicUrl: String(
    process.env.APP_PUBLIC_URL || `http://localhost:${toNum(process.env.PORT, 3456, 1, 65535)}`
  ).trim().replace(/\/+$/, ''),
  // Email recovery (Gmail SMTP App Password OR Resend API)
  resendApiKey: String(process.env.RESEND_API_KEY || '').trim(),
  smtpHost: String(process.env.SMTP_HOST || '').trim(),
  smtpPort: toNum(process.env.SMTP_PORT, 465, 1, 65535),
  smtpSecure: toBool(process.env.SMTP_SECURE, toNum(process.env.SMTP_PORT, 465, 1, 65535) === 465),
  smtpUser: String(process.env.SMTP_USER || '').trim(),
  smtpPass: String(process.env.SMTP_PASS || '').trim(),
  mailFrom: String(process.env.MAIL_FROM || '').trim(),
};

module.exports = config;
