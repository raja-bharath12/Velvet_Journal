const { db } = require('./db');

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDateKey(val) {
  return typeof val === 'string' && DATE_KEY_RE.test(val);
}

function getLockedDateSet(userId) {
  if (!userId) return new Set();
  const rows = db.prepare(`SELECT date_key FROM locked_dates WHERE user_id = ?`).all(userId);
  return new Set(rows.map((r) => r.date_key));
}

function getUnlockedDateSet(sessionId) {
  if (!sessionId) return new Set();
  const rows = db.prepare(`SELECT date_key FROM session_unlocked_dates WHERE session_id = ?`).all(sessionId);
  return new Set(rows.map((r) => r.date_key));
}

function isDateLockedForSession(userId, sessionId, dateKey) {
  if (!isValidDateKey(dateKey)) return false;
  const locked = db
    .prepare(`SELECT 1 FROM locked_dates WHERE user_id = ? AND date_key = ?`)
    .get(userId, dateKey);
  if (!locked) return false;
  const unlocked = db
    .prepare(`SELECT 1 FROM session_unlocked_dates WHERE session_id = ? AND date_key = ?`)
    .get(sessionId, dateKey);
  return !unlocked;
}

function entryDateKey(entryDate) {
  return String(entryDate || '').slice(0, 10);
}

function redactEntryIfLocked(entry, lockedSet, unlockedSet) {
  const k = entryDateKey(entry.entryDate);
  if (!lockedSet.has(k) || unlockedSet.has(k)) {
    return { ...entry, isDayLocked: false };
  }
  return {
    id: entry.id,
    title: 'Locked day',
    body: 'Unlock this date with your day-lock password to read.',
    bodyHtml: '',
    mood: null,
    weather: null,
    entryDate: entry.entryDate,
    isPinned: entry.isPinned,
    isFavorite: entry.isFavorite,
    deletedAt: entry.deletedAt,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    tags: [],
    attachments: [],
    isDayLocked: true,
  };
}

function validateLockPassword(pw) {
  const s = String(pw || '');
  if (s.length < 4) return 'Lock password must be at least 4 characters long.';
  if (s.length > 64) return 'Lock password must be 64 characters or fewer.';
  return null;
}

function maskEmail(email) {
  const s = String(email || '').trim();
  const at = s.indexOf('@');
  if (at <= 1) return '***';
  const local = s.slice(0, at);
  const domain = s.slice(at + 1);
  return `${local.slice(0, 2)}***@${domain}`;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatUtcDateKey(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

// Clamps client-reported local date to [UTC-1d, UTC+1d] so future dates can NEVER be spoofed!
function getEffectiveToday(reqOrDate) {
  const nowMs = Date.now();
  const utcToday = formatUtcDateKey(nowMs);
  const minAllowed = formatUtcDateKey(nowMs - 86400000);
  const maxAllowed = formatUtcDateKey(nowMs + 86400000);
  const raw =
    typeof reqOrDate === 'string'
      ? reqOrDate.trim()
      : String(reqOrDate?.headers?.['x-local-today'] || reqOrDate?.query?.today || reqOrDate?.body?.today || '').trim();
  if (isValidDateKey(raw) && raw >= minAllowed && raw <= maxAllowed) {
    return raw;
  }
  return utcToday;
}

function isFutureDate(dateKey, reqOrToday) {
  if (!isValidDateKey(dateKey)) return false;
  return dateKey > getEffectiveToday(reqOrToday);
}

function isPastDate(dateKey, reqOrToday) {
  if (!isValidDateKey(dateKey)) return false;
  return dateKey < getEffectiveToday(reqOrToday);
}

function isPastEditLockedForSession(user, session, dateKey, reqOrToday) {
  if (!user?.past_edit_lock_enabled || !user?.past_edit_lock_hash) return false;
  if (!isPastDate(dateKey, reqOrToday)) return false;
  return !Boolean(session?.past_edit_unlocked);
}

module.exports = {
  isValidDateKey,
  getLockedDateSet,
  getUnlockedDateSet,
  isDateLockedForSession,
  entryDateKey,
  redactEntryIfLocked,
  validateLockPassword,
  maskEmail,
  getEffectiveToday,
  isFutureDate,
  isPastDate,
  isPastEditLockedForSession,
};
