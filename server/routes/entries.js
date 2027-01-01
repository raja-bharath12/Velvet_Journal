const express = require('express');
const crypto = require('node:crypto');
const path = require('node:path');
const multer = require('multer');
const config = require('../config');
const {
  db,
  UPLOADS_DIR,
  formatLocalIsoOffset,
  plainToHtml,
  sanitizeHtml,
  stripHtml,
  hydrateEntry,
  hydrateEntries,
  getUserStorageBytes,
  removeUploadedFile,
} = require('../db');
const { requireAuth, requireUnlocked } = require('../auth');
const { hasValidMagicBytes } = require('../security');
const {
  getLockedDateSet,
  getUnlockedDateSet,
  isDateLockedForSession,
  redactEntryIfLocked,
  isFutureDate,
  isPastEditLockedForSession,
} = require('../dayLock');

const router = express.Router();
router.use(requireAuth, requireUnlocked);

const ALLOWED_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.webm', '.m4a', '.mp3', '.ogg', '.wav', '.mp4']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const rawExt = path.extname(file.originalname || '').toLowerCase();
    let safeExt = ALLOWED_EXTS.has(rawExt) ? rawExt : '';
    if (!safeExt) {
      if (/^audio\/webm/i.test(file.mimetype)) safeExt = '.webm';
      else if (/^audio\/ogg/i.test(file.mimetype)) safeExt = '.ogg';
      else if (/^audio\/wav/i.test(file.mimetype)) safeExt = '.wav';
      else if (/^audio\/(mp4|m4a|x-m4a)/i.test(file.mimetype)) safeExt = '.m4a';
      else if (/^audio\/mpeg/i.test(file.mimetype)) safeExt = '.mp3';
      else safeExt = '.png';
    }
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok =
      /^image\/(jpeg|png|webp|gif)$/i.test(file.mimetype) ||
      /^audio\/(webm|ogg|wav|mpeg|mp4|m4a|x-m4a|aac)/i.test(file.mimetype);
    cb(ok ? null : new Error('Only images (JPEG, PNG, WebP, GIF) and audio voice notes are supported.'), ok);
  },
});

function dateKeyFromIso(iso) {
  return String(iso || '').slice(0, 10);
}

router.get('/entries', (req, res) => {
  const {
    search = '',
    tagId = '',
    mood = '',
    date = '',
    month = '',
    deleted = '0',
    order = 'newest',
    favorite = '0',
  } = req.query;

  const where = ['e.user_id = ?'];
  const params = [req.user.id];

  if (deleted === '1' || deleted === 'true') where.push('e.deleted_at IS NOT NULL');
  else where.push('e.deleted_at IS NULL');

  if (search && String(search).trim()) {
    const like = `%${String(search).trim()}%`;
    where.push('(e.title LIKE ? OR e.body LIKE ?)');
    params.push(like, like);
  }

  if (tagId && String(tagId).trim()) {
    where.push(`EXISTS (SELECT 1 FROM entry_tags et WHERE et.entry_id = e.id AND et.tag_id = ?)`);
    params.push(String(tagId).trim());
  }

  if (mood !== '' && !Number.isNaN(Number(mood))) {
    where.push('e.mood = ?');
    params.push(Number(mood));
  }

  if (date && /^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
    where.push('substr(e.entry_date, 1, 10) = ?');
    params.push(String(date));
  }

  if (month && /^\d{4}-\d{2}$/.test(String(month))) {
    where.push('substr(e.entry_date, 1, 7) = ?');
    params.push(String(month));
  }

  if (favorite === '1' || favorite === 'true') where.push('e.is_favorite = 1');

  let orderSql = 'e.is_pinned DESC, e.entry_date DESC, e.created_at DESC';
  if (deleted === '1' || deleted === 'true') orderSql = 'e.deleted_at DESC';
  else if (order === 'oldest') orderSql = 'e.is_pinned DESC, e.entry_date ASC, e.created_at ASC';
  else if (order === 'updated') orderSql = 'e.is_pinned DESC, e.updated_at DESC';

  const rows = db.prepare(`SELECT e.* FROM entries e WHERE ${where.join(' AND ')} ORDER BY ${orderSql}`).all(...params);
  const lockedSet = getLockedDateSet(req.user.id);
  const unlockedSet = getUnlockedDateSet(req.session.id);
  const hasSearch = Boolean(search && String(search).trim());
  const visibleRows = [];
  for (const r of rows) {
    const dk = dateKeyFromIso(r.entry_date);
    const isLocked = lockedSet.has(dk) && !unlockedSet.has(dk);
    // Prevent probing secret content of locked days via search keyword matching!
    if (hasSearch && isLocked) continue;
    visibleRows.push(r);
  }
  const total = visibleRows.length;
  const rawLimit = req.query.limit !== undefined ? Number(req.query.limit) : NaN;
  const rawOffset = req.query.offset !== undefined ? Number(req.query.offset) : 0;
  const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0;
  const slicedRows =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? visibleRows.slice(offset, offset + Math.min(500, Math.floor(rawLimit)))
      : offset > 0
      ? visibleRows.slice(offset)
      : visibleRows;

  // Batch-hydrate tags & attachments in 2 queries total (eliminates N+1!)
  const hydrated = hydrateEntries(slicedRows);
  const out = hydrated.map((entry) => redactEntryIfLocked(entry, lockedSet, unlockedSet));
  return res.json({ entries: out, total, hasMore: offset + out.length < total });
});

