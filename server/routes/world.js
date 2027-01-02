const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { db, UPLOADS_DIR, getUserStorageBytes, isPathInsideDir, removeUploadedFile, logAudit } = require('../db');
const { requireAuth, requireUnlocked } = require('../auth');
const { getLockedEntrySet, getUnlockedEntrySet, isPastEditLockedForSession } = require('../dayLock');

const router = express.Router();
router.use(requireAuth, requireUnlocked);

const MAX_CACHE_KEYS = 500;
const cache = new Map();
const cacheSweep = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of cache.entries()) {
    if (now > v.expiresAt) cache.delete(k);
  }
}, 10 * 60 * 1000);
cacheSweep.unref?.();

function getCached(key) {
  const item = cache.get(key);
  if (!item) return null;
  if (Date.now() > item.expiresAt) {
    cache.delete(key);
    return null;
  }
  return item.data;
}
function setCached(key, data, ttlMs) {
  if (cache.size >= MAX_CACHE_KEYS) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, { expiresAt: Date.now() + ttlMs, data });
}

const WMO_CODES = {
  0: { label: 'Clear sky', icon: '☀️' },
  1: { label: 'Mainly clear', icon: '🌤️' },
  2: { label: 'Partly cloudy', icon: '⛅' },
  3: { label: 'Overcast', icon: '☁️' },
  45: { label: 'Fog', icon: '🌫️' },
  48: { label: 'Rime fog', icon: '🌫️' },
  51: { label: 'Light drizzle', icon: '🌦️' },
  53: { label: 'Drizzle', icon: '🌦️' },
  55: { label: 'Dense drizzle', icon: '🌧️' },
  61: { label: 'Light rain', icon: '🌦️' },
  63: { label: 'Rain', icon: '🌧️' },
  65: { label: 'Heavy rain', icon: '🌧️' },
  71: { label: 'Light snow', icon: '🌨️' },
  73: { label: 'Snow', icon: '❄️' },
  75: { label: 'Heavy snow', icon: '❄️' },
  80: { label: 'Rain showers', icon: '🌦️' },
  81: { label: 'Moderate showers', icon: '🌧️' },
  82: { label: 'Violent showers', icon: '⛈️' },
  95: { label: 'Thunderstorm', icon: '⛈️' },
  96: { label: 'Thunderstorm & hail', icon: '⛈️' },
  99: { label: 'Severe thunderstorm', icon: '⛈️' },
};

function mapWmo(code) {
  return WMO_CODES[code] || { label: 'Variable', icon: '🌡️' };
}

router.get('/world/geocode', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  if (q.length < 2) return res.json({ results: [] });
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
    const r = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!r.ok) return res.status(502).json({ error: 'Geocoding service unavailable' });
    const data = await r.json();
    const results = (data.results || []).map((it) => ({
      name: it.name,
      admin1: it.admin1 || '',
      country: it.country || '',
      countryCode: it.country_code || '',
      lat: Number(it.latitude),
      lon: Number(it.longitude),
      timezone: it.timezone || '',
      label: [it.name, it.admin1, it.country].filter(Boolean).join(', '),
    }));
    return res.json({ results });
  } catch {
    return res.status(502).json({ error: 'Could not reach Open-Meteo geocoding service.' });
  }
});

router.get('/world/weather', async (req, res) => {
  try {
    let lat = req.query.lat !== undefined ? Number(req.query.lat) : NaN;
    let lon = req.query.lon !== undefined ? Number(req.query.lon) : NaN;
    let city = String(req.query.city || '').trim().slice(0, 100);
    let country = '';

    if (
      !Number.isNaN(lat) &&
      !Number.isNaN(lon) &&
      (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180)
    ) {
      return res.status(400).json({ error: 'Invalid latitude or longitude range.' });
    }

    if (Number.isNaN(lat) || Number.isNaN(lon)) {
      if (!city) {
        return res.status(400).json({ error: 'Provide either lat/lon or city name.' });
      }
      const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`;
      const gr = await fetch(geoUrl, { signal: AbortSignal.timeout(7000) });
      if (!gr.ok) return res.status(502).json({ error: 'City lookup failed.' });
      const gData = await gr.json();
      const first = gData.results?.[0];
      if (!first) return res.status(404).json({ error: `City "${city}" not found.` });
      lat = Number(first.latitude);
      lon = Number(first.longitude);
      city = first.name;
      country = first.country || '';
    } else if (!city) {
      city = `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
    }

    const cacheKey = `wx:${lat.toFixed(2)}:${lon.toFixed(2)}`;
    const cached = getCached(cacheKey);
    if (cached) {
      return res.json({ weather: { ...cached, city: city || cached.city, country: country || cached.country } });
    }

    const wxUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&timezone=auto`;
    const wr = await fetch(wxUrl, { signal: AbortSignal.timeout(7000) });
    if (!wr.ok) return res.status(502).json({ error: 'Weather service unavailable.' });
    const wData = await wr.json();
    const cur = wData.current || {};
    const code = Number(cur.weather_code ?? 0);
    const meta = mapWmo(code);

    const payload = {
      tempC: Math.round(Number(cur.temperature_2m ?? 0) * 10) / 10,
      humidity: Math.round(Number(cur.relative_humidity_2m ?? 0)),
      windKmh: Math.round(Number(cur.wind_speed_10m ?? 0) * 10) / 10,
      code,
      label: meta.label,
      icon: meta.icon,
      city,
      country,
      lat,
      lon,
      timezone: wData.timezone || '',
      observedAt: cur.time || new Date().toISOString(),
      source: 'Open-Meteo',
    };
    setCached(cacheKey, payload, 10 * 60 * 1000);
    return res.json({ weather: payload });
  } catch {
    return res.status(502).json({ error: 'Could not reach live weather API.' });
  }
});

router.get('/world/on-this-day', async (req, res) => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const m = Number(req.query.month) >= 1 && Number(req.query.month) <= 12 ? Number(req.query.month) : now.getMonth() + 1;
  const d = Number(req.query.day) >= 1 && Number(req.query.day) <= 31 ? Number(req.query.day) : now.getDate();
  const mm = pad(m);
  const dd = pad(d);
  const cacheKey = `wiki:${mm}-${dd}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json(cached);

  try {
    const url = `https://en.wikipedia.org/api/rest_v1/feed/onthisday/selected/${mm}/${dd}`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'VelvetJournal/2.1 (self-hosted personal diary app)' },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return res.status(502).json({ error: 'History feed unavailable.' });
    const data = await r.json();
    const events = (data.selected || [])
      .slice(0, 12)
      .map((ev) => ({
        year: Number(ev.year),
        text: String(ev.text || ''),
        title: ev.pages?.[0]?.normalizedtitle || ev.pages?.[0]?.title || '',
        url: ev.pages?.[0]?.content_urls?.desktop?.page || '',
      }))
      .filter((e) => e.text);

    const out = { month: m, day: d, events, source: 'Wikipedia' };
    setCached(cacheKey, out, 6 * 60 * 60 * 1000);
    return res.json(out);
  } catch {
    return res.status(502).json({ error: 'Could not reach Wikipedia On This Day API.' });
  }
});

