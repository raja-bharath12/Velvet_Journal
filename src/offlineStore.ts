/**
 * Standalone Offline Storage Adapter for Velvet Journal
 * Activates automatically inside Android APK (Capacitor WebView) or when no backend server is reachable.
 * Keeps 100% of features (entries, rich HTML, voice notes, images, tags, stats, PIN lock) working offline!
 */
import type { Attachment, Entry, GalleryImage, Idea, SessionInfo, Settings, StatsResponse, Tag, User } from './types';

const STORE_KEY = 'velvet_journal_offline_db_v1';
const IDB_NAME = 'velvet_journal_idb';
const IDB_STORE = 'kv';
const MOOD_LABELS: Record<number, string> = { 1: 'Awful', 2: 'Low', 3: 'Okay', 4: 'Good', 5: 'Great' };

// In-memory cache backed by IndexedDB (bypasses ~5MB localStorage limit on Android!)
let memoryDb: OfflineDB | null = null;
let hydratedPromise: Promise<void> | null = null;

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(key: string): Promise<OfflineDB | null> {
  const conn = await openIdb();
  if (!conn) return null;
  return new Promise((resolve) => {
    try {
      const tx = conn.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as OfflineDB) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key: string, val: OfflineDB): Promise<void> {
  const conn = await openIdb();
  if (!conn) return;
  return new Promise((resolve) => {
    try {
      const tx = conn.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(val, key);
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
      const fromIdb = await idbGet(STORE_KEY);
      if (fromIdb) {
        memoryDb = fromIdb;
        return;
      }
      // Migrate legacy localStorage data into IndexedDB seamlessly
      try {
        const raw = localStorage.getItem(STORE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as OfflineDB;
          memoryDb = parsed;
          await idbSet(STORE_KEY, parsed);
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
  settings: Settings;
  tags: Tag[];
  entries: Array<Omit<Entry, 'tags'> & { tagIds: string[] }>;
  ideas: Idea[];
}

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
    // Best-effort lightweight mirror for quick inspection; skips silently when >5MB
    const serialized = JSON.stringify(db);
    if (serialized.length < 3_500_000) localStorage.setItem(STORE_KEY, serialized);
  } catch {
    // IndexedDB holds the full large dataset safely!
  }
}

function hydrate(db: OfflineDB, raw: OfflineDB['entries'][number]): Entry {
  return {
    ...raw,
    tags: db.tags.filter((t) => raw.tagIds.includes(t.id)),
  };
}

async function sha256(str: string): Promise<string> {
  if (crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`vj:${str}`));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `fb:${str}`;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new Error('File read error'));
    fr.readAsDataURL(file);
  });
}

export const offlineApi = {
  me: async () => {
    await ensureHydrated();
    const db = load();
    return { user: { ...db.user }, settings: { ...db.settings }, sessionId: 'offline-local', activeSessions: 1 };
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
    db.pinHash = await sha256(pin);
    db.user.pinEnabled = true;
    db.user.isLocked = false;
    save(db);
    return { user: db.user };
  },
  disablePin: async (pin?: string) => {
    const db = load();
    if (db.pinHash) {
      if (!pin || (await sha256(pin)) !== db.pinHash) {
        throw new Error('Incorrect PIN.');
      }
    }
    db.pinHash = null;
    db.user.pinEnabled = false;
    db.user.isLocked = false;
    save(db);
    return { user: db.user };
  },
  verifyPin: async (pin: string) => {
    const db = load();
    if (db.pinHash && (await sha256(pin)) !== db.pinHash) {
      throw new Error('Incorrect PIN code.');
    }
    db.user.isLocked = false;
    save(db);
    return { ok: true, settings: db.settings };
  },
  lockSession: async () => {
    const db = load();
    db.user.isLocked = true;
    save(db);
    return { ok: true, isLocked: true };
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
    let list = db.entries.filter((e) => (isDel ? Boolean(e.deletedAt) : !e.deletedAt));
    if (params.search) {
      const q = String(params.search).toLowerCase();
      list = list.filter((e) => e.title.toLowerCase().includes(q) || e.body.toLowerCase().includes(q));
    }
    if (params.tagId) list = list.filter((e) => e.tagIds.includes(String(params.tagId)));
    if (params.date) list = list.filter((e) => e.entryDate.slice(0, 10) === String(params.date));
    list.sort((a, b) => {
      if (isDel) return (b.deletedAt || '').localeCompare(a.deletedAt || '');
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      if (params.order === 'oldest') return a.entryDate.localeCompare(b.entryDate);
      if (params.order === 'updated') return b.updatedAt.localeCompare(a.updatedAt);
      return b.entryDate.localeCompare(a.entryDate);
    });
    return { entries: list.map((e) => hydrate(db, e)) };
  },
  getOnThisDay: async (more = false) => {
    const db = load();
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
      const k = e.entryDate.slice(0, 10);
      if (k.slice(5, 10) === mmdd) {
        const diff = now.getFullYear() - Number(k.slice(0, 4));
        if (diff >= 1) out.push({ ...hydrate(db, e), reason: `${diff} year${diff === 1 ? '' : 's'} ago` });
      } else if (more && k === oneMK) {
        out.push({ ...hydrate(db, e), reason: '1 month ago' });
      } else if (more && k === sixMK) {
        out.push({ ...hydrate(db, e), reason: '6 months ago' });
      }
    }
    return { entries: out };
  },
  createEntry: async (payload: { title?: string; body?: string; bodyHtml?: string; mood?: number | null; entryDate?: string; tagIds?: string[] }) => {
    const db = load();
    const now = new Date();
    const iso = payload.entryDate ? (payload.entryDate.length === 10 ? `${payload.entryDate}T${localIso(now).slice(11)}` : payload.entryDate.slice(0, 19)) : localIso(now);
    const rawHtml = payload.bodyHtml || (payload.body ? `<div>${payload.body}</div>` : '');
    const entry = {
      id: uid(),
      title: payload.title || '',
      body: payload.body ?? stripHtml(rawHtml),
      bodyHtml: rawHtml,
      mood: payload.mood ?? null,
      entryDate: iso,
      isPinned: false,
      isFavorite: false,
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
    const target = db.entries.find((e) => e.id === id);
    if (!target) throw new Error('Entry not found');
    if (payload.title !== undefined) target.title = payload.title;
    if (payload.bodyHtml !== undefined) {
      target.bodyHtml = payload.bodyHtml;
      target.body = payload.body ?? stripHtml(payload.bodyHtml);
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
    if (permanent) {
      db.entries = db.entries.filter((e) => e.id !== id);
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
    const target = db.entries.find((e) => e.id === id);
    if (!target) throw new Error('Entry not found');
    target.deletedAt = null;
    save(db);
    return { ok: true, entry: hydrate(db, target) };
  },
  emptyTrash: async () => {
    const db = load();
    const before = db.entries.length;
    db.entries = db.entries.filter((e) => !e.deletedAt);
    save(db);
    return { ok: true, deletedCount: before - db.entries.length };
  },
  uploadAttachments: async (entryId: string, files: File[]) => {
    const db = load();
    const target = db.entries.find((e) => e.id === entryId);
    if (!target) throw new Error('Entry not found');
    const created: Attachment[] = [];
    for (const f of files) {
      const url = await fileToDataUrl(f);
      const att: Attachment = {
        id: uid(),
        entryId,
        url,
        filename: f.name,
        originalName: f.name,
        mimeType: f.type,
        kind: f.type.startsWith('audio/') ? 'audio' : 'image',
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
    for (const e of db.entries) {
      e.attachments = e.attachments.filter((a) => a.id !== id);
    }
    save(db);
    return { ok: true };
  },
  getGallery: async (): Promise<{ images: GalleryImage[] }> => {
    const db = load();
    const images: GalleryImage[] = [];
    for (const e of db.entries.filter((x) => !x.deletedAt)) {
      for (const a of e.attachments.filter((x) => !x.mimeType.startsWith('audio/'))) {
        images.push({
          id: a.id,
          entryId: e.id,
          url: a.url,
          originalName: a.originalName,
          mimeType: a.mimeType,
          size: a.size,
          createdAt: a.createdAt,
          entryTitle: e.title,
          entryDate: e.entryDate,
          mood: e.mood,
        });
      }
    }
    return { images };
  },
  getTags: async () => {
    const db = load();
    const active = db.entries.filter((e) => !e.deletedAt);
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
    const active = db.entries.filter((e) => !e.deletedAt);
    const dayMap = new Map<string, { count: number; sum: number; mCnt: number }>();
    for (const e of active) {
      const k = e.entryDate.slice(0, 10);
      const prev = dayMap.get(k) || { count: 0, sum: 0, mCnt: 0 };
      prev.count += 1;
      if (e.mood !== null) {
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
    const pDays = new Set(pRows.map((e) => e.entryDate.slice(0, 10))).size;
    const totalDays = p === 'month' ? new Date(params.year, params.month, 0).getDate() : p === 'year' ? 365 : Math.max(1, dayMap.size);

    const moodCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let mTotal = 0;
    let mSum = 0;
    for (const e of pRows) {
      if (e.mood !== null) {
        moodCounts[e.mood] = (moodCounts[e.mood] || 0) + 1;
        mTotal += 1;
        mSum += e.mood;
      }
    }
    const avg = mTotal ? Number((mSum / mTotal).toFixed(2)) : null;
    const avgR = avg !== null ? Math.min(5, Math.max(1, Math.round(avg))) : null;

    const tagBreakdown = db.tags
      .map((t) => ({ id: t.id, name: t.name, color: t.color, count: pRows.filter((e) => e.tagIds.includes(t.id)).length }))
      .filter((t) => t.count > 0);

    const trendMap = new Map<string, { sum: number; count: number }>();
    for (const e of pRows) {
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
          ? e.bodyHtml.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
          : fmt === 'journey'
          ? String(e.text || '').replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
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
        bodyHtml: rawHtml || plain.split('\n').map((l) => (l ? `<div>${l}</div>` : '<div><br></div>')).join(''),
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
    const rawSize = (localStorage.getItem(STORE_KEY) || '').length;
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
    return new Blob([JSON.stringify({ app: 'Velvet Journal', version: 2, exportedAt: new Date().toISOString(), settings: db.settings, tags: db.tags, entries: db.entries }, null, 2)], { type: 'application/json' });
  },
  exportTxtBlob: () => {
    const db = load();
    const text = db.entries.filter((e) => !e.deletedAt).map((e) => `${e.entryDate}\n${e.title}\n\n${e.body}\n\n---\n`).join('\n');
    return new Blob([`Velvet Journal Export\n\n${text}`], { type: 'text/plain' });
  },
};