router.get('/entries/on-this-day', (req, res) => {
  const more = req.query.more === '1' || req.query.more === 'true';
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const todayParam = typeof req.query.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.today) ? req.query.today : '';
  const baseNow = todayParam ? new Date(`${todayParam}T12:00:00`) : now;
  const todayKey = todayParam || `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const todayMmDd = todayKey.slice(5, 10);

  const rows = db
    .prepare(`SELECT * FROM entries WHERE user_id = ? AND deleted_at IS NULL AND substr(entry_date, 1, 10) < ? ORDER BY entry_date DESC`)
    .all(req.user.id, todayKey);

  const oneMonthAgo = new Date(baseNow);
  oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);
  const oneMonthKey = `${oneMonthAgo.getFullYear()}-${pad(oneMonthAgo.getMonth() + 1)}-${pad(oneMonthAgo.getDate())}`;

  const sixMonthsAgo = new Date(baseNow);
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
  const sixMonthKey = `${sixMonthsAgo.getFullYear()}-${pad(sixMonthsAgo.getMonth() + 1)}-${pad(sixMonthsAgo.getDate())}`;

  const matchedRows = [];
  const reasons = [];
  const lockedSet = getLockedDateSet(req.user.id);
  const unlockedSet = getUnlockedDateSet(req.session.id);
  for (const r of rows) {
    const dKey = dateKeyFromIso(r.entry_date);
    if (lockedSet.has(dKey) && !unlockedSet.has(dKey)) continue;
    const mmdd = dKey.slice(5, 10);
    const yearDiff = Number(todayKey.slice(0, 4)) - Number(dKey.slice(0, 4));
    if (mmdd === todayMmDd && yearDiff >= 1) {
      matchedRows.push(r);
      reasons.push(`${yearDiff} year${yearDiff === 1 ? '' : 's'} ago`);
    } else if (more && dKey === oneMonthKey) {
      matchedRows.push(r);
      reasons.push('1 month ago');
    } else if (more && dKey === sixMonthKey) {
      matchedRows.push(r);
      reasons.push('6 months ago');
    }
  }
  const hydrated = hydrateEntries(matchedRows);
  return res.json({ entries: hydrated.map((e, i) => ({ ...e, reason: reasons[i] })) });
});

router.get('/entries/:id', (req, res) => {
  const row = db.prepare(`SELECT * FROM entries WHERE id = ? AND user_id = ?`).get(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: 'Entry not found' });
  const dk = dateKeyFromIso(row.entry_date);
  if (isDateLockedForSession(req.user.id, req.session.id, dk)) {
    return res.status(423).json({ error: 'This date is locked. Unlock it first.', dayLocked: true, dateKey: dk });
  }
  return res.json({ entry: hydrateEntry(row) });
});

router.post('/entries', (req, res) => {
  const id = crypto.randomUUID();
  const now = new Date();
  const nowIso = now.toISOString();
  const title = typeof req.body?.title === 'string' ? req.body.title.slice(0, 300) : '';
  const bodyHtmlRaw = typeof req.body?.bodyHtml === 'string' ? sanitizeHtml(req.body.bodyHtml) : '';
  const bodyRaw = typeof req.body?.body === 'string' ? req.body.body : '';
  const bodyHtml = bodyHtmlRaw || plainToHtml(bodyRaw);
  const body = bodyRaw || stripHtml(bodyHtmlRaw);

  const rawMood = req.body?.mood;
  const mood =
    rawMood === null || rawMood === undefined || rawMood === ''
      ? null
      : Math.min(5, Math.max(1, Number(rawMood)));
  const entryDate =
    typeof req.body?.entryDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(req.body.entryDate)
      ? req.body.entryDate.length === 10
        ? `${req.body.entryDate}T${formatLocalIsoOffset(now).slice(11)}`
        : req.body.entryDate.slice(0, 19)
      : formatLocalIsoOffset(now);

  const entryDk = dateKeyFromIso(entryDate);
  if (isFutureDate(entryDk, req)) {
    return res.status(403).json({
      error: 'Future dates cannot be accessed or written until that day arrives.',
      futureDate: true,
    });
  }
  if (isDateLockedForSession(req.user.id, req.session.id, entryDk)) {
    return res.status(423).json({ error: 'This date is locked. Unlock it before adding entries.', dayLocked: true, dateKey: entryDk });
  }
  if (isPastEditLockedForSession(req.user, req.session, entryDk, req)) {
    return res.status(423).json({
      error: 'Past dates are read-only. Unlock past-date editing to add an entry on a past date.',
      pastEditLocked: true,
    });
  }

  const w = req.body?.weather && typeof req.body.weather === 'object' ? req.body.weather : null;
  const wTemp = w && w.tempC !== undefined && !Number.isNaN(Number(w.tempC)) ? Number(w.tempC) : null;
  const wLabel = w && typeof w.label === 'string' ? w.label.slice(0, 60) : null;
  const wIcon = w && typeof w.icon === 'string' ? w.icon.slice(0, 12) : null;
  const wCity = w && typeof w.city === 'string' ? w.city.slice(0, 100) : null;

  db.prepare(`
    INSERT INTO entries (id, user_id, title, body, body_html, mood, weather_temp, weather_label, weather_icon, weather_city, entry_date, is_pinned, is_favorite, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.user.id, title, body, bodyHtml, Number.isNaN(mood) ? null : mood, wTemp, wLabel, wIcon, wCity, entryDate, req.body?.isPinned ? 1 : 0, req.body?.isFavorite ? 1 : 0, nowIso, nowIso);

  if (Array.isArray(req.body?.tagIds)) {
    const link = db.prepare(`INSERT OR IGNORE INTO entry_tags (entry_id, tag_id) VALUES (?, ?)`);
    for (const tagId of req.body.tagIds) {
      const ownsTag = db.prepare(`SELECT id FROM tags WHERE id = ? AND user_id = ?`).get(tagId, req.user.id);
      if (ownsTag) link.run(id, tagId);
    }
  }

  const created = db.prepare(`SELECT * FROM entries WHERE id = ?`).get(id);
  return res.status(201).json({ entry: hydrateEntry(created) });
});