router.get('/world/storage', (req, res) => {
  // Scope strictly to this user via indexed SQL SUM (never scans other users' files on disk!)
  const uploadsBytes = getUserStorageBytes(req.user.id);
  let avatarBytes = 0;
  if (req.user.avatar_url && req.user.avatar_url.startsWith('/uploads/')) {
    const safeAvatar = path.basename(req.user.avatar_url.replace('/uploads/', ''));
    const full = path.join(UPLOADS_DIR, safeAvatar);
    if (isPathInsideDir(UPLOADS_DIR, full) && fs.existsSync(full)) {
      try {
        avatarBytes = fs.statSync(full).size;
      } catch {
        avatarBytes = 0;
      }
    }
  }

  const totalEntries = db.prepare(`SELECT COUNT(*) AS c FROM entries WHERE user_id = ? AND deleted_at IS NULL`).get(req.user.id).c;
  const trashedEntries = db.prepare(`SELECT COUNT(*) AS c FROM entries WHERE user_id = ? AND deleted_at IS NOT NULL`).get(req.user.id).c;
  const totalTags = db.prepare(`SELECT COUNT(*) AS c FROM tags WHERE user_id = ?`).get(req.user.id).c;
  const totalImages = db.prepare(`SELECT COUNT(*) AS c FROM attachments WHERE user_id = ? AND mime_type LIKE 'image/%'`).get(req.user.id).c;
  const totalAudio = db.prepare(`SELECT COUNT(*) AS c FROM attachments WHERE user_id = ? AND mime_type LIKE 'audio/%'`).get(req.user.id).c;
  const textBytes = Number(
    db
      .prepare(`SELECT COALESCE(SUM(length(title) + length(body) + length(body_html)), 0) AS b FROM entries WHERE user_id = ?`)
      .get(req.user.id)?.b || 0
  );
  const lastRow = db.prepare(`SELECT updated_at FROM entries WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1`).get(req.user.id);

  return res.json({
    dbBytes: textBytes,
    uploadsBytes: uploadsBytes + avatarBytes,
    totalEntries: Number(totalEntries),
    trashedEntries: Number(trashedEntries),
    totalTags: Number(totalTags),
    totalImages: Number(totalImages),
    totalAudio: Number(totalAudio),
    lastEntryUpdatedAt: lastRow?.updated_at || null,
  });
});

router.post('/world/clear-all', (req, res) => {
  const allEntries = db.prepare(`SELECT id, entry_date FROM entries WHERE user_id = ?`).all(req.user.id);
  const lockedSet = getLockedEntrySet(req.user.id);
  const unlockedSet = getUnlockedEntrySet(req.session.id);
  const hasLocked = allEntries.some((row) => lockedSet.has(row.id) && !unlockedSet.has(row.id));
  if (hasLocked) {
    return res.status(423).json({
      error: 'Unlock all locked entries before clearing your diary.',
      entryLocked: true,
    });
  }
  const hasPastLocked = allEntries.some((row) =>
    isPastEditLockedForSession(req.user, req.session, String(row.entry_date || '').slice(0, 10), req)
  );
  if (hasPastLocked) {
    return res.status(423).json({
      error: 'Unlock past-date editing before clearing your diary.',
      pastEditLocked: true,
    });
  }
  const attachments = db.prepare(`SELECT filename FROM attachments WHERE user_id = ?`).all(req.user.id);
  for (const a of attachments) removeUploadedFile(a.filename);
  db.prepare(`DELETE FROM entries WHERE user_id = ?`).run(req.user.id);
  db.prepare(`DELETE FROM tags WHERE user_id = ?`).run(req.user.id);
  logAudit(req.user.id, 'DATA_CLEARED', 'Cleared all entries and tags', req);
  return res.json({ ok: true });
});

module.exports = router;
