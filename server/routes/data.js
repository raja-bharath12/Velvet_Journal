const express = require('express');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const multer = require('multer');
const JSZip = require('jszip');
const config = require('../config');
const {
  db,
  UPLOADS_DIR,
  getSettings,
  hydrateEntries,
  getUserStorageBytes,
  withTransaction,
  isPathInsideDir,
  removeUploadedFile,
  formatLocalIsoOffset,
  plainToHtml,
  sanitizeHtml,
  stripHtml,
  logAudit,
} = require('../db');
const { requireAuth, requireUnlocked } = require('../auth');
const { hasValidMagicBytes, createRateLimiter } = require('../security');
const { getLockedEntrySet, getUnlockedEntrySet, isFutureDate, isPastEditLockedForSession } = require('../dayLock');
const dayLockRouter = require('./dayLock');

const pdfExportLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyFn: (req) => `pdf-export:${req.user.id}:${req.ip}`,
  message: 'Too many password-verified PDF export attempts. Please wait a few minutes.',
});

const MAX_IMPORT_ENTRIES = 10_000;
const MAX_BODY_CHARS = 500_000;

const router = express.Router();
router.use(requireAuth, requireUnlocked);

const memUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

const MOOD_LABELS = { 1: 'Awful', 2: 'Low', 3: 'Okay', 4: 'Good', 5: 'Great' };

function getAllActiveEntries(userId, sessionId = null) {
  const rows = db
    .prepare(`SELECT * FROM entries WHERE user_id = ? AND deleted_at IS NULL ORDER BY entry_date DESC`)
    .all(userId);
  const lockedSet = getLockedEntrySet(userId);
  const unlockedSet = getUnlockedEntrySet(sessionId);
  const visible = rows.filter((r) => !(lockedSet.has(r.id) && !unlockedSet.has(r.id)));
  return hydrateEntries(visible);
}

function getAllTags(userId) {
  return db
    .prepare(`SELECT id, name, color, created_at FROM tags WHERE user_id = ? ORDER BY name ASC`)
    .all(userId);
}

function ensureTag(userId, name, color = '#7c5cbf') {
  const cleanName = String(name || '').trim().slice(0, 48);
  if (!cleanName) return null;
  const existing = db
    .prepare(`SELECT id FROM tags WHERE user_id = ? AND lower(name) = lower(?)`)
    .get(userId, cleanName);
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#7c5cbf';
  db.prepare(`INSERT INTO tags (id, user_id, name, color, created_at) VALUES (?, ?, ?, ?, ?)`).run(
    id,
    userId,
    cleanName,
    safeColor,
    new Date().toISOString()
  );
  return id;
}

router.post('/export/diary-pages', pdfExportLimiter, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');

  const lockedSet = getLockedEntrySet(req.user.id);
  const unlockedSet = getUnlockedEntrySet(req.session.id);
  const hasLockedPages = [...lockedSet].some((id) => !unlockedSet.has(id));

  if (hasLockedPages) {
    if (!req.user.day_lock_enabled || !req.user.day_lock_hash) {
      return res.status(400).json({ error: 'Page-lock password is not configured for this account.' });
    }
    const password = String(req.body?.password || '');
    if (!password) {
      return res.status(400).json({ error: 'Enter your page-lock password to include locked pages in this PDF.' });
    }
    const check = await dayLockRouter.verifyDayLockPassword(req.user, password, req);
    if (!check.ok) {
      return res.status(check.status).json({ error: check.error, retryAfterSec: check.retryAfterSec });
    }
  }

  // Ephemeral one-shot read ONLY: intentionally never touches session_unlocked_entries,
  // so every locked page stays 100% locked inside the diary UI and all other APIs.
  const rows = db
    .prepare(`SELECT * FROM entries WHERE user_id = ? AND deleted_at IS NULL ORDER BY entry_date ASC`)
    .all(req.user.id);
  const hydrated = hydrateEntries(rows).map((entry) => ({
    ...entry,
    isEntryLocked: false,
    isDayLocked: false,
  }));
  logAudit(req.user.id, hasLockedPages ? 'DIARY_PDF_EXPORT_ALL_LOCKED_VERIFIED' : 'DIARY_PDF_EXPORT', `${hydrated.length} page(s)`, req);
  return res.json({ entries: hydrated });
});