router.post('/entries/:id/duplicate', (req, res) => {
  const existing = db.prepare(`SELECT * FROM entries WHERE id = ? AND user_id = ?`).get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Entry not found' });
  if (isDateLockedForSession(req.user.id, req.session.id, dateKeyFromIso(existing.entry_date))) {
    return res.status(423).json({ error: 'This date is locked. Unlock it first.', dayLocked: true });
  }
  const newId = crypto.randomUUID();
  const now = new Date();
  const nowIso = now.toISOString();
  const title = existing.title ? `${existing.title} (Copy)` : '';
  db.prepare(`
    INSERT INTO entries (id, user_id, title, body, body_html, mood, entry_date, is_pinned, is_favorite, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
  `).run(newId, req.user.id, title, existing.body, existing.body_html, existing.mood, formatLocalIsoOffset(now), existing.is_favorite, nowIso, nowIso);

  const oldTags = db.prepare(`SELECT tag_id FROM entry_tags WHERE entry_id = ?`).all(existing.id);
  const link = db.prepare(`INSERT OR IGNORE INTO entry_tags (entry_id, tag_id) VALUES (?, ?)`);
  for (const t of oldTags) link.run(newId, t.tag_id);

  const created = db.prepare(`SELECT * FROM entries WHERE id = ?`).get(newId);
  return res.status(201).json({ entry: hydrateEntry(created) });
});

