const { db } = require('./db');

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDateKey(val) {
  return typeof val === 'string' && DATE_KEY_RE.test(val);
}

function getLockedEntrySet(userId) {
  if (!userId) return new Set();
  const rows = db.prepare(`SELECT entry_id FROM locked_entries WHERE user_id = ?`).all(userId);
  return new Set(rows.map((r) => r.entry_id));
}

function getUnlockedEntrySet(sessionId) {
  if (!sessionId) return new Set();
  const rows = db.prepare(`SELECT entry_id FROM session_unlocked_entries WHERE session_id = ?`).all(sessionId);
  return new Set(rows.map((r) => r.entry_id));
}

function isEntryLockedForSession(userId, sessionId, entryId) {
  if (!userId || !entryId) return false;
  const locked = db
    .prepare(`SELECT 1 FROM locked_entries WHERE user_id = ? AND entry_id = ?`)
    .get(userId, entryId);
  if (!locked) return false;
  if (!sessionId) return true;
  const unlocked = db
    .prepare(`SELECT 1 FROM session_unlocked_entries WHERE session_id = ? AND entry_id = ?`)
    .get(sessionId, entryId);
  return !unlocked;
}

function entryDateKey(entryDate) {
  return String(entryDate || '').slice(0, 10);
}

function redactEntryIfLocked(entry, lockedEntrySet, unlockedEntrySet) {
  if (!lockedEntrySet.has(entry.id) || unlockedEntrySet.has(entry.id)) {
    return { ...entry, isEntryLocked: false, isDayLocked: false };
  }
  return {
    id: entry.id,
    title: entry.title || '',
    body: 'Unlock this page with your lock password to read.',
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
    isEntryLocked: true,
    isDayLocked: false,
  };
}

function validateLockPassword(pw) {
  const s = String(pw || '');
  if (s.length < 6) return 'Lock password must be at least 6 characters long.';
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
  getLockedEntrySet,
  getUnlockedEntrySet,
  isEntryLockedForSession,
  entryDateKey,
  redactEntryIfLocked,
  validateLockPassword,
  maskEmail,
  getEffectiveToday,
  isFutureDate,
  isPastDate,
  isPastEditLockedForSession,
};
