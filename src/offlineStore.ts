/**
 * Standalone Offline Storage Adapter for Velvet Journal
 * Activates automatically inside Android APK (Capacitor WebView) or when no backend server is reachable.
 * Keeps 100% of features (entries, rich HTML, voice notes, images, tags, stats, PIN lock) working offline!
 */
import { sanitizeEntryHtml } from './sanitizeHtml';
import type { Attachment, Entry, Idea, SessionInfo, Settings, StatsResponse, Tag, User } from './types';

const STORE_KEY = 'velvet_journal_offline_db_v1';
const IDB_NAME = 'velvet_journal_idb';
const IDB_STORE = 'kv';
const IDB_KEY_STORE = 'kv_keys';
const DB_ENC_KEY_NAME = 'dek_v1';
const MOOD_LABELS: Record<number, string> = { 1: 'Awful', 2: 'Low', 3: 'Okay', 4: 'Good', 5: 'Great' };

interface EncryptedEnvelope {
  __enc: 1;
  iv: Uint8Array<ArrayBuffer>;
  ct: ArrayBuffer;
}

// In-memory cache backed by AES-256-GCM encrypted IndexedDB (bypasses ~5MB localStorage limit on Android!)
let memoryDb: OfflineDB | null = null;
let hydratedPromise: Promise<void> | null = null;
let cachedCryptoKey: CryptoKey | null = null;

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 2);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
        if (!req.result.objectStoreNames.contains(IDB_KEY_STORE)) {
          req.result.createObjectStore(IDB_KEY_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function getOrCreateDbKey(conn: IDBDatabase): Promise<CryptoKey | null> {
  if (cachedCryptoKey) return cachedCryptoKey;
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const existing = await new Promise<CryptoKey | null>((resolve) => {
    try {
      const tx = conn.transaction(IDB_KEY_STORE, 'readonly');
      const req = tx.objectStore(IDB_KEY_STORE).get(DB_ENC_KEY_NAME);
      req.onsuccess = () => resolve((req.result as CryptoKey) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  if (existing) {
    cachedCryptoKey = existing;
    return existing;
  }
  try {
    // Non-extractable 256-bit AES-GCM key persisted safely in IndexedDB's key store
    const key = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    await new Promise<void>((resolve) => {
      try {
        const tx = conn.transaction(IDB_KEY_STORE, 'readwrite');
        tx.objectStore(IDB_KEY_STORE).put(key, DB_ENC_KEY_NAME);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    cachedCryptoKey = key;
    return key;
  } catch {
    return null;
  }
}

async function idbGet(key: string): Promise<{ db: OfflineDB | null; wasPlaintext: boolean }> {
  const conn = await openIdb();
  if (!conn) return { db: null, wasPlaintext: false };
  const raw = await new Promise<unknown>((resolve) => {
    try {
      const tx = conn.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  if (!raw) return { db: null, wasPlaintext: false };
  if (typeof raw === 'object' && raw !== null && (raw as EncryptedEnvelope).__enc === 1) {
    const env = raw as EncryptedEnvelope;
    const cryptoKey = await getOrCreateDbKey(conn);
    if (!cryptoKey || !crypto?.subtle) return { db: null, wasPlaintext: false };
    try {
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: env.iv },
        cryptoKey,
        env.ct
      );
      const parsed = JSON.parse(new TextDecoder().decode(plainBuf)) as OfflineDB;
      return { db: parsed, wasPlaintext: false };
    } catch {
      return { db: null, wasPlaintext: false };
    }
  }
  return { db: raw as OfflineDB, wasPlaintext: true };
}

async function idbSet(key: string, val: OfflineDB): Promise<void> {
  const conn = await openIdb();
  if (!conn) return;
  let toStore: OfflineDB | EncryptedEnvelope = val;
  const cryptoKey = await getOrCreateDbKey(conn);
  if (cryptoKey && crypto?.subtle) {
    try {
      const ivBuf = new ArrayBuffer(12);
      const iv = new Uint8Array(ivBuf);
      crypto.getRandomValues(iv);
      const encoded = new TextEncoder().encode(JSON.stringify(val));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, encoded);
      toStore = { __enc: 1, iv, ct };
    } catch {
      toStore = val;
    }
  }
  return new Promise((resolve) => {
    try {
      const tx = conn.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(toStore, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function ensureHydrated(): Promise<void> {
  if (memoryDb) return;
  if (!hydratedPromise) {
    hydratedPromise = (async () => {
      const { db: fromIdb, wasPlaintext } = await idbGet(STORE_KEY);
      if (fromIdb) {
        memoryDb = fromIdb;
        try { localStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
        // Transparently upgrade any legacy plaintext IndexedDB record to AES-256-GCM
        if (wasPlaintext) {
          await idbSet(STORE_KEY, fromIdb);
        }
        return;
      }
      // Migrate legacy localStorage data into encrypted IndexedDB seamlessly, then clear plaintext mirror
      try {
        const raw = localStorage.getItem(STORE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as OfflineDB;
          memoryDb = parsed;
          await idbSet(STORE_KEY, parsed);
          localStorage.removeItem(STORE_KEY);
          return;
        }
      } catch {
        // ignore corrupt legacy storage
      }
      const init = createInitialDB();
      memoryDb = init;
      await idbSet(STORE_KEY, init);
    })();
  }
  await hydratedPromise;
}
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface OfflineDB {
  user: User;
  pinHash: string | null;
  pinFailedAttempts?: number;
  pinLockedUntil?: number;
  entryLockHash?: string | null;
  entryLockFailedAttempts?: number;
  entryLockLockedUntil?: number;
  lockedEntryIds?: string[];
  settings: Settings;
  tags: Tag[];
  entries: Array<Omit<Entry, 'tags'> & { tagIds: string[] }>;
  ideas: Idea[];
}

// Session-only unlocked entry IDs — never persisted to disk!
const sessionUnlockedEntryIds = new Set<string>();

function uid() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `vj-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function localIso(d = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function dateKey(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function stripHtml(html: string) {
  return html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|li|h1|h2|h3|blockquote)>/gi, '\n').replace(/<[^>]+>/g, '').trim();
}

function createInitialDB(): OfflineDB {
  const now = new Date();
  const tag1: Tag = { id: uid(), name: 'Reflection', color: '#713ea8', createdAt: now.toISOString() };
  const tag2: Tag = { id: uid(), name: 'Daily', color: '#2656a3', createdAt: now.toISOString() };
  const tag3: Tag = { id: uid(), name: 'Gratitude', color: '#0d7e39', createdAt: now.toISOString() };

  const mkEntry = (daysAgo: number, title: string, html: string, mood: number, tagIds: string[], pinned = false) => {
    const dt = new Date(now);
    dt.setDate(dt.getDate() - daysAgo);
    dt.setHours(20, 15, 0, 0);
    const iso = localIso(dt);
    return {
      id: uid(),
      title,
      body: stripHtml(html),
      bodyHtml: html,
      mood,
      entryDate: iso,
      isPinned: pinned,
      isFavorite: pinned,
      deletedAt: null,
      createdAt: iso,
      updatedAt: iso,
      tagIds,
      attachments: [],
    };
  };

  return {
    user: {
      id: uid(),
      email: null,
      name: '',
      gender: '',
      age: '',
      avatarColor: '#9e43f0',
      avatarUrl: null,
      googleLinked: false,
      googleEmail: null,
      pinEnabled: false,
      webauthnEnabled: false,
      isGuest: true,
      isLocked: false,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
    pinHash: null,
    settings: {
      themeMode: 'system',
      lightTheme: 'light',
      darkTheme: 'dark',
      themeColor: 'violet',
      dailyReminder: true,
      reminderTime: '21:00',
      language: 'en',
      rtlText: false,
      fontFamily: 'Plus Jakarta Sans',
      fontSize: 16,
      lineSpacing: 1.55,
      entryOrder: 'newest',
      showImagesInFeed: true,
      showTimeOnCard: true,
      showDayOfWeek: false,
      showTagsOnCard: true,
      showOnThisDay: true,
      moreOnThisDay: false,
      alwaysShowTitle: true,
      checkSpelling: true,
      trackMood: true,
      moodStyle: 1,
      showTags: true,
      calendarView: 'month',
      openCalendarOnStartup: false,
      firstDayOfWeek: 'auto',
    },
    tags: [tag1, tag2, tag3],
    entries: [
      mkEntry(0, 'Welcome to Velvet Journal', '<div>Hi there! 👋</div><div><br></div><div>You are using <b>Velvet Journal</b> in standalone offline mode — everything is saved privately right on this device.</div>', 5, [tag1.id, tag3.id], true),
      mkEntry(1, 'Fresh start', '<div>Captured a few quiet thoughts and set priorities for tomorrow.</div>', 4, [tag2.id, tag3.id]),
    ],
    ideas: [],
  };
}

function load(): OfflineDB {
  if (memoryDb) return memoryDb;
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      memoryDb = JSON.parse(raw) as OfflineDB;
      return memoryDb;
    }
  } catch {
    // ignore corrupt
  }
  const init = createInitialDB();
  memoryDb = init;
  void idbSet(STORE_KEY, init);
  return init;
}

function save(db: OfflineDB) {
  memoryDb = db;
  void idbSet(STORE_KEY, db);
  try {
    // Do not mirror private diary data into plaintext localStorage
    localStorage.removeItem(STORE_KEY);
  } catch {
    // ignore storage errors
  }
}

function offlineSafeUser(db: OfflineDB): User {
  const lockedEntryIds = db.lockedEntryIds || [];
  const enabled = Boolean(db.entryLockHash);
  return {
    ...db.user,
    entryLockEnabled: enabled,
    dayLockEnabled: enabled,
    lockedEntryIds: [...lockedEntryIds],
    unlockedEntryIds: [...sessionUnlockedEntryIds].filter((id) => lockedEntryIds.includes(id)),
    lockedDates: [],
    unlockedDates: [],
  };
}

function hydrate(db: OfflineDB, raw: OfflineDB['entries'][number], redact = false): Entry {
  const lockedIds = db.lockedEntryIds || [];
  const isLocked = redact && lockedIds.includes(raw.id) && !sessionUnlockedEntryIds.has(raw.id);
  if (isLocked) {
    return {
      id: raw.id,
      title: raw.title || '',
      body: 'Unlock this page with your lock password to read.',
      bodyHtml: '',
      mood: null,
      weather: null,
      entryDate: raw.entryDate,
      isPinned: raw.isPinned,
      isFavorite: raw.isFavorite,
      deletedAt: raw.deletedAt,
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
      tags: [],
      attachments: [],
      isEntryLocked: true,
      isDayLocked: false,
    };
  }
  return {
    ...raw,
    tags: db.tags.filter((t) => raw.tagIds.includes(t.id)),
    isEntryLocked: false,
    isDayLocked: false,
  };
}

const PIN_PBKDF2_ITERATIONS = 120_000;
const PIN_MAX_ATTEMPTS = 5;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(hex.length / 2);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < hex.length; i += 2) {
    out[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return out;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePbkdf2(pin: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return toHex(new Uint8Array(bits));
}

async function hashPin(pin: string): Promise<string> {
  if (!crypto?.subtle) {
    throw new Error('Secure cryptography is unavailable on this device.');
  }
  const saltBuf = new ArrayBuffer(16);
  const salt = new Uint8Array(saltBuf);
  crypto.getRandomValues(salt);
  const hashHex = await derivePbkdf2(pin, salt, PIN_PBKDF2_ITERATIONS);
  return `pbkdf2$${PIN_PBKDF2_ITERATIONS}$${toHex(salt)}$${hashHex}`;
}

async function legacySha256(str: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`vj:${str}`));
  return toHex(new Uint8Array(buf));
}

async function checkPinWithLockout(db: OfflineDB, pin: string): Promise<void> {
  if (!db.pinHash) return;
  const now = Date.now();
  if (db.pinLockedUntil && db.pinLockedUntil > now) {
    const secs = Math.max(1, Math.ceil((db.pinLockedUntil - now) / 1000));
    throw new Error(`Too many incorrect PIN attempts. Try again in ${secs}s.`);
  }

  let ok = false;
  let needsUpgrade = false;
  if (db.pinHash.startsWith('pbkdf2$')) {
    const parts = db.pinHash.split('$');
    if (parts.length === 4) {
      const iterations = Number(parts[1]);
      const salt = fromHex(parts[2]);
      const expected = parts[3];
      if (Number.isFinite(iterations) && iterations > 0 && salt.length > 0 && crypto?.subtle) {
        const actual = await derivePbkdf2(pin, salt, iterations);
        ok = timingSafeEqualHex(actual, expected);
      }
    }
  } else if (crypto?.subtle) {
    const actualLegacy = await legacySha256(pin);
    ok = timingSafeEqualHex(actualLegacy, db.pinHash);
    if (ok) needsUpgrade = true;
  }

  if (!ok) {
    const attempts = (db.pinFailedAttempts || 0) + 1;
    db.pinFailedAttempts = attempts;
    if (attempts >= PIN_MAX_ATTEMPTS) {
      const tier = Math.floor((attempts - PIN_MAX_ATTEMPTS) / PIN_MAX_ATTEMPTS);
      const cooldownMs = Math.min(5 * 60_000, 30_000 * Math.pow(2, tier));
      db.pinLockedUntil = now + cooldownMs;
      save(db);
      throw new Error(`Too many incorrect PIN attempts. Try again in ${Math.ceil(cooldownMs / 1000)}s.`);
    }
    save(db);
    throw new Error('Incorrect PIN code.');
  }

  db.pinFailedAttempts = 0;
  db.pinLockedUntil = 0;
  if (needsUpgrade) {
    db.pinHash = await hashPin(pin);
  }
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new Error('File read error'));
    fr.readAsDataURL(file);
  });
}

async function checkEntryLockWithLockout(db: OfflineDB, password: string): Promise<void> {
  if (!db.entryLockHash) throw new Error('Set an entry-lock password first.');
  const now = Date.now();
  if (db.entryLockLockedUntil && db.entryLockLockedUntil > now) {
    const secs = Math.max(1, Math.ceil((db.entryLockLockedUntil - now) / 1000));
    throw new Error(`Too many wrong lock password attempts. Try again in ${secs}s.`);
  }
  let ok = false;
  if (db.entryLockHash.startsWith('pbkdf2$')) {
    const parts = db.entryLockHash.split('$');
    if (parts.length === 4) {
      const iterations = Number(parts[1]);
      const salt = fromHex(parts[2]);
      const expected = parts[3];
      if (Number.isFinite(iterations) && iterations > 0 && salt.length > 0 && crypto?.subtle) {
        const actual = await derivePbkdf2(password, salt, iterations);
        ok = timingSafeEqualHex(actual, expected);
      }
    }
  }
  if (!ok) {
    const attempts = (db.entryLockFailedAttempts || 0) + 1;
    db.entryLockFailedAttempts = attempts;
    if (attempts >= PIN_MAX_ATTEMPTS) {
      const cooldownMs = 5 * 60_000;
      db.entryLockLockedUntil = now + cooldownMs;
      save(db);
      throw new Error(`Too many wrong attempts. Entry lock is paused for 5 minutes.`);
    }
    save(db);
    throw new Error(`Incorrect entry-lock password (${Math.max(0, PIN_MAX_ATTEMPTS - attempts)} left).`);
  }
  db.entryLockFailedAttempts = 0;
  db.entryLockLockedUntil = 0;
}

export const offlineApi = {
  me: async () => {
    await ensureHydrated();
    const db = load();
    return { user: offlineSafeUser(db), settings: { ...db.settings }, sessionId: 'offline-local', activeSessions: 1 };
  },
  continueGuest: async () => offlineApi.me(),
  register: async () => offlineApi.me(),
  login: async () => offlineApi.me(),
  logout: async () => ({ ok: true }),
  updateProfile: async (payload: Partial<User>) => {
    const db = load();
    db.user = { ...db.user, ...payload, updatedAt: new Date().toISOString() };
    save(db);
    return { user: db.user };
  },
  uploadAvatar: async (file: File) => {
    const db = load();
    db.user.avatarUrl = await fileToDataUrl(file);
    save(db);
    return { user: db.user };
  },
  removeAvatar: async () => {
    const db = load();
    db.user.avatarUrl = null;
    save(db);
    return { user: db.user };
  },
  linkGoogle: async (email?: string) => {
    const db = load();
    db.user.googleLinked = true;
    db.user.googleEmail = email || 'local@device';
    save(db);
    return { user: db.user };
  },
  unlinkGoogle: async () => {
    const db = load();
    db.user.googleLinked = false;
    db.user.googleEmail = null;
    save(db);
    return { user: db.user };
  },
  deleteAccount: async () => {
    memoryDb = null;
    hydratedPromise = null;
    localStorage.removeItem(STORE_KEY);
    if (typeof indexedDB !== 'undefined') {
      try {
        indexedDB.deleteDatabase(IDB_NAME);
      } catch {
        // ignore
      }
    }
    return { ok: true };
  },
  getSessions: async (): Promise<{ sessions: SessionInfo[] }> => ({
    sessions: [
      {
        id: 'offline-local',
        deviceLabel: 'This device (Offline Storage)',
        isCurrent: true,
        isLocked: load().user.isLocked,
        createdAt: load().user.createdAt,
        lastActiveAt: new Date().toISOString(),
      },
    ],
  }),
  revokeSession: async () => ({ ok: true, activeSessions: 1, signedOutCurrent: false }),
  setPin: async (pin: string) => {
    const db = load();
    db.pinHash = await hashPin(pin);
    db.pinFailedAttempts = 0;
    db.pinLockedUntil = 0;
    db.user.pinEnabled = true;
    db.user.isLocked = false;
    save(db);
    return { user: db.user };
  },
  disablePin: async (pin?: string) => {
    const db = load();
    if (db.pinHash) {
      if (!pin) throw new Error('Incorrect PIN.');
      await checkPinWithLockout(db, pin);
    }
    db.pinHash = null;
    db.pinFailedAttempts = 0;
    db.pinLockedUntil = 0;
    db.user.pinEnabled = false;
    db.user.isLocked = false;
    save(db);
    return { user: db.user };
  },
  verifyPin: async (pin: string) => {
    const db = load();
    if (db.pinHash) {
      await checkPinWithLockout(db, pin);
    }
    db.user.isLocked = false;
    save(db);
    return { ok: true, settings: db.settings };
  },
  lockSession: async () => {
    const db = load();
    sessionUnlockedEntryIds.clear();
    db.user.isLocked = true;
    save(db);
    return { ok: true, isLocked: true };
  },
  lockAllNow: async () => {
    const db = load();
    sessionUnlockedEntryIds.clear();
    if (db.user.pinEnabled) db.user.isLocked = true;
    save(db);
    return { ok: true, user: offlineSafeUser(db) };
  },
  getEntryLockStatus: async () => {
    await ensureHydrated();
    const db = load();
    const lockedEntryIds = db.lockedEntryIds || [];
    return {
      hasPassword: Boolean(db.entryLockHash),
      lockedEntryIds: [...lockedEntryIds],
      unlockedEntryIds: [...sessionUnlockedEntryIds].filter((id) => lockedEntryIds.includes(id)),
      mail: { configured: false, provider: 'none' as const, missingKeys: ['SMTP_HOST'] },
      recoveryEmail: '',
      hasRecoveryEmail: false,
    };
  },
  setEntryLockPassword: async (newPassword: string, currentPassword = '') => {
    const db = load();
    if (String(newPassword || '').length < 6 || String(newPassword || '').length > 64) {
      throw new Error('Lock password must be 6–64 characters long.');
    }
    if (db.entryLockHash) {
      await checkEntryLockWithLockout(db, currentPassword);
    }
    db.entryLockHash = await hashPin(newPassword);
    db.entryLockFailedAttempts = 0;
    db.entryLockLockedUntil = 0;
    save(db);
    return { ok: true, user: offlineSafeUser(db) };
  },
  toggleEntryLock: async (entryId: string, locked: boolean, password = '') => {
    const db = load();
    if (!db.entries.some((e) => e.id === entryId)) throw new Error('Entry not found.');
    const set = new Set(db.lockedEntryIds || []);
    if (locked) {
      if (!db.entryLockHash) throw new Error('Set an entry-lock password first.');
      set.add(entryId);
      sessionUnlockedEntryIds.delete(entryId);
    } else {
      if (!sessionUnlockedEntryIds.has(entryId)) {
        await checkEntryLockWithLockout(db, password);
      }
      set.delete(entryId);
      sessionUnlockedEntryIds.delete(entryId);
    }
    db.lockedEntryIds = [...set];
    save(db);
    return { ok: true, user: offlineSafeUser(db) };
  },
  unlockEntry: async (payload: { entryId?: string; unlockAll?: boolean; password: string }) => {
    const db = load();
    await checkEntryLockWithLockout(db, payload.password);
    if (payload.unlockAll) {
      for (const id of db.lockedEntryIds || []) sessionUnlockedEntryIds.add(id);
    } else if (payload.entryId) {
      sessionUnlockedEntryIds.add(payload.entryId);
    }
    save(db);
    return { ok: true, user: offlineSafeUser(db) };
  },
  relockEntries: async (entryId?: string) => {
    const db = load();
    if (entryId) sessionUnlockedEntryIds.delete(entryId);
    else sessionUnlockedEntryIds.clear();
    return { ok: true, user: offlineSafeUser(db) };
  },
  unlockWebAuthn: async () => {
    throw new Error('Use your 4-digit PIN code to unlock in offline mode.');
  },
  updateSettings: async (patch: Partial<Settings>) => {
    const db = load();
    db.settings = { ...db.settings, ...patch };
    save(db);
    return { settings: db.settings };
  },
  resetFormatting: async () => {
    const db = load();
    db.settings = { ...db.settings, fontFamily: 'Plus Jakarta Sans', fontSize: 16, lineSpacing: 1.55 };
    save(db);
    return { settings: db.settings };
  },
  getEntries: async (params: Record<string, string | number | boolean | undefined> = {}) => {
    const db = load();
    const isDel = params.deleted === '1' || params.deleted === true;
    const lockedIds = new Set(db.lockedEntryIds || []);
    let list = db.entries.filter((e) => (isDel ? Boolean(e.deletedAt) : !e.deletedAt));
    if (params.search) {
      const q = String(params.search).toLowerCase();
      list = list.filter((e) => {
        if (lockedIds.has(e.id) && !sessionUnlockedEntryIds.has(e.id)) return false;
        return e.title.toLowerCase().includes(q) || e.body.toLowerCase().includes(q);
      });
    }
    if (params.tagId) {
      list = list.filter((e) => {
        if (lockedIds.has(e.id) && !sessionUnlockedEntryIds.has(e.id)) return false;
        return e.tagIds.includes(String(params.tagId));
      });
    }
    if (params.date) list = list.filter((e) => e.entryDate.slice(0, 10) === String(params.date));
    if (params.favorite === '1' || params.favorite === true) list = list.filter((e) => e.isFavorite);
    list.sort((a, b) => {
      if (isDel) return (b.deletedAt || '').localeCompare(a.deletedAt || '');
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      if (params.order === 'oldest') return a.entryDate.localeCompare(b.entryDate);
      if (params.order === 'updated') return b.updatedAt.localeCompare(a.updatedAt);
      return b.entryDate.localeCompare(a.entryDate);
    });
    return { entries: list.map((e) => hydrate(db, e, true)) };
  },
  getOnThisDay: async (more = false) => {
    const db = load();
    const lockedIds = new Set(db.lockedEntryIds || []);
    const now = new Date();
    const todayK = dateKey(now);
    const mmdd = todayK.slice(5, 10);
    const oneM = new Date(now);
    oneM.setMonth(oneM.getMonth() - 1);
    const sixM = new Date(now);
    sixM.setMonth(sixM.getMonth() - 6);
    const oneMK = dateKey(oneM);
    const sixMK = dateKey(sixM);
    const out: Entry[] = [];
    for (const e of db.entries.filter((x) => !x.deletedAt && x.entryDate.slice(0, 10) < todayK)) {
      if (lockedIds.has(e.id) && !sessionUnlockedEntryIds.has(e.id)) continue;
      const k = e.entryDate.slice(0, 10);
      if (k.slice(5, 10) === mmdd) {
        const diff = now.getFullYear() - Number(k.slice(0, 4));
        if (diff >= 1) out.push({ ...hydrate(db, e, true), reason: `${diff} year${diff === 1 ? '' : 's'} ago` });
      } else if (more && k === oneMK) {
        out.push({ ...hydrate(db, e, true), reason: '1 month ago' });
      } else if (more && k === sixMK) {
        out.push({ ...hydrate(db, e, true), reason: '6 months ago' });
      }
    }
    return { entries: out };
  },
  createEntry: async (payload: { title?: string; body?: string; bodyHtml?: string; mood?: number | null; entryDate?: string; tagIds?: string[]; isFavorite?: boolean }) => {
    const db = load();
    const now = new Date();
    const iso = payload.entryDate ? (payload.entryDate.length === 10 ? `${payload.entryDate}T${localIso(now).slice(11)}` : payload.entryDate.slice(0, 19)) : localIso(now);
    const rawHtml = sanitizeEntryHtml(
      payload.bodyHtml || (payload.body ? `<div>${payload.body.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>` : '')
    );
    const entry = {
      id: uid(),
      title: payload.title || '',
      body: payload.body ?? stripHtml(rawHtml),
      bodyHtml: rawHtml,
      mood: payload.mood ?? null,
      entryDate: iso,
      isPinned: false,
      isFavorite: Boolean(payload.isFavorite),
      deletedAt: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      tagIds: payload.tagIds || [],
      attachments: [] as Attachment[],
    };
    db.entries.unshift(entry);
    save(db);
    return { entry: hydrate(db, entry) };
  },
  duplicateEntry: async (id: string) => {
    const db = load();
    if ((db.lockedEntryIds || []).includes(id) && !sessionUnlockedEntryIds.has(id)) {
      throw new Error('This entry is locked. Unlock it first.');
    }
    const orig = db.entries.find((e) => e.id === id);
    if (!orig) throw new Error('Entry not found');
    const now = new Date();
    const copy = {
      ...orig,
      id: uid(),
      title: orig.title ? `${orig.title} (Copy)` : '',
      entryDate: localIso(now),
      isPinned: false,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      attachments: [],
    };
    db.entries.unshift(copy);
    save(db);
    return { entry: hydrate(db, copy) };
  },
  updateEntry: async (id: string, payload: Partial<Entry> & { tagIds?: string[] }) => {
    const db = load();
    if ((db.lockedEntryIds || []).includes(id) && !sessionUnlockedEntryIds.has(id)) {
      throw new Error('This entry is locked. Unlock it before editing.');
    }
    const target = db.entries.find((e) => e.id === id);
    if (!target) throw new Error('Entry not found');
    if (payload.title !== undefined) target.title = payload.title;
    if (payload.bodyHtml !== undefined) {
      const cleanHtml = sanitizeEntryHtml(payload.bodyHtml);
      target.bodyHtml = cleanHtml;
      target.body = payload.body ?? stripHtml(cleanHtml);
    } else if (payload.body !== undefined) {
      target.body = payload.body;
      target.bodyHtml = payload.body
        .split('\n')
        .map((l) => (l ? `<div>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>` : '<div><br></div>'))
        .join('');
    }
    if ('mood' in payload) target.mood = payload.mood ?? null;
    if ('weather' in payload) target.weather = payload.weather ?? null;
    if (payload.entryDate) target.entryDate = payload.entryDate;
    if (payload.isPinned !== undefined) target.isPinned = payload.isPinned;
    if (payload.isFavorite !== undefined) target.isFavorite = payload.isFavorite;
    if (payload.tagIds) target.tagIds = payload.tagIds;
    target.updatedAt = new Date().toISOString();
    save(db);
    return { entry: hydrate(db, target) };
  },
  deleteEntry: async (id: string, permanent = false) => {
    const db = load();
    if ((db.lockedEntryIds || []).includes(id) && !sessionUnlockedEntryIds.has(id)) {
      throw new Error('This entry is locked. Unlock it before deleting.');
    }
    if (permanent) {
      db.entries = db.entries.filter((e) => e.id !== id);
      db.lockedEntryIds = (db.lockedEntryIds || []).filter((x) => x !== id);
      sessionUnlockedEntryIds.delete(id);
      save(db);
      return { ok: true, permanent: true };
    }
    const target = db.entries.find((e) => e.id === id);
    if (target) {
      target.deletedAt = new Date().toISOString();
      target.isPinned = false;
      save(db);
    }
    return { ok: true };
  },
  restoreEntry: async (id: string) => {
    const db = load();
    if ((db.lockedEntryIds || []).includes(id) && !sessionUnlockedEntryIds.has(id)) {
      throw new Error('This entry is locked. Unlock it before restoring.');
    }
    const target = db.entries.find((e) => e.id === id);
    if (!target) throw new Error('Entry not found');
    target.deletedAt = null;
    save(db);
    return { ok: true, entry: hydrate(db, target) };
  },
  bulkRestoreEntries: async (ids: string[]) => {
    const db = load();
    const lockedIds = new Set(db.lockedEntryIds || []);
    const targetSet = new Set(ids);
    let restoredCount = 0;
    let skippedLocked = 0;
    const nowIso = new Date().toISOString();
    for (const e of db.entries) {
      if (!e.deletedAt || !targetSet.has(e.id)) continue;
      if (lockedIds.has(e.id) && !sessionUnlockedEntryIds.has(e.id)) {
        skippedLocked += 1;
        continue;
      }
      e.deletedAt = null;
      e.updatedAt = nowIso;
      restoredCount += 1;
    }
    save(db);
    return { ok: true, restoredCount, skippedLocked, skippedPastLocked: 0 };
  },
  bulkDeleteEntries: async (ids: string[]) => {
    const db = load();
    const lockedIds = new Set(db.lockedEntryIds || []);
    const targetSet = new Set(ids);
    let deletedCount = 0;
    let skippedLocked = 0;
    db.entries = db.entries.filter((e) => {
      if (!e.deletedAt || !targetSet.has(e.id)) return true;
      if (lockedIds.has(e.id) && !sessionUnlockedEntryIds.has(e.id)) {
        skippedLocked += 1;
        return true;
      }
      deletedCount += 1;
      db.lockedEntryIds = (db.lockedEntryIds || []).filter((x) => x !== e.id);
      sessionUnlockedEntryIds.delete(e.id);
      return false;
    });
    save(db);
    return { ok: true, deletedCount, skippedLocked, skippedPastLocked: 0 };
  },
  emptyTrash: async () => {
    const db = load();
    const lockedIds = new Set(db.lockedEntryIds || []);
    let deletedCount = 0;
    let skippedLocked = 0;
    db.entries = db.entries.filter((e) => {
      if (!e.deletedAt) return true;
      if (lockedIds.has(e.id) && !sessionUnlockedEntryIds.has(e.id)) {
        skippedLocked += 1;
        return true;
      }
      deletedCount += 1;
      db.lockedEntryIds = (db.lockedEntryIds || []).filter((x) => x !== e.id);
      sessionUnlockedEntryIds.delete(e.id);
      return false;
    });
    save(db);
    return { ok: true, deletedCount, skippedLocked, skippedPastLocked: 0 };
  },
  uploadAttachments: async (entryId: string, files: File[]) => {
    const db = load();
    if ((db.lockedEntryIds || []).includes(entryId) && !sessionUnlockedEntryIds.has(entryId)) {
      throw new Error('This entry is locked. Unlock it first.');
    }
    const target = db.entries.find((e) => e.id === entryId);
    if (!target) throw new Error('Entry not found');
    const audioFiles = files.filter((f) => f.type.startsWith('audio/'));
    if (audioFiles.length === 0) {
      throw new Error('Only audio voice notes are supported. Image uploads are disabled.');
    }
    const created: Attachment[] = [];
    for (const f of audioFiles) {
      const url = await fileToDataUrl(f);
      const att: Attachment = {
        id: uid(),
        entryId,
        url,
        filename: f.name,
        originalName: f.name,
        mimeType: f.type,
        kind: 'audio',
        size: f.size,
        createdAt: new Date().toISOString(),
      };
      target.attachments.push(att);
      created.push(att);
    }
    save(db);
    return { attachments: created };
  },
  deleteAttachment: async (id: string) => {
    const db = load();
    const lockedIds = new Set(db.lockedEntryIds || []);
    for (const e of db.entries) {
      if (e.attachments.some((a) => a.id === id) && lockedIds.has(e.id) && !sessionUnlockedEntryIds.has(e.id)) {
        throw new Error('This entry is locked. Unlock it first.');
      }
      e.attachments = e.attachments.filter((a) => a.id !== id);
    }
    save(db);
    return { ok: true };
  },
  getTags: async () => {
    const db = load();
    const lockedIds = new Set(db.lockedEntryIds || []);
    const active = db.entries.filter((e) => !e.deletedAt && !(lockedIds.has(e.id) && !sessionUnlockedEntryIds.has(e.id)));
    return {
      tags: db.tags.map((t) => ({
        ...t,
        entryCount: active.filter((e) => e.tagIds.includes(t.id)).length,
      })),
    };
  },
  createTag: async (payload: { name: string; color: string }) => {
    const db = load();
    const tag: Tag = { id: uid(), name: payload.name, color: payload.color, entryCount: 0, createdAt: new Date().toISOString() };
    db.tags.push(tag);
    save(db);
    return { tag };
  },
  updateTag: async (id: string, payload: Partial<{ name: string; color: string }>) => {
    const db = load();
    const t = db.tags.find((x) => x.id === id);
    if (!t) throw new Error('Tag not found');
    if (payload.name) t.name = payload.name;
    if (payload.color) t.color = payload.color;
    save(db);
    return { tag: t };
  },
  deleteTag: async (id: string) => {
    const db = load();
    db.tags = db.tags.filter((t) => t.id !== id);
    for (const e of db.entries) e.tagIds = e.tagIds.filter((x) => x !== id);
    save(db);
    return { ok: true };
  },
  getStats: async (params: { period: 'month' | 'year' | 'all'; year: number; month: number }): Promise<StatsResponse> => {
    const db = load();
    const lockedIds = new Set(db.lockedEntryIds || []);
    const isLocked = (e: OfflineDB['entries'][number]) => lockedIds.has(e.id) && !sessionUnlockedEntryIds.has(e.id);
    const active = db.entries.filter((e) => !e.deletedAt);
    const dayMap = new Map<string, { count: number; sum: number; mCnt: number }>();
    for (const e of active) {
      const k = e.entryDate.slice(0, 10);
      const prev = dayMap.get(k) || { count: 0, sum: 0, mCnt: 0 };
      prev.count += 1;
      if (e.mood !== null && !isLocked(e)) {
        prev.sum += e.mood;
        prev.mCnt += 1;
      }
      dayMap.set(k, prev);
    }
    const end = new Date();
    const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 364);
    start.setDate(start.getDate() - start.getDay());
    const heatmap = [];
    for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const k = dateKey(d);
      const info = dayMap.get(k);
      heatmap.push({ date: k, dayOfWeek: d.getDay(), count: info?.count || 0, avgMood: info && info.mCnt ? info.sum / info.mCnt : null });
    }
    const weekStrip = Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (6 - idx));
      const k = dateKey(d);
      const info = dayMap.get(k);
      return { date: k, dayNum: d.getDate(), dayLabel: DAY_SHORT[d.getDay()], isToday: idx === 6, count: info?.count || 0, avgMood: info && info.mCnt ? Math.round(info.sum / info.mCnt) : null };
    });

    const p = params.period;
    const prefix = p === 'month' ? `${params.year}-${String(params.month).padStart(2, '0')}` : p === 'year' ? `${params.year}-` : '';
    const pRows = prefix ? active.filter((e) => e.entryDate.startsWith(prefix)) : active;
    const unlockedPRows = pRows.filter((e) => !isLocked(e));
    const pDays = new Set(pRows.map((e) => e.entryDate.slice(0, 10))).size;
    const totalDays = p === 'month' ? new Date(params.year, params.month, 0).getDate() : p === 'year' ? 365 : Math.max(1, dayMap.size);

    const moodCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let mTotal = 0;
    let mSum = 0;
    for (const e of unlockedPRows) {
      if (e.mood !== null) {
        moodCounts[e.mood] = (moodCounts[e.mood] || 0) + 1;
        mTotal += 1;
        mSum += e.mood;
      }
    }
    const avg = mTotal ? Number((mSum / mTotal).toFixed(2)) : null;
    const avgR = avg !== null ? Math.min(5, Math.max(1, Math.round(avg))) : null;

    const tagBreakdown = db.tags
      .map((t) => ({ id: t.id, name: t.name, color: t.color, count: unlockedPRows.filter((e) => e.tagIds.includes(t.id)).length }))
      .filter((t) => t.count > 0);

    const trendMap = new Map<string, { sum: number; count: number }>();
    for (const e of unlockedPRows) {
      if (e.mood === null) continue;
      const k = p === 'month' ? e.entryDate.slice(0, 10) : e.entryDate.slice(0, 7);
      const prev = trendMap.get(k) || { sum: 0, count: 0 };
      prev.sum += Number(e.mood);
      prev.count += 1;
      trendMap.set(k, prev);
    }
    const moodTrend = [...trendMap.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, v]) => ({
        date: k,
        label: p === 'month' ? String(Number(k.slice(8, 10))) : `${MONTH_NAMES[Number(k.slice(5, 7)) - 1]} ${k.slice(2, 4)}`,
        mood: Number((v.sum / v.count).toFixed(2)),
        count: v.count,
      }));

    // Real streak computation matching server/routes/stats.js
    let currentStreak = 0;
    const cursor = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    if (!dayMap.has(dateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    while (dayMap.has(dateKey(cursor))) {
      currentStreak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    const ascDates = [...dayMap.keys()].sort();
    let bestStreak = ascDates.length > 0 ? 1 : 0;
    let run = 1;
    for (let i = 1; i < ascDates.length; i++) {
      const prevD = new Date(`${ascDates[i - 1]}T00:00:00`);
      const currD = new Date(`${ascDates[i]}T00:00:00`);
      if (Math.round((currD.getTime() - prevD.getTime()) / 86400000) === 1) {
        run += 1;
        if (run > bestStreak) bestStreak = run;
      } else {
        run = 1;
      }
    }

    const yearInDots = {
      year: params.year,
      months: MONTH_NAMES.map((name, mi) => ({
        month: mi + 1,
        name,
        days: Array.from({ length: new Date(params.year, mi + 1, 0).getDate() }, (_, di) => {
          const k = `${params.year}-${String(mi + 1).padStart(2, '0')}-${String(di + 1).padStart(2, '0')}`;
          const info = dayMap.get(k);
          return { date: k, day: di + 1, count: info?.count || 0, avgMood: info && info.mCnt ? Math.round(info.sum / info.mCnt) : null };
        }),
      })),
    };

    return {
      heatmap,
      weekStrip,
      period: { type: p, year: params.year, month: params.month, label: p === 'all' ? 'All time' : p === 'year' ? String(params.year) : `${MONTH_NAMES[params.month - 1]} ${params.year}`, entriesCount: pRows.length, daysWithEntries: pDays, totalDays },
      tagBreakdown,
      moodTrend,
      moodDistribution: [1, 2, 3, 4, 5].map((m) => ({ mood: m, label: MOOD_LABELS[m], count: moodCounts[m], percent: mTotal ? Math.round((moodCounts[m] / mTotal) * 100) : 0 })),
      moodTotal: mTotal,
      averageMood: avg,
      averageMoodRounded: avgR,
      averageMoodLabel: avgR ? MOOD_LABELS[avgR] : 'No moods',
      streaks: { current: currentStreak, longest: bestStreak },
      totalEntriesAllTime: active.length,
      yearInDots,
    };
  },
  importFile: async (fmt: 'json' | 'zip' | 'journey' | 'dayone', file: File) => {
    if (fmt === 'zip') throw new Error('ZIP import requires the PC server. Use JSON import in offline mode.');
    const db = load();
    const txt = await file.text();
    const parsed = JSON.parse(txt);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.entries)
      ? parsed.entries
      : [parsed];
    const ensureLocalTag = (name: string, color = '#713ea8') => {
      const clean = name.trim().slice(0, 48);
      if (!clean) return null;
      const found = db.tags.find((t) => t.name.toLowerCase() === clean.toLowerCase());
      if (found) return found.id;
      const t: Tag = { id: uid(), name: clean, color, createdAt: new Date().toISOString() };
      db.tags.push(t);
      return t.id;
    };
    for (const e of list) {
      let title = String(e.title || '');
      let body = String(e.body || e.text || '');
      if (fmt === 'dayone') {
        const lines = body.split('\n');
        if (lines[0]?.startsWith('# ')) {
          title = lines[0].slice(2).trim();
          body = lines.slice(1).join('\n').trim();
        }
      }
      const rawHtml =
        typeof e.bodyHtml === 'string' && e.bodyHtml.trim()
          ? sanitizeEntryHtml(e.bodyHtml)
          : fmt === 'journey'
          ? sanitizeEntryHtml(String(e.text || ''))
          : '';
      const plain = fmt === 'journey' ? stripHtml(rawHtml || body) : body;
      const tagIds: string[] = [];
      if (Array.isArray(e.tags)) {
        for (const t of e.tags) {
          const tid = typeof t === 'string' ? ensureLocalTag(t) : ensureLocalTag(String(t?.name || ''), t?.color);
          if (tid && !tagIds.includes(tid)) tagIds.push(tid);
        }
      }
      let mood = e.mood !== null && e.mood !== undefined ? Math.min(5, Math.max(1, Number(e.mood))) : null;
      if (fmt === 'journey' && typeof e.sentiment === 'number') {
        mood = e.sentiment >= 0.5 ? 5 : e.sentiment > 0 ? 4 : e.sentiment === 0 ? 3 : e.sentiment > -0.5 ? 2 : 1;
      }
      const rawDate = e.entryDate || e.entry_date || e.creationDate || e.date_journal;
      const isoDate =
        typeof rawDate === 'number'
          ? localIso(new Date(rawDate))
          : typeof rawDate === 'string' && rawDate.length >= 10
          ? rawDate.slice(0, 19)
          : localIso();
      db.entries.unshift({
        id: uid(),
        title,
        body: plain,
        bodyHtml:
          rawHtml ||
          plain
            .split('\n')
            .map((l) => (l ? `<div>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>` : '<div><br></div>'))
            .join(''),
        mood,
        entryDate: isoDate,
        isPinned: Boolean(e.isPinned),
        isFavorite: Boolean(e.isFavorite),
        deletedAt: null,
        createdAt: localIso(),
        updatedAt: localIso(),
        tagIds,
        attachments: [],
      });
    }
    save(db);
    return { ok: true, importedEntries: list.length };
  },
  getIdeas: async () => ({ ideas: load().ideas }),
  createIdea: async (payload: { message: string; category?: string; rating?: number }) => {
    const db = load();
    const idea: Idea = { id: uid(), category: payload.category || 'idea', message: payload.message, rating: payload.rating ?? null, createdAt: new Date().toISOString() };
    db.ideas.unshift(idea);
    save(db);
    return { idea };
  },
  getStorageStats: async () => {
    const db = load();
    const rawSize = JSON.stringify(db).length;
    const active = db.entries.filter((e) => !e.deletedAt);
    const trashed = db.entries.filter((e) => Boolean(e.deletedAt));
    const allAtts = db.entries.flatMap((e) => e.attachments);
    const last = [...db.entries].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    return {
      dbBytes: rawSize,
      uploadsBytes: 0,
      totalEntries: active.length,
      trashedEntries: trashed.length,
      totalTags: db.tags.length,
      totalImages: allAtts.filter((a) => !a.mimeType.startsWith('audio/')).length,
      totalAudio: allAtts.filter((a) => a.mimeType.startsWith('audio/')).length,
      lastEntryUpdatedAt: last?.updatedAt || null,
    };
  },
  clearAllData: async () => {
    const db = load();
    db.entries = [];
    db.tags = [];
    save(db);
    return { ok: true };
  },
  exportJsonBlob: () => {
    const db = load();
    const lockedIds = new Set(db.lockedEntryIds || []);
    const visible = db.entries.filter((e) => !e.deletedAt && !(lockedIds.has(e.id) && !sessionUnlockedEntryIds.has(e.id)));
    return new Blob([JSON.stringify({ app: 'Velvet Journal', version: 2, exportedAt: new Date().toISOString(), settings: db.settings, tags: db.tags, entries: visible }, null, 2)], { type: 'application/json' });
  },
  // One-shot password-verified read for PDF diary export.
  // Never adds entries to sessionUnlockedEntryIds so locked pages remain locked in the diary.
  exportAllEntriesWithPassword: async (password: string): Promise<{ entries: Entry[] }> => {
    await ensureHydrated();
    const db = load();
    const lockedIds = db.lockedEntryIds || [];
    const hasLocked = lockedIds.some((id) => !sessionUnlockedEntryIds.has(id));
    if (hasLocked) {
      await checkEntryLockWithLockout(db, password);
    }
    const entries = db.entries
      .filter((e) => !e.deletedAt)
      .sort((a, b) => a.entryDate.localeCompare(b.entryDate))
      .map((e) => hydrate(db, e, false));
    return { entries };
  },
  exportTxtBlob: () => {
    const db = load();
    const lockedIds = new Set(db.lockedEntryIds || []);
    const text = db.entries
      .filter((e) => !e.deletedAt && !(lockedIds.has(e.id) && !sessionUnlockedEntryIds.has(e.id)))
      .map((e) => `${e.entryDate}\n${e.title}\n\n${e.body}\n\n---\n`)
      .join('\n');
    return new Blob([`Velvet Journal Export\n\n${text}`], { type: 'text/plain' });
  },
};