router.patch('/entries/:id', (req, res) => {
  const existing = db.prepare(`SELECT * FROM entries WHERE id = ? AND user_id = ?`).get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Entry not found' });
  const existingDk = dateKeyFromIso(existing.entry_date);
  if (isDateLockedForSession(req.user.id, req.session.id, existingDk)) {
    return res.status(423).json({ error: 'This date is locked. Unlock it before editing.', dayLocked: true });
  }
  if (isPastEditLockedForSession(req.user, req.session, existingDk, req)) {
    return res.status(423).json({
      error: 'Past entries are read-only. Unlock past-date editing to make changes.',
      pastEditLocked: true,
    });
  }
  if (typeof req.body?.entryDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(req.body.entryDate)) {
    const targetDk = req.body.entryDate.slice(0, 10);
    if (isFutureDate(targetDk, req)) {
      return res.status(403).json({ error: 'Cannot move an entry into a future date.', futureDate: true });
    }
    if (isPastEditLockedForSession(req.user, req.session, targetDk, req)) {
      return res.status(423).json({ error: 'Unlock past-date editing before moving an entry to a past date.', pastEditLocked: true });
    }
  }

  const fields = [];
  const params = [];

  if (typeof req.body?.title === 'string') {
    fields.push('title = ?');
    params.push(req.body.title.slice(0, 300));
  }
  if (typeof req.body?.bodyHtml === 'string') {
    const clean = sanitizeHtml(req.body.bodyHtml);
    fields.push('body_html = ?');
    params.push(clean);
    fields.push('body = ?');
    params.push(typeof req.body?.body === 'string' ? req.body.body : stripHtml(clean));
  } else if (typeof req.body?.body === 'string') {
    fields.push('body = ?');
    params.push(req.body.body);
    fields.push('body_html = ?');
    params.push(plainToHtml(req.body.body));
  }
  if (Object.prototype.hasOwnProperty.call(req.body || {}, 'mood')) {
    const m = req.body.mood;
    if (m === null || m === '' || m === undefined) fields.push('mood = NULL');
    else {
      const num = Number(m);
      if (!Number.isNaN(num) && num >= 1 && num <= 5) {
        fields.push('mood = ?');
        params.push(Math.round(num));
      }
    }
  }
  if (Object.prototype.hasOwnProperty.call(req.body || {}, 'weather')) {
    const w = req.body.weather;
    if (!w) {
      fields.push('weather_temp = NULL', 'weather_label = NULL', 'weather_icon = NULL', 'weather_city = NULL');
    } else if (typeof w === 'object' && !Number.isNaN(Number(w.tempC))) {
      fields.push('weather_temp = ?', 'weather_label = ?', 'weather_icon = ?', 'weather_city = ?');
      params.push(
        Number(w.tempC),
        String(w.label || '').slice(0, 60),
        String(w.icon || '🌡️').slice(0, 12),
        String(w.city || '').slice(0, 100)
      );
    }
  }
  if (typeof req.body?.entryDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(req.body.entryDate)) {
    fields.push('entry_date = ?');
    params.push(req.body.entryDate.slice(0, 19));
  }
  if (typeof req.body?.isPinned === 'boolean') {
    fields.push('is_pinned = ?');
    params.push(req.body.isPinned ? 1 : 0);
  }
  if (typeof req.body?.isFavorite === 'boolean') {
    fields.push('is_favorite = ?');
    params.push(req.body.isFavorite ? 1 : 0);
  }

  fields.push('updated_at = ?');
  params.push(new Date().toISOString());
  params.push(existing.id, req.user.id);

  db.prepare(`UPDATE entries SET ${fields.join(', ')} WHERE id = ? AND user_id = ?`).run(...params);

  if (Array.isArray(req.body?.tagIds)) {
    db.prepare(`DELETE FROM entry_tags WHERE entry_id = ?`).run(existing.id);
    const link = db.prepare(`INSERT OR IGNORE INTO entry_tags (entry_id, tag_id) VALUES (?, ?)`);
    for (const tagId of req.body.tagIds) {
      const ownsTag = db.prepare(`SELECT id FROM tags WHERE id = ? AND user_id = ?`).get(tagId, req.user.id);
      if (ownsTag) link.run(existing.id, tagId);
    }
  }

  const updated = db.prepare(`SELECT * FROM entries WHERE id = ?`).get(existing.id);
  return res.json({ entry: hydrateEntry(updated) });
});

