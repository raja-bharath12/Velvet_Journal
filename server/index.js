const express = require('express');
const path = require('node:path');
const fs = require('node:fs');
const cookieParser = require('cookie-parser');
const config = require('./config');
const { db, UPLOADS_DIR, isPathInsideDir } = require('./db');
const { attachSession, requireAuth, requireUnlocked } = require('./auth');
const {
  securityHeaders,
  corsMiddleware,
  csrfOriginGuard,
  noStoreHeaders,
  createRateLimiter,
} = require('./security');

const authRoutes = require('./routes/auth');
const dayLockRoutes = require('./routes/dayLock');
const webauthnRoutes = require('./routes/webauthn');
const firebaseAuthRoutes = require('./routes/firebaseAuth');
const { isEntryLockedForSession } = require('./dayLock');
const entryRoutes = require('./routes/entries');
const tagRoutes = require('./routes/tags');
const settingsRoutes = require('./routes/settings');
const statsRoutes = require('./routes/stats');
const dataRoutes = require('./routes/data');
const ideasRoutes = require('./routes/ideas');
const worldRoutes = require('./routes/world');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);

// Global security layers
app.use(securityHeaders);
app.use(corsMiddleware);
app.use(csrfOriginGuard);
app.use(cookieParser());
app.use(express.json({ limit: '5mb' }));
app.use(attachSession);

// Global API rate limiting
const apiLimiter = createRateLimiter({
  windowMs: config.rateLimitWindowMs,
  max: config.rateLimitMax,
  message: 'API rate limit exceeded. Please slow down.',
});

app.use('/api', noStoreHeaders);

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    name: 'Velvet Journal (Free)',
    version: '2.2.0',
    security: {
      headers: true,
      csrfOriginGuard: true,
      rateLimiting: true,
      lockGateAuthz: true,
      uploadsAuthz: true,
      magicByteValidation: true,
      auditLogging: true,
      worldApisEnabled: config.enableWorldApis,
    },
    time: new Date().toISOString(),
  });
});

app.use('/api', apiLimiter);
app.use('/api', authRoutes);
app.use('/api', firebaseAuthRoutes);
app.use('/api', webauthnRoutes);
app.use('/api', dayLockRoutes);
app.use('/api', entryRoutes);
app.use('/api', tagRoutes);
app.use('/api', settingsRoutes);
app.use('/api', statsRoutes);
app.use('/api', dataRoutes);
app.use('/api', ideasRoutes);
if (config.enableWorldApis) {
  app.use('/api', worldRoutes);
}

// Authenticated + Unlocked + Ownership-verified file delivery (NO public static /uploads!)
app.get('/uploads/:filename', requireAuth, requireUnlocked, (req, res) => {
  const safeName = path.basename(String(req.params.filename || ''));
  if (!safeName || safeName.startsWith('.')) return res.status(400).json({ error: 'Invalid filename' });

  const att = db
    .prepare(`SELECT a.mime_type, a.entry_id FROM attachments a WHERE a.filename = ? AND a.user_id = ?`)
    .get(safeName, req.user.id);
  const isOwnAvatar = req.user.avatar_url === `/uploads/${safeName}`;

  if (!att && !isOwnAvatar) {
    return res.status(404).json({ error: 'File not found' });
  }
  if (att && att.entry_id && isEntryLockedForSession(req.user.id, req.session.id, att.entry_id)) {
    return res.status(423).json({ error: 'This entry is locked. Unlock it to access its media.', entryLocked: true, entryId: att.entry_id });
  }

  const fullPath = path.join(UPLOADS_DIR, safeName);
  if (!isPathInsideDir(UPLOADS_DIR, fullPath) || !fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'File not found' });
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', 'sandbox');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  if (att?.mime_type) res.setHeader('Content-Type', att.mime_type);
  return res.sendFile(fullPath);
});

// Return clean 404 JSON for unknown /api/* routes (including API-only deployments)
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

const distDir = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
    const looksLikeAsset = /\.[a-zA-Z0-9]{2,6}$/.test(req.path);
    if (looksLikeAsset) {
      const p404 = path.join(distDir, '404.html');
      if (fs.existsSync(p404)) return res.status(404).sendFile(p404);
      return res.status(404).send('Not Found');
    }
    // Serve SPA shell with 404 status for unknown non-root paths so browser & crawlers see true status
    if (req.path !== '/' && req.path !== '/index.html') {
      return res.status(404).sendFile(path.join(distDir, 'index.html'));
    }
    return res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use((err, req, res, _next) => {
  console.error('Server error:', err.message);
  if (req.path.startsWith('/api') || req.accepts(['json', 'html']) === 'json') {
    return res.status(err.status || 500).json({
      error: config.isProd ? 'Internal server error' : err.message || 'Internal server error',
    });
  }
  const p500 = path.join(distDir, '500.html');
  if (fs.existsSync(p500)) return res.status(500).sendFile(p500);
  return res.status(500).send('Internal server error');
});

if (config.cookieSameSite === 'none' && !config.cookieSecure) {
  console.warn('[SECURITY WARNING] COOKIE_SAMESITE=none requires COOKIE_SECURE=true in HTTPS browsers.');
}

app.listen(config.port, config.host, () => {
  console.log(`Velvet Journal v2.2 server running at http://${config.host}:${config.port} (env=${config.nodeEnv})`);
});