router.get('/export/txt', (req, res) => {
  const entries = getAllActiveEntries(req.user.id, req.session.id);
  const lines = [
    'Velvet Journal Export',
    `Exported: ${new Date().toISOString()}`,
    `Entries: ${entries.length}`,
    '='.repeat(48),
    '',
  ];
  for (const e of entries) {
    lines.push(`Date: ${e.entryDate}`);
    if (e.mood) lines.push(`Mood: ${MOOD_LABELS[e.mood] || e.mood}`);
    if (e.weather) lines.push(`Weather: ${e.weather.icon} ${e.weather.tempC}°C ${e.weather.label}${e.weather.city ? ` (${e.weather.city})` : ''}`);
    if (e.tags.length > 0) lines.push(`Tags: ${e.tags.map((t) => `#${t.name}`).join(' ')}`);
    if (e.title) lines.push(`Title: ${e.title}`);
    lines.push('');
    lines.push(e.body || '');
    lines.push('');
    lines.push('-'.repeat(48));
    lines.push('');
  }
  logAudit(req.user.id, 'DATA_EXPORTED', 'TXT export', req);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="velvet-journal-export.txt"');
  return res.send(lines.join('\n'));
});

router.get('/export/json', (req, res) => {
  const payload = {
    app: 'Velvet Journal',
    version: 2,
    exportedAt: new Date().toISOString(),
    settings: getSettings(req.user.id),
    tags: getAllTags(req.user.id),
    entries: getAllActiveEntries(req.user.id, req.session.id),
  };
  logAudit(req.user.id, 'DATA_EXPORTED', 'JSON backup', req);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="velvet-journal-backup.json"');
  return res.send(JSON.stringify(payload, null, 2));
});

router.get('/export/zip', async (req, res) => {
  try {
    const zip = new JSZip();
    const entries = getAllActiveEntries(req.user.id, req.session.id);
    const tags = getAllTags(req.user.id);
    const settings = getSettings(req.user.id);

    zip.file(
      'backup.json',
      JSON.stringify(
        {
          app: 'Velvet Journal',
          version: 2,
          exportedAt: new Date().toISOString(),
          settings,
          tags,
          entries,
        },
        null,
        2
      )
    );
    zip.file('tags.json', JSON.stringify(tags, null, 2));
    zip.file('entries.json', JSON.stringify(entries, null, 2));

    const mediaFolder = zip.folder('media');
    for (const e of entries) {
      for (const a of e.attachments) {
        const safeName = path.basename(a.filename);
        const full = path.join(UPLOADS_DIR, safeName);
        if (isPathInsideDir(UPLOADS_DIR, full) && fs.existsSync(full)) {
          // Stream file directly instead of buffering every attachment with readFileSync
          mediaFolder.file(safeName, fs.createReadStream(full));
        }
      }
    }

    logAudit(req.user.id, 'DATA_EXPORTED', 'ZIP full backup', req);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="velvet-journal-backup.zip"');
    const stream = zip.generateNodeStream({
      type: 'nodebuffer',
      streamFiles: true,
      compression: 'DEFLATE',
      compressionOptions: { level: 5 },
    });
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).json({ error: 'Failed to stream backup archive.' });
      else res.end();
    });
    return stream.pipe(res);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to build backup archive.' });
  }
});