router.delete('/entries/:id', (req, res) => {
  const existing = db.prepare(`SELECT * FROM entries WHERE id = ? AND user_id = ?`).get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Entry not found' });
  const existingDk = dateKeyFromIso(existing.entry_date);
  if (isDateLockedForSession(req.user.id, req.session.id, existingDk)) {
    return res.status(423).json({ error: 'This date is locked. Unlock it before deleting.', dayLocked: true });
  }
  if (isPastEditLockedForSession(req.user, req.session, existingDk, req)) {
    return res.status(423).json({ error: 'Past entries are read-only. Unlock past-date editing before deleting.', pastEditLocked: true });
  }

  const permanent = req.query.permanent === 'true' || req.query.permanent === '1';
  if (permanent) {
    const attachments = db.prepare(`SELECT filename FROM attachments WHERE entry_id = ? AND user_id = ?`).all(existing.id, req.user.id);
    for (const a of attachments) removeUploadedFile(a.filename);
    db.prepare(`DELETE FROM entries WHERE id = ? AND user_id = ?`).run(existing.id, req.user.id);
    return res.json({ ok: true, permanent: true });
  }

  db.prepare(`UPDATE entries SET deleted_at = ?, is_pinned = 0 WHERE id = ? AND user_id = ?`).run(new Date().toISOString(), existing.id, req.user.id);
  const updated = db.prepare(`SELECT * FROM entries WHERE id = ?`).get(existing.id);
  return res.json({ ok: true, entry: hydrateEntry(updated) });
});

router.post('/entries/:id/restore', (req, res) => {
  const existing = db.prepare(`SELECT * FROM entries WHERE id = ? AND user_id = ?`).get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Entry not found' });
  const existingDk = dateKeyFromIso(existing.entry_date);
  if (isDateLockedForSession(req.user.id, req.session.id, existingDk)) {
    return res.status(423).json({ error: 'This date is locked. Unlock it before restoring.', dayLocked: true });
  }
  if (isPastEditLockedForSession(req.user, req.session, existingDk, req)) {
    return res.status(423).json({ error: 'Past entries are read-only. Unlock past-date editing before restoring.', pastEditLocked: true });
  }
  db.prepare(`UPDATE entries SET deleted_at = NULL, updated_at = ? WHERE id = ? AND user_id = ?`).run(new Date().toISOString(), existing.id, req.user.id);
  const updated = db.prepare(`SELECT * FROM entries WHERE id = ?`).get(existing.id);
  return res.json({ ok: true, entry: hydrateEntry(updated) });
});

router.post('/entries/empty-trash', (req, res) => {
  const trashed = db.prepare(`SELECT id, entry_date FROM entries WHERE user_id = ? AND deleted_at IS NOT NULL`).all(req.user.id);
  const lockedSet = getLockedDateSet(req.user.id);
  const unlockedSet = getUnlockedDateSet(req.session.id);
  let deletedCount = 0;
  for (const row of trashed) {
    const dk = dateKeyFromIso(row.entry_date);
    if (lockedSet.has(dk) && !unlockedSet.has(dk)) continue;
    if (isPastEditLockedForSession(req.user, req.session, dk, req)) continue;
    const attachments = db.prepare(`SELECT filename FROM attachments WHERE entry_id = ?`).all(row.id);
    for (const a of attachments) removeUploadedFile(a.filename);
    db.prepare(`DELETE FROM entries WHERE id = ? AND user_id = ?`).run(row.id, req.user.id);
    deletedCount += 1;
  }
  return res.json({ ok: true, deletedCount });
});

