const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const sanitizeHtmlLib = require('sanitize-html');

const config = require('./config');

const DATA_DIR = config.dataDir;
const UPLOADS_DIR = config.uploadsDir;

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'diary.db');
const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    password_hash TEXT,
    name TEXT NOT NULL DEFAULT '',
    gender TEXT NOT NULL DEFAULT '',
    age TEXT NOT NULL DEFAULT '',
    avatar_color TEXT NOT NULL DEFAULT '#9e43f0',
    avatar_url TEXT,
    google_linked INTEGER NOT NULL DEFAULT 0,
    google_email TEXT,
    pin_hash TEXT,
    pin_enabled INTEGER NOT NULL DEFAULT 0,
    webauthn_enabled INTEGER NOT NULL DEFAULT 0,
    is_guest INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    device_label TEXT NOT NULL,
    user_agent TEXT,
    is_locked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    last_active_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    theme_mode TEXT NOT NULL DEFAULT 'system',
    light_theme TEXT NOT NULL DEFAULT 'light',
    dark_theme TEXT NOT NULL DEFAULT 'dark',
    theme_color TEXT NOT NULL DEFAULT 'violet',
    daily_reminder INTEGER NOT NULL DEFAULT 1,
    reminder_time TEXT NOT NULL DEFAULT '21:00',
    language TEXT NOT NULL DEFAULT 'en',
    rtl_text INTEGER NOT NULL DEFAULT 0,
    font_family TEXT NOT NULL DEFAULT 'Plus Jakarta Sans',
    font_size INTEGER NOT NULL DEFAULT 16,
    line_spacing REAL NOT NULL DEFAULT 1.55,
    entry_order TEXT NOT NULL DEFAULT 'newest',
    show_images_in_feed INTEGER NOT NULL DEFAULT 1,
    show_time_on_card INTEGER NOT NULL DEFAULT 1,
    show_day_of_week INTEGER DEFAULT 0,
    show_tags_on_card INTEGER NOT NULL DEFAULT 1,
    show_on_this_day INTEGER NOT NULL DEFAULT 1,
    more_on_this_day INTEGER NOT NULL DEFAULT 0,
    always_show_title INTEGER NOT NULL DEFAULT 1,
    check_spelling INTEGER NOT NULL DEFAULT 1,
    track_mood INTEGER NOT NULL DEFAULT 1,
    mood_style INTEGER NOT NULL DEFAULT 1,
    show_tags INTEGER NOT NULL DEFAULT 1,
    calendar_view TEXT NOT NULL DEFAULT 'month',
    open_calendar_on_startup INTEGER NOT NULL DEFAULT 0,
    first_day_of_week TEXT NOT NULL DEFAULT 'auto'
  );

  CREATE TABLE IF NOT EXISTS tags (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(user_id, name)
  );

  CREATE TABLE IF NOT EXISTS entries (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    body_html TEXT NOT NULL DEFAULT '',
    mood INTEGER,
    entry_date TEXT NOT NULL,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    is_favorite INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS entry_tags (
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (entry_id, tag_id)
  );

  CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ideas (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    category TEXT NOT NULL DEFAULT 'idea',
    message TEXT NOT NULL,
    rating INTEGER,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS oauth_states (
    state TEXT PRIMARY KEY,
    code_verifier TEXT NOT NULL,
    intent TEXT NOT NULL,
    user_id TEXT,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS pin_attempts (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    fails INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS day_lock_attempts (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    fails INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS past_edit_lock_attempts (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    fails INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS locked_dates (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date_key TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, date_key)
  );

  CREATE TABLE IF NOT EXISTS session_unlocked_dates (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    date_key TEXT NOT NULL,
    unlocked_at TEXT NOT NULL,
    PRIMARY KEY (session_id, date_key)
  );

  CREATE TABLE IF NOT EXISTS locked_entries (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, entry_id)
  );

  CREATE TABLE IF NOT EXISTS session_unlocked_entries (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    unlocked_at TEXT NOT NULL,
    PRIMARY KEY (session_id, entry_id)
  );

  CREATE TABLE IF NOT EXISTS lock_reset_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,
    purpose TEXT NOT NULL DEFAULT 'day_lock',
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS webauthn_credentials (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    credential_id TEXT NOT NULL UNIQUE,
    public_key_pem TEXT NOT NULL,
    cose_alg INTEGER NOT NULL,
    sign_count INTEGER NOT NULL DEFAULT 0,
    rp_id TEXT NOT NULL,
    transports TEXT NOT NULL DEFAULT '[]',
    device_label TEXT NOT NULL DEFAULT 'Device biometric',
    created_at TEXT NOT NULL,
    last_used_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_webauthn_creds_user ON webauthn_credentials(user_id);

  CREATE TABLE IF NOT EXISTS webauthn_challenges (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL,
    challenge TEXT NOT NULL,
    rp_id TEXT NOT NULL,
    expected_origin TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_webauthn_challenges_session ON webauthn_challenges(session_id, purpose);

  CREATE TABLE IF NOT EXISTS login_attempts (
    email_hash TEXT PRIMARY KEY,
    fails INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );

  CREATE INDEX IF NOT EXISTS idx_entries_user_date ON entries(user_id, entry_date DESC);
  CREATE INDEX IF NOT EXISTS idx_entries_user_updated ON entries(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_entries_user_deleted ON entries(user_id, deleted_at);
  CREATE INDEX IF NOT EXISTS idx_attachments_entry ON attachments(entry_id);
  CREATE INDEX IF NOT EXISTS idx_attachments_user ON attachments(user_id);
  CREATE INDEX IF NOT EXISTS idx_entry_tags_tag ON entry_tags(tag_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_audit_user_time ON audit_logs(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_locked_entries_user ON locked_entries(user_id);
  CREATE INDEX IF NOT EXISTS idx_session_unlocked_entries_session ON session_unlocked_entries(session_id);
`);

// One-time safe migration: convert any legacy per-day locks into individual per-entry locks
const legacyLockedDates = db.prepare(`SELECT user_id, date_key, created_at FROM locked_dates`).all();
if (legacyLockedDates.length > 0) {
  const insLocked = db.prepare(
    `INSERT OR IGNORE INTO locked_entries (user_id, entry_id, created_at) VALUES (?, ?, ?)`
  );
  const findEntries = db.prepare(
    `SELECT id FROM entries WHERE user_id = ? AND substr(entry_date, 1, 10) = ?`
  );
  db.exec('BEGIN IMMEDIATE;');
  try {
    for (const row of legacyLockedDates) {
      for (const en of findEntries.all(row.user_id, row.date_key)) {
        insLocked.run(row.user_id, en.id, row.created_at);
      }
    }
    db.exec(`DELETE FROM locked_dates;`);
    db.exec(`DELETE FROM session_unlocked_dates;`);
    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback error
    }
    console.error('Failed migrating locked_dates to locked_entries:', err.message);
  }
}

// Safe migrations for Google OAuth subject & avatar
const userCols = db.prepare(`PRAGMA table_info(users)`).all().map((c) => c.name);
if (!userCols.includes('google_sub')) {
  db.exec(`ALTER TABLE users ADD COLUMN google_sub TEXT;`);
}
if (!userCols.includes('google_picture')) {
  db.exec(`ALTER TABLE users ADD COLUMN google_picture TEXT;`);
}
if (!userCols.includes('day_lock_hash')) {
  db.exec(`ALTER TABLE users ADD COLUMN day_lock_hash TEXT;`);
}
if (!userCols.includes('day_lock_enabled')) {
  db.exec(`ALTER TABLE users ADD COLUMN day_lock_enabled INTEGER NOT NULL DEFAULT 0;`);
}
if (!userCols.includes('past_edit_lock_hash')) {
  db.exec(`ALTER TABLE users ADD COLUMN past_edit_lock_hash TEXT;`);
}
if (!userCols.includes('past_edit_lock_enabled')) {
  db.exec(`ALTER TABLE users ADD COLUMN past_edit_lock_enabled INTEGER NOT NULL DEFAULT 0;`);
}
if (!userCols.includes('firebase_uid')) {
  db.exec(`ALTER TABLE users ADD COLUMN firebase_uid TEXT;`);
}
if (!userCols.includes('role')) {
  db.exec(`ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';`);
}
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;`);
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid) WHERE firebase_uid IS NOT NULL;`);

// Safe migration for session expiry
const sessCols = db.prepare(`PRAGMA table_info(sessions)`).all().map((c) => c.name);
if (!sessCols.includes('expires_at')) {
  db.exec(`ALTER TABLE sessions ADD COLUMN expires_at TEXT;`);
  const defaultExp = new Date(Date.now() + config.sessionTtlDays * 86400000).toISOString();
  db.prepare(`UPDATE sessions SET expires_at = ? WHERE expires_at IS NULL`).run(defaultExp);
}
if (!sessCols.includes('past_edit_unlocked')) {
  db.exec(`ALTER TABLE sessions ADD COLUMN past_edit_unlocked INTEGER NOT NULL DEFAULT 0;`);
}

function logAudit(userId, action, detail = '', req = null) {
  try {
    db.prepare(`
      INSERT INTO audit_logs (id, user_id, action, detail, ip, user_agent, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      userId || null,
      String(action).slice(0, 64),
      String(detail || '').slice(0, 240),
      req ? String(req.ip || req.socket?.remoteAddress || '').slice(0, 64) : '',
      req ? String(req.headers?.['user-agent'] || '').slice(0, 180) : '',
      new Date().toISOString()
    );
  } catch {
    // Never break request flow on audit logging issue
  }
}

// Safe migration for existing databases created before rich-text HTML & real weather support
const entryCols = db.prepare(`PRAGMA table_info(entries)`).all().map((c) => c.name);
if (!entryCols.includes('body_html')) {
  db.exec(`ALTER TABLE entries ADD COLUMN body_html TEXT NOT NULL DEFAULT '';`);
}
if (!entryCols.includes('weather_temp')) {
  db.exec(`ALTER TABLE entries ADD COLUMN weather_temp REAL;`);
}
if (!entryCols.includes('weather_label')) {
  db.exec(`ALTER TABLE entries ADD COLUMN weather_label TEXT;`);
}
if (!entryCols.includes('weather_icon')) {
  db.exec(`ALTER TABLE entries ADD COLUMN weather_icon TEXT;`);
}
if (!entryCols.includes('weather_city')) {
  db.exec(`ALTER TABLE entries ADD COLUMN weather_city TEXT;`);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function plainToHtml(text) {
  return String(text || '')
    .split('\n')
    .map((line) => (line ? `<div>${escapeHtml(line)}</div>` : '<div><br></div>'))
    .join('');
}

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function decodeEntitiesForCheck(str) {
  return String(str || '')
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#([0-9]+);?/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '')
    .replace(/&newline;/gi, '')
    .replace(/&amp;/gi, '&');
}

function isSafeHref(rawHref) {
  const decoded = decodeEntitiesForCheck(rawHref).replace(/[\u0000-\u0020\u007f]+/g, '');
  if (!decoded || decoded === '#') return '#';
  if (/^https?:\/\//i.test(decoded) || /^mailto:/i.test(decoded)) {
    return decoded;
  }
  return '#';
}

function isSafeColor(val) {
  const s = String(val || '').trim();
  return /^(#[0-9a-fA-F]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|1|0?\.\d+)\s*\)|inherit|[a-zA-Z]{3,20})$/.test(s);
}

function sanitizeInlineStyle(rawStyle) {
  const allowedProps = new Set([
    'text-align',
    'color',
    'background-color',
    'font-weight',
    'font-style',
    'text-decoration',
  ]);
  const out = [];
  for (const part of String(rawStyle || '').split(';')) {
    const colon = part.indexOf(':');
    if (colon <= 0) continue;
    const prop = part.slice(0, colon).trim().toLowerCase();
    const val = part.slice(colon + 1).trim();
    if (!allowedProps.has(prop) || !val) continue;
    if (/[\\<>]|url\s*\(|expression|behavior|javascript/i.test(val)) continue;
    if (prop === 'text-align' && !/^(left|right|center|justify|start|end)$/i.test(val)) continue;
    if ((prop === 'color' || prop === 'background-color') && !isSafeColor(val)) continue;
    if (prop === 'font-weight' && !/^(normal|bold|bolder|lighter|[1-9]00)$/i.test(val)) continue;
    if (prop === 'font-style' && !/^(normal|italic|oblique)$/i.test(val)) continue;
    if (prop === 'text-decoration' && !/^(none|underline|line-through)(?:\s+(underline|line-through))*$/i.test(val)) continue;
    out.push(`${prop}: ${val}`);
  }
  return out.join('; ');
}

const ALLOWED_HTML_TAGS = new Set([
  'div', 'p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike',
  'font', 'span', 'h1', 'h2', 'h3', 'blockquote', 'ul', 'ol', 'li',
  'hr', 'a', 'input',
]);
const STYLE_ALLOWED_TAGS = new Set([
  'div', 'p', 'span', 'h1', 'h2', 'h3', 'blockquote', 'li',
  'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'font',
]);

function sanitizeHtml(html) {
  if (!html) return '';
  return sanitizeHtmlLib(String(html), {
    allowedTags: [...ALLOWED_HTML_TAGS],
    allowedAttributes: {
      a: ['href', 'target', 'rel'],
      div: ['class', 'style'],
      input: ['type', 'checked'],
      font: ['color', 'style'],
      p: ['style'],
      span: ['style'],
      h1: ['style'],
      h2: ['style'],
      h3: ['style'],
      blockquote: ['style'],
      li: ['style'],
      b: ['style'],
      strong: ['style'],
      i: ['style'],
      em: ['style'],
      u: ['style'],
      s: ['style'],
      strike: ['style'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    nonTextTags: [
      'script', 'style', 'iframe', 'object', 'embed', 'svg', 'math',
      'template', 'noscript', 'textarea', 'title', 'head', 'form', 'option',
    ],
    transformTags: {
      a: (_tagName, attribs) => ({
        tagName: 'a',
        attribs: {
          href: isSafeHref(attribs.href || '#'),
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      }),
      input: (_tagName, attribs) => {
        if (String(attribs.type || '').toLowerCase() !== 'checkbox') {
          return { tagName: 'span', attribs: {} };
        }
        const out = { type: 'checkbox' };
        if (attribs.checked !== undefined) out.checked = '';
        return { tagName: 'input', attribs: out };
      },
      div: (_tagName, attribs) => {
        const out = {};
        if (String(attribs.class || '').trim() === 'vj-check-line') {
          out.class = 'vj-check-line';
        }
        if (attribs.style) {
          const safeStyle = sanitizeInlineStyle(attribs.style);
          if (safeStyle) out.style = safeStyle;
        }
        return { tagName: 'div', attribs: out };
      },
      font: (_tagName, attribs) => {
        const out = {};
        if (attribs.color && isSafeColor(attribs.color)) {
          out.color = String(attribs.color).trim();
        }
        if (attribs.style) {
          const safeStyle = sanitizeInlineStyle(attribs.style);
          if (safeStyle) out.style = safeStyle;
        }
        return { tagName: 'font', attribs: out };
      },
    },
    exclusiveFilter: (frame) => {
      if (frame.tag === 'input' && String(frame.attribs.type || '').toLowerCase() !== 'checkbox') {
        return true;
      }
      return false;
    },
    allowedStyles: {
      '*': {
        'text-align': [/^(left|right|center|justify|start|end)$/i],
        color: [/^(#[0-9a-fA-F]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|1|0?\.\d+)\s*\)|inherit|[a-zA-Z]{3,20})$/],
        'background-color': [/^(#[0-9a-fA-F]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|1|0?\.\d+)\s*\)|inherit|[a-zA-Z]{3,20})$/],
        'font-weight': [/^(normal|bold|bolder|lighter|[1-9]00)$/i],
        'font-style': [/^(normal|italic|oblique)$/i],
        'text-decoration': [/^(none|underline|line-through)(?:\s+(underline|line-through))*$/i],
      },
    },
  });
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|li|h1|h2|h3|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function formatLocalIsoOffset(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function createDefaultSettings(userId) {
  db.prepare(`INSERT OR IGNORE INTO settings (user_id) VALUES (?)`).run(userId);
}

function seedStarterEntries(userId) {
  const now = new Date();
  const tagDefs = [
    { id: crypto.randomUUID(), name: 'Reflection', color: '#6e3d9e' },
    { id: crypto.randomUUID(), name: 'Daily', color: '#26539e' },
    { id: crypto.randomUUID(), name: 'Gratitude', color: '#0d7a36' },
  ];

  const insertTag = db.prepare(`
    INSERT OR IGNORE INTO tags (id, user_id, name, color, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const insertEntry = db.prepare(`
    INSERT INTO entries (id, user_id, title, body, body_html, mood, entry_date, is_pinned, is_favorite, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const linkTag = db.prepare(`
    INSERT OR IGNORE INTO entry_tags (entry_id, tag_id) VALUES (?, ?)
  `);

  const nowIso = now.toISOString();
  for (const t of tagDefs) {
    insertTag.run(t.id, userId, t.name, t.color, nowIso);
  }

  const samples = [
    {
      daysAgo: 0,
      hour: 20,
      minute: 15,
      title: 'Welcome to Velvet Journal',
      html:
        '<div>Hi there! 👋</div>' +
        '<div><br></div>' +
        '<div>This is your free, private space across <b>Android</b>, <b>Windows PC</b>, and the web — write about your day, record voice notes, and track how you feel with zero subscriptions.</div>' +
        '<div><br></div>' +
        '<div><b>Formatting tips to try right now:</b></div>' +
        '<ul><li><b>Bold</b> important moments</li><li><i>Emphasize</i> quiet thoughts in italic</li><li><u>Underline</u> key takeaways</li><li><s>Cross out</s> what no longer matters</li></ul>' +
        '<div><br></div>' +
        '<div>Everything saves automatically as you write — no Submit button needed. ✨</div>',
      mood: 5,
      tags: [tagDefs[0].id, tagDefs[2].id],
      isPinned: 1,
      isFavorite: 1,
    },
    {
      daysAgo: 1,
      hour: 21,
      minute: 5,
      title: 'Fresh start to the journal',
      html: '<div>Organized my desk, cleared out old notes, and brewed a late cup of ginger tea. Writing down small wins really helps keep perspective when days blur together.</div>',
      mood: 4,
      tags: [tagDefs[1].id, tagDefs[2].id],
      isPinned: 0,
      isFavorite: 0,
    },
    {
      daysAgo: 3,
      hour: 19,
      minute: 40,
      title: 'Slow afternoon reset',
      html: '<div>Energy dipped mid-afternoon, so I stepped away from screens for half an hour and sketched out goals for the month. Not everything has to happen at once.</div>',
      mood: 3,
      tags: [tagDefs[0].id],
      isPinned: 0,
      isFavorite: 0,
    },
    {
      daysAgo: 5,
      hour: 22,
      minute: 10,
      title: 'Long day, good lessons',
      html: '<div>A couple of tasks dragged longer than planned and left me a bit drained. Still glad I stayed patient and finished what mattered most before shutting down.</div>',
      mood: 2,
      tags: [tagDefs[1].id],
      isPinned: 0,
      isFavorite: 0,
    },
    {
      daysAgo: 8,
      hour: 18,
      minute: 25,
      title: 'Catching up with an old friend',
      html: '<div>Had an unplanned phone call that stretched nearly an hour. Funny how easily good conversations pick right back up after months.</div>',
      mood: 4,
      tags: [tagDefs[2].id],
      isPinned: 0,
      isFavorite: 1,
    },
    {
      daysAgo: 365,
      hour: 21,
      minute: 0,
      title: 'Looking back a year ago',
      html: '<div>On this day last year I promised myself to read more, worry less about perfection, and capture ordinary moments before they fade.</div>',
      mood: 4,
      tags: [tagDefs[0].id],
      isPinned: 0,
      isFavorite: 0,
    },
  ];

  for (const s of samples) {
    const dt = new Date(now);
    dt.setDate(dt.getDate() - s.daysAgo);
    dt.setHours(s.hour, s.minute, 0, 0);
    const id = crypto.randomUUID();
    const localIso = formatLocalIsoOffset(dt);
    const plain = stripHtml(s.html);
    insertEntry.run(id, userId, s.title, plain, s.html, s.mood, localIso, s.isPinned, s.isFavorite, localIso, localIso);
    for (const tid of s.tags) {
      linkTag.run(id, tid);
    }
  }
}

function getOrCreateDefaultUser() {
  let user = db.prepare(`SELECT * FROM users ORDER BY created_at ASC LIMIT 1`).get();
  if (!user) {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO users (id, name, gender, age, avatar_color, google_linked, is_guest, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, '', '', '', '#9e43f0', 0, 1, now, now);
    createDefaultSettings(id);
    seedStarterEntries(id);
    user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id);
  }
  return user;
}

function createFreshUser({ email = null, passwordHash = null, name = '', isGuest = 1, seed = false }) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, gender, age, avatar_color, google_linked, is_guest, created_at, updated_at)
    VALUES (?, ?, ?, ?, '', '', '#9e43f0', 0, ?, ?, ?)
  `).run(id, email, passwordHash, name, isGuest ? 1 : 0, now, now);
  createDefaultSettings(id);
  if (seed) seedStarterEntries(id);
  return db.prepare(`SELECT * FROM users WHERE id = ?`).get(id);
}

function safeUser(user, session = null) {
  if (!user) return null;
  const lockedEntryIds = db
    .prepare(`SELECT entry_id FROM locked_entries WHERE user_id = ? ORDER BY created_at ASC`)
    .all(user.id)
    .map((r) => r.entry_id);
  const unlockedEntryIds = session
    ? db
        .prepare(`SELECT entry_id FROM session_unlocked_entries WHERE session_id = ? ORDER BY unlocked_at ASC`)
        .all(session.id)
        .map((r) => r.entry_id)
    : [];
  const webauthnCredentialCount = db
    .prepare(`SELECT COUNT(*) AS cnt FROM webauthn_credentials WHERE user_id = ?`)
    .get(user.id).cnt;
  const entryLockActive = Boolean(user.day_lock_enabled && user.day_lock_hash);
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    gender: user.gender,
    age: user.age,
    avatarColor: user.avatar_color,
    avatarUrl: user.avatar_url,
    googleLinked: Boolean(user.google_linked && (user.google_sub || user.firebase_uid)),
    googleEmail: user.google_email,
    googlePicture: user.google_picture || null,
    role: user.role === 'admin' ? 'admin' : 'user',
    pinEnabled: Boolean(user.pin_enabled),
    entryLockEnabled: entryLockActive,
    dayLockEnabled: entryLockActive,
    pastEditLockEnabled: Boolean(user.past_edit_lock_enabled && user.past_edit_lock_hash),
    pastEditUnlocked: session ? Boolean(session.past_edit_unlocked) : false,
    lockedEntryIds,
    unlockedEntryIds,
    lockedDates: [],
    unlockedDates: [],
    webauthnEnabled: Boolean(user.webauthn_enabled && webauthnCredentialCount > 0),
    webauthnCredentialCount,
    hasPassword: Boolean(user.password_hash),
    isGuest: Boolean(user.is_guest),
    isLocked: session ? Boolean(session.is_locked) : false,
    createdAt: user.created_at,
    updatedAt: user.updated_at,
  };
}

function formatSettings(row) {
  if (!row) return null;
  return {
    themeMode: row.theme_mode,
    lightTheme: row.light_theme,
    darkTheme: row.dark_theme,
    themeColor: row.theme_color,
    dailyReminder: Boolean(row.daily_reminder),
    reminderTime: row.reminder_time,
    language: row.language,
    rtlText: Boolean(row.rtl_text),
    fontFamily: row.font_family,
    fontSize: Number(row.font_size),
    lineSpacing: Number(row.line_spacing),
    entryOrder: row.entry_order,
    showImagesInFeed: Boolean(row.show_images_in_feed),
    showTimeOnCard: Boolean(row.show_time_on_card),
    showDayOfWeek: Boolean(row.show_day_of_week),
    showTagsOnCard: Boolean(row.show_tags_on_card),
    showOnThisDay: Boolean(row.show_on_this_day),
    moreOnThisDay: Boolean(row.more_on_this_day),
    alwaysShowTitle: Boolean(row.always_show_title),
    checkSpelling: Boolean(row.check_spelling),
    trackMood: Boolean(row.track_mood),
    moodStyle: Number(row.mood_style),
    showTags: Boolean(row.show_tags),
    calendarView: row.calendar_view,
    openCalendarOnStartup: Boolean(row.open_calendar_on_startup),
    firstDayOfWeek: row.first_day_of_week,
  };
}

function getSettings(userId) {
  createDefaultSettings(userId);
  const row = db.prepare(`SELECT * FROM settings WHERE user_id = ?`).get(userId);
  return formatSettings(row);
}

function hydrateEntries(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const tagMap = new Map();
  const attMap = new Map();
  const ids = rows.map((r) => r.id);

  // Chunk queries cleanly to stay well below SQLite's variable limit (32,766)
  const CHUNK = 500;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const slice = ids.slice(i, i + CHUNK);
    const ph = slice.map(() => '?').join(',');
    const tagRows = db
      .prepare(`
        SELECT et.entry_id, t.id, t.name, t.color, t.created_at
        FROM tags t
        INNER JOIN entry_tags et ON et.tag_id = t.id
        WHERE et.entry_id IN (${ph})
        ORDER BY t.name ASC
      `)
      .all(...slice);
    for (const t of tagRows) {
      let arr = tagMap.get(t.entry_id);
      if (!arr) {
        arr = [];
        tagMap.set(t.entry_id, arr);
      }
      arr.push({ id: t.id, name: t.name, color: t.color, createdAt: t.created_at });
    }

    const attRows = db
      .prepare(`
        SELECT id, entry_id, filename, original_name, mime_type, size, created_at
        FROM attachments
        WHERE entry_id IN (${ph})
        ORDER BY created_at ASC
      `)
      .all(...slice);
    for (const a of attRows) {
      let arr = attMap.get(a.entry_id);
      if (!arr) {
        arr = [];
        attMap.set(a.entry_id, arr);
      }
      arr.push({
        id: a.id,
        entryId: a.entry_id,
        url: `/uploads/${a.filename}`,
        filename: a.filename,
        originalName: a.original_name,
        mimeType: a.mime_type,
        kind: String(a.mime_type || '').startsWith('audio/') ? 'audio' : 'image',
        size: a.size,
        createdAt: a.created_at,
      });
    }
  }

  return rows.map((row) => {
    const bodyHtml = row.body_html && row.body_html.trim() ? row.body_html : plainToHtml(row.body);
    const weather =
      row.weather_temp !== null && row.weather_temp !== undefined
        ? {
            tempC: Number(row.weather_temp),
            label: row.weather_label || '',
            icon: row.weather_icon || '🌡️',
            city: row.weather_city || '',
          }
        : null;

    return {
      id: row.id,
      title: row.title,
      body: row.body,
      bodyHtml,
      mood: row.mood === null ? null : Number(row.mood),
      weather,
      entryDate: row.entry_date,
      isPinned: Boolean(row.is_pinned),
      isFavorite: Boolean(row.is_favorite),
      deletedAt: row.deleted_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      tags: tagMap.get(row.id) || [],
      attachments: attMap.get(row.id) || [],
    };
  });
}

function hydrateEntry(row) {
  if (!row) return null;
  return hydrateEntries([row])[0] || null;
}

function getUserStorageBytes(userId) {
  const row = db
    .prepare(`SELECT COALESCE(SUM(size), 0) AS total FROM attachments WHERE user_id = ?`)
    .get(userId);
  return Number(row?.total || 0);
}

function withTransaction(fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

function isPathInsideDir(baseDir, targetPath) {
  const rel = path.relative(path.resolve(baseDir), path.resolve(targetPath));
  return Boolean(rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}

function removeUploadedFile(filename) {
  if (!filename) return;
  const safeName = path.basename(filename);
  const fullPath = path.join(UPLOADS_DIR, safeName);
  if (isPathInsideDir(UPLOADS_DIR, fullPath) && fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // Ignore missing cleanup
    }
  }
}

module.exports = {
  db,
  DATA_DIR,
  UPLOADS_DIR,
  formatLocalIsoOffset,
  plainToHtml,
  sanitizeHtml,
  stripHtml,
  createDefaultSettings,
  getOrCreateDefaultUser,
  createFreshUser,
  safeUser,
  getSettings,
  formatSettings,
  hydrateEntry,
  hydrateEntries,
  getUserStorageBytes,
  withTransaction,
  isPathInsideDir,
  removeUploadedFile,
  logAudit,
};