function importNormalizedEntries(user, session, rawTags, rawEntries, req) {
  if (rawEntries.length > MAX_IMPORT_ENTRIES) {
    const err = new Error(`Too many entries in backup (max ${MAX_IMPORT_ENTRIES.toLocaleString()}).`);
    err.status = 400;
    throw err;
  }

  const maxBytes = config.maxUserStorageMb * 1024 * 1024;
  let projectedTextBytes = getUserStorageBytes(user.id) + Number(
    db.prepare(`SELECT COALESCE(SUM(length(title) + length(body) + length(body_html)), 0) AS b FROM entries WHERE user_id = ?`).get(user.id)?.b || 0
  );

  return withTransaction(() => {
    const tagMap = new Map();
    let importedTags = 0;
    let importedEntries = 0;
    let skippedFuture = 0;
    let skippedLocked = 0;

    if (Array.isArray(rawTags)) {
      for (const t of rawTags.slice(0, 500)) {
        const id = ensureTag(user.id, t.name, t.color);
        if (id) {
          if (t.id) tagMap.set(t.id, id);
          tagMap.set(String(t.name).toLowerCase(), id);
          importedTags += 1;
        }
      }
    }

    const insertEntry = db.prepare(`
      INSERT INTO entries (id, user_id, title, body, body_html, mood, weather_temp, weather_label, weather_icon, weather_city, entry_date, is_pinned, is_favorite, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const linkTag = db.prepare(`INSERT OR IGNORE INTO entry_tags (entry_id, tag_id) VALUES (?, ?)`);

    const nowIso = new Date().toISOString();
    for (const e of rawEntries) {
      if (!e || typeof e !== 'object') continue;
      const rawDate = e.entryDate || e.entry_date || e.creationDate || e.date_journal || nowIso;
      let entryDate = formatLocalIsoOffset(new Date());
      if (typeof rawDate === 'number' && Number.isFinite(rawDate)) {
        entryDate = formatLocalIsoOffset(new Date(rawDate));
      } else if (typeof rawDate === 'string' && rawDate.length >= 10) {
        const parsed = new Date(rawDate);
        entryDate = Number.isNaN(parsed.getTime()) ? rawDate.slice(0, 19) : formatLocalIsoOffset(parsed);
      }
      const dateKey = String(entryDate).slice(0, 10);
      if (isFutureDate(dateKey, req)) {
        skippedFuture += 1;
        continue;
      }
      if (isPastEditLockedForSession(user, session, dateKey, req)) {
        skippedLocked += 1;
        continue;
      }

      const newId = crypto.randomUUID();
      const title = String(e.title || '').slice(0, 300);
      const rawHtml = typeof e.bodyHtml === 'string' && e.bodyHtml.trim() ? sanitizeHtml(e.bodyHtml.slice(0, MAX_BODY_CHARS)) : '';
      const body = String(e.body || e.text || '').slice(0, MAX_BODY_CHARS) || stripHtml(rawHtml);
      const bodyHtml = rawHtml || plainToHtml(body);

      projectedTextBytes += Buffer.byteLength(title, 'utf8') + Buffer.byteLength(body, 'utf8') + Buffer.byteLength(bodyHtml, 'utf8');
      if (projectedTextBytes > maxBytes) {
        const err = new Error(`Storage limit reached (${config.maxUserStorageMb} MB).`);
        err.status = 413;
        throw err;
      }

      const numMood = e.mood !== null && e.mood !== undefined && e.mood !== '' ? Number(e.mood) : NaN;
      const moodVal = Number.isFinite(numMood) ? Math.min(5, Math.max(1, Math.round(numMood))) : null;
      const w = e.weather && typeof e.weather === 'object' && Number.isFinite(Number(e.weather.tempC)) ? e.weather : null;

      insertEntry.run(
        newId,
        user.id,
        title,
        body,
        bodyHtml,
        moodVal,
        w ? Number(w.tempC) : null,
        w ? String(w.label || '').slice(0, 60) : null,
        w ? String(w.icon || '🌡️').slice(0, 12) : null,
        w ? String(w.city || '').slice(0, 100) : null,
        entryDate,
        e.isPinned ? 1 : 0,
        e.isFavorite ? 1 : 0,
        e.createdAt || nowIso,
        e.updatedAt || nowIso
      );

      if (Array.isArray(e.tags)) {
        for (const t of e.tags.slice(0, 50)) {
          const tagId =
            typeof t === 'string'
              ? ensureTag(user.id, t)
              : tagMap.get(t.id) || ensureTag(user.id, t.name, t.color);
          if (tagId) linkTag.run(newId, tagId);
        }
      }
      importedEntries += 1;
    }

    return { importedEntries, importedTags, skippedFuture, skippedLocked, lastMap: null };
  });
}

router.post('/import/json', memUpload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Please select a JSON file.' });
    const data = JSON.parse(req.file.buffer.toString('utf8'));
    const rawEntries = Array.isArray(data) ? data : Array.isArray(data.entries) ? data.entries : [];
    const rawTags = Array.isArray(data.tags) ? data.tags : [];
    const result = importNormalizedEntries(req.user, req.session, rawTags, rawEntries, req);
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(err?.status || 400).json({ error: err?.status ? err.message : 'Invalid JSON backup file.' });
  }
});

router.post('/import/zip', memUpload.single('file'), async (req, res) => {
  const writtenFiles = [];
  try {
    if (!req.file) return res.status(400).json({ error: 'Please select a ZIP backup file.' });
    const zip = await JSZip.loadAsync(req.file.buffer);
    const zipFileNames = Object.keys(zip.files);
    if (zipFileNames.length > 2000) {
      return res.status(400).json({ error: 'ZIP archive contains too many files (max 2,000).' });
    }
    let rawEntries = [];
    let rawTags = [];

    if (zip.file('backup.json')) {
      const parsed = JSON.parse(await zip.file('backup.json').async('string'));
      rawEntries = Array.isArray(parsed.entries) ? parsed.entries : [];
      rawTags = Array.isArray(parsed.tags) ? parsed.tags : [];
    } else if (zip.file('entries.json')) {
      rawEntries = JSON.parse(await zip.file('entries.json').async('string'));
      if (zip.file('tags.json')) {
        rawTags = JSON.parse(await zip.file('tags.json').async('string'));
      }
    } else {
      return res.status(400).json({ error: 'ZIP does not contain backup.json or entries.json.' });
    }

    if (rawEntries.length > 10000) {
      return res.status(400).json({ error: 'Too many entries in backup (max 10,000).' });
    }
    // Extract media asynchronously FIRST (zip-bomb guard + magic-byte check + quota), then run SQLite inserts in a single atomic transaction
    const MAX_UNCOMPRESSED_BYTES = 200 * 1024 * 1024;
    const maxUserBytes = config.maxUserStorageMb * 1024 * 1024;
    let totalExtracted = 0;
    let usedBytes = getUserStorageBytes(req.user.id);
    const preparedEntries = [];
    const ALLOWED_EXTS = new Set(['.webm', '.m4a', '.mp3', '.ogg', '.wav']);

    for (const e of rawEntries) {
      const media = [];
      if (Array.isArray(e.attachments)) {
        for (const a of e.attachments) {
          const safeOld = path.basename(String(a.filename || ''));
          const mime = String(a.mimeType || '').toLowerCase();
          if (!/^audio\/(webm|ogg|wav|mpeg|mp4|m4a|x-m4a|aac)/i.test(mime)) continue;
          const zFile = zip.file(`media/${safeOld}`);
          if (!zFile) continue;
          const ext = path.extname(safeOld).toLowerCase();
          if (!ALLOWED_EXTS.has(ext)) continue;
          const buf = await zFile.async('nodebuffer');
          if (buf.length > 20 * 1024 * 1024) continue;
          totalExtracted += buf.length;
          if (totalExtracted > MAX_UNCOMPRESSED_BYTES) {
            for (const f of writtenFiles) removeUploadedFile(f);
            return res.status(400).json({ error: 'ZIP backup exceeds maximum safe uncompressed limit (200 MB).' });
          }
          if (usedBytes + buf.length > maxUserBytes) {
            continue;
          }
          const newName = `${crypto.randomUUID()}${ext}`;
          const destPath = path.join(UPLOADS_DIR, newName);
          fs.writeFileSync(destPath, buf);
          // Validate true magic bytes so disguised non-audio files cannot enter uploads/
          if (!hasValidMagicBytes(destPath, mime)) {
            removeUploadedFile(newName);
            continue;
          }
          writtenFiles.push(newName);
          usedBytes += buf.length;
          media.push({
            newName,
            originalName: String(a.originalName || safeOld).slice(0, 160),
            mimeType: mime,
            size: buf.length,
          });
        }
      }
      preparedEntries.push({ entry: e, media });
    }

    let importedEntries = 0;
    let importedMedia = 0;
    const nowIso = new Date().toISOString();

    withTransaction(() => {
      const insertEntry = db.prepare(`
        INSERT INTO entries (id, user_id, title, body, body_html, mood, weather_temp, weather_label, weather_icon, weather_city, entry_date, is_pinned, is_favorite, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const linkTag = db.prepare(`INSERT OR IGNORE INTO entry_tags (entry_id, tag_id) VALUES (?, ?)`);
      const insertAtt = db.prepare(`
        INSERT INTO attachments (id, user_id, entry_id, filename, original_name, mime_type, size, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const tagMap = new Map();
      for (const t of rawTags) {
        const id = ensureTag(req.user.id, t.name, t.color);
        if (id && t.id) tagMap.set(t.id, id);
      }

      for (const item of preparedEntries) {
        const e = item.entry;
        if (!e || typeof e !== 'object') continue;
        const entryDate = String(e.entryDate || formatLocalIsoOffset(new Date())).slice(0, 19);
        const dateKey = entryDate.slice(0, 10);
        if (isFutureDate(dateKey, req) || isPastEditLockedForSession(req.user, req.session, dateKey, req)) {
          for (const m of item.media) removeUploadedFile(m.newName);
          continue;
        }
        const newEntryId = crypto.randomUUID();
        const rawHtml = typeof e.bodyHtml === 'string' && e.bodyHtml.trim() ? sanitizeHtml(e.bodyHtml.slice(0, MAX_BODY_CHARS)) : '';
        const bodyStr = String(e.body || '').slice(0, MAX_BODY_CHARS) || stripHtml(rawHtml);
        const bodyHtml = rawHtml || plainToHtml(bodyStr);
        const numMood = e.mood !== null && e.mood !== undefined && e.mood !== '' ? Number(e.mood) : NaN;
        const moodVal = Number.isFinite(numMood) ? Math.min(5, Math.max(1, Math.round(numMood))) : null;
        const w = e.weather && typeof e.weather === 'object' && Number.isFinite(Number(e.weather.tempC)) ? e.weather : null;
        insertEntry.run(
          newEntryId,
          req.user.id,
          String(e.title || '').slice(0, 300),
          bodyStr,
          bodyHtml,
          moodVal,
          w ? Number(w.tempC) : null,
          w ? String(w.label || '').slice(0, 60) : null,
          w ? String(w.icon || '🌡️').slice(0, 12) : null,
          w ? String(w.city || '').slice(0, 100) : null,
          entryDate,
          e.isPinned ? 1 : 0,
          e.isFavorite ? 1 : 0,
          e.createdAt || nowIso,
          e.updatedAt || nowIso
        );
        if (Array.isArray(e.tags)) {
          for (const t of e.tags.slice(0, 50)) {
            const tid = typeof t === 'string' ? ensureTag(req.user.id, t) : tagMap.get(t.id) || ensureTag(req.user.id, t.name, t.color);
            if (tid) linkTag.run(newEntryId, tid);
          }
        }
        for (const m of item.media) {
          insertAtt.run(crypto.randomUUID(), req.user.id, newEntryId, m.newName, m.originalName, m.mimeType, m.size, nowIso);
          importedMedia += 1;
        }
        importedEntries += 1;
      }
    });

    return res.json({ ok: true, importedEntries, importedMedia });
  } catch {
    for (const f of writtenFiles) removeUploadedFile(f);
    return res.status(400).json({ error: 'Could not read ZIP archive.' });
  }
});

router.post('/import/journey', memUpload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Please select a Journey JSON file.' });
    const parsed = JSON.parse(req.file.buffer.toString('utf8'));
    const list = Array.isArray(parsed) ? parsed : [parsed];
    const normalized = list.map((item) => {
      let mood = null;
      if (typeof item.sentiment === 'number') {
        mood = item.sentiment >= 0.5 ? 5 : item.sentiment > 0 ? 4 : item.sentiment === 0 ? 3 : item.sentiment > -0.5 ? 2 : 1;
      } else if (typeof item.mood === 'number') {
        mood = Math.min(5, Math.max(1, item.mood));
      }
      const rawHtml = sanitizeHtml(String(item.text || ''));
      const rawText = stripHtml(rawHtml);
      return {
        title: String(item.title || '').slice(0, 300),
        body: rawText,
        bodyHtml: rawHtml,
        mood,
        entryDate: item.date_journal || new Date().toISOString(),
        tags: Array.isArray(item.tags) ? item.tags : [],
      };
    });
    const result = importNormalizedEntries(req.user, req.session, [], normalized, req);
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(err?.status || 400).json({ error: err?.status ? err.message : 'Invalid Journey export file.' });
  }
});

router.post('/import/dayone', memUpload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Please select a Day One JSON file.' });
    const parsed = JSON.parse(req.file.buffer.toString('utf8'));
    const list = Array.isArray(parsed.entries) ? parsed.entries : Array.isArray(parsed) ? parsed : [];
    const normalized = list.map((item) => {
      const fullText = String(item.text || '');
      const lines = fullText.split('\n');
      let title = '';
      let body = fullText;
      if (lines[0] && lines[0].startsWith('# ')) {
        title = lines[0].slice(2).trim();
        body = lines.slice(1).join('\n').trim();
      }
      return {
        title,
        body,
        mood: null,
        entryDate: item.creationDate || new Date().toISOString(),
        tags: Array.isArray(item.tags) ? item.tags : [],
      };
    });
    const result = importNormalizedEntries(req.user, req.session, [], normalized, req);
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(err?.status || 400).json({ error: err?.status ? err.message : 'Invalid Day One export file.' });
  }
});

module.exports = router;