router.post('/entries/:id/attachments', (req, res) => {
  const entry = db.prepare(`SELECT id, entry_date FROM entries WHERE id = ? AND user_id = ?`).get(req.params.id, req.user.id);
  if (!entry) return res.status(404).json({ error: 'Entry not found' });
  const entryDk = dateKeyFromIso(entry.entry_date);
  if (isDateLockedForSession(req.user.id, req.session.id, entryDk)) {
    return res.status(423).json({ error: 'This date is locked. Unlock it first.', dayLocked: true });
  }
  if (isPastEditLockedForSession(req.user, req.session, entryDk, req)) {
    return res.status(423).json({ error: 'Past entries are read-only. Unlock past-date editing to attach files.', pastEditLocked: true });
  }

  upload.array('files', 10)(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Upload failed' });
    const files = req.files || [];
    const maxBytes = config.maxUserStorageMb * 1024 * 1024;
    let usedBytes = getUserStorageBytes(req.user.id);
    const insert = db.prepare(`
      INSERT INTO attachments (id, user_id, entry_id, filename, original_name, mime_type, size, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const nowIso = new Date().toISOString();
    const created = [];
    let quotaExceeded = false;
    for (const f of files) {
      if (!hasValidMagicBytes(f.path, f.mimetype)) {
        removeUploadedFile(f.filename);
        continue;
      }
      if (usedBytes + f.size > maxBytes) {
        removeUploadedFile(f.filename);
        quotaExceeded = true;
        continue;
      }
      const id = crypto.randomUUID();
      insert.run(id, req.user.id, entry.id, f.filename, f.originalname, f.mimetype, f.size, nowIso);
      usedBytes += f.size;
      created.push({
        id,
        entryId: entry.id,
        url: `/uploads/${f.filename}`,
        filename: f.filename,
        originalName: f.originalname,
        mimeType: f.mimetype,
        kind: String(f.mimetype || '').startsWith('audio/') ? 'audio' : 'image',
        size: f.size,
        createdAt: nowIso,
      });
    }
    if (files.length > 0 && created.length === 0) {
      if (quotaExceeded) {
        return res.status(413).json({
          error: `Storage limit reached (${config.maxUserStorageMb} MB). Enable Encrypted Google Drive Sync to keep uploading.`,
        });
      }
      return res.status(400).json({ error: 'Uploaded file signature did not match its declared image/audio type.' });
    }
    db.prepare(`UPDATE entries SET updated_at = ? WHERE id = ?`).run(nowIso, entry.id);
    return res.status(201).json({ attachments: created, quotaExceeded });
  });
});

router.delete('/attachments/:id', (req, res) => {
  const att = db.prepare(`SELECT a.*, e.entry_date FROM attachments a LEFT JOIN entries e ON e.id = a.entry_id WHERE a.id = ? AND a.user_id = ?`).get(req.params.id, req.user.id);
  if (!att) return res.status(404).json({ error: 'Attachment not found' });
  if (att.entry_date) {
    const attDk = dateKeyFromIso(att.entry_date);
    if (isDateLockedForSession(req.user.id, req.session.id, attDk)) {
      return res.status(423).json({ error: 'This date is locked. Unlock it first.', dayLocked: true });
    }
    if (isPastEditLockedForSession(req.user, req.session, attDk, req)) {
      return res.status(423).json({ error: 'Past entries are read-only. Unlock past-date editing first.', pastEditLocked: true });
    }
  }
  removeUploadedFile(att.filename);
  db.prepare(`DELETE FROM attachments WHERE id = ? AND user_id = ?`).run(att.id, req.user.id);
  return res.json({ ok: true });
});

router.get('/gallery', (req, res) => {
  const rows = db
    .prepare(`
      SELECT a.id, a.entry_id, a.filename, a.original_name, a.mime_type, a.size, a.created_at,
             e.title AS entry_title, e.entry_date, e.mood
      FROM attachments a
      INNER JOIN entries e ON e.id = a.entry_id
      WHERE a.user_id = ? AND e.deleted_at IS NULL AND a.mime_type LIKE 'image/%'
      ORDER BY e.entry_date DESC, a.created_at DESC
    `)
    .all(req.user.id);

  const lockedSet = getLockedDateSet(req.user.id);
  const unlockedSet = getUnlockedDateSet(req.session.id);
  const visible = rows.filter((r) => {
    const dk = dateKeyFromIso(r.entry_date);
    return !(lockedSet.has(dk) && !unlockedSet.has(dk));
  });

  const total = visible.length;
  const rawLimit = req.query.limit !== undefined ? Number(req.query.limit) : NaN;
  const rawOffset = req.query.offset !== undefined ? Number(req.query.offset) : 0;
  const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0;
  const page =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? visible.slice(offset, offset + Math.min(500, Math.floor(rawLimit)))
      : offset > 0
      ? visible.slice(offset)
      : visible;

  return res.json({
    total,
    hasMore: offset + page.length < total,
    images: page.map((r) => ({
      id: r.id,
      entryId: r.entry_id,
      url: `/uploads/${r.filename}`,
      originalName: r.original_name,
      mimeType: r.mime_type,
      size: r.size,
      createdAt: r.created_at,
      entryTitle: r.entry_title,
      entryDate: r.entry_date,
      mood: r.mood === null ? null : Number(r.mood),
    })),
  });
});

module.exports = router;
