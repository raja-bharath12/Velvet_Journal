import { offlineApi } from './offlineStore';
import type {
  Attachment,
  AuditLog,
  DayLockStatus,
  Entry,
  EntryLockStatus,
  GeocodeCity,
  HistoricalEvent,
  Idea,
  MailStatus,
  SessionInfo,
  Settings,
  StatsResponse,
  StorageStats,
  Tag,
  User,
  WeatherInfo,
  WebAuthnCredentialInfo,
} from './types';

let useOffline = false;
let onLockedHandler: (() => void) | null = null;

export function setOnLockedHandler(fn: (() => void) | null) {
  onLockedHandler = fn;
}

export function isOfflineMode(): boolean {
  return useOffline;
}

function getApiBase(): string {
  const custom = localStorage.getItem('vj_server_url');
  if (custom && custom.trim()) return custom.trim().replace(/\/+$/, '');
  return '';
}

function getLocalTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${getApiBase()}${url}`, {
    credentials: 'include',
    ...init,
    headers: {
      'X-Local-Today': getLocalTodayKey(),
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    let data: { error?: string; locked?: boolean; dayLocked?: boolean; entryLocked?: boolean; pastEditLocked?: boolean } | null = null;
    try {
      data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      // ignore non-json error body
    }
    if (res.status === 423 && onLockedHandler && !data?.dayLocked && !data?.entryLocked && !data?.pastEditLocked) {
      onLockedHandler();
    }
    throw new Error(msg);
  }
  return res.json();
}

const isCapacitorNative = () =>
  typeof window !== 'undefined' &&
  (window.location.protocol === 'capacitor:' ||
    window.location.protocol === 'file:' ||
    localStorage.getItem('vj_force_offline') === '1');

export const api = {
  me: async () => {
    if (isCapacitorNative() && !localStorage.getItem('vj_server_url')) {
      useOffline = true;
      return offlineApi.me();
    }
    try {
      const data = await request<{
        user: User | null;
        settings: Settings | null;
        sessionId: string | null;
        activeSessions?: number;
        allowGuestMode?: boolean;
      }>('/api/me');
      useOffline = false;
      return data;
    } catch {
      // Graceful fallback to offline local storage (Android APK / offline browser)
      useOffline = true;
      return offlineApi.me();
    }
  },

  continueGuest: () =>
    useOffline
      ? offlineApi.continueGuest()
      : request<{ user: User; settings: Settings; sessionId: string; activeSessions: number }>('/api/auth/guest', { method: 'POST' }),

  register: (payload: { email: string; password: string; name?: string }) =>
    useOffline
      ? offlineApi.register()
      : request<{ user: User; settings: Settings; sessionId: string; activeSessions: number }>('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),

  login: (payload: { email: string; password: string }) =>
    useOffline
      ? offlineApi.login()
      : request<{ user: User; settings: Settings; sessionId: string; activeSessions: number }>('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),

  logout: () => (useOffline ? offlineApi.logout() : request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' })),

  updateProfile: (payload: Partial<Pick<User, 'name' | 'gender' | 'age' | 'avatarColor' | 'webauthnEnabled'>>) =>
    useOffline ? offlineApi.updateProfile(payload) : request<{ user: User }>('/api/profile', { method: 'PATCH', body: JSON.stringify(payload) }),

  uploadAvatar: (file: File) => {
    if (useOffline) return offlineApi.uploadAvatar(file);
    const fd = new FormData();
    fd.append('avatar', file);
    return request<{ user: User }>('/api/profile/avatar', { method: 'POST', body: fd });
  },

  removeAvatar: () => (useOffline ? offlineApi.removeAvatar() : request<{ user: User }>('/api/profile/avatar', { method: 'DELETE' })),

  firebaseLogin: (idToken: string) =>
    useOffline
      ? offlineApi.login()
      : request<{ user: User; settings: Settings | null; sessionId: string; activeSessions: number }>('/api/auth/firebase', {
          method: 'POST',
          body: JSON.stringify({ idToken }),
        }),

  firebaseLink: (idToken: string) =>
    useOffline
      ? offlineApi.linkGoogle()
      : request<{ user: User }>('/api/auth/firebase/link', {
          method: 'POST',
          body: JSON.stringify({ idToken }),
        }),

  unlinkGoogle: () => (useOffline ? offlineApi.unlinkGoogle() : request<{ user: User }>('/api/profile/unlink-google', { method: 'POST' })),

  deleteAccount: (pin?: string, currentPassword?: string, confirmDelete?: string) =>
    useOffline
      ? offlineApi.deleteAccount()
      : request<{ ok: boolean }>('/api/profile', {
          method: 'DELETE',
          body: JSON.stringify({
            pin: pin || '',
            currentPassword: currentPassword || '',
            confirmDelete: confirmDelete || '',
          }),
        }),

  getSessions: () => (useOffline ? offlineApi.getSessions() : request<{ sessions: SessionInfo[] }>('/api/sessions')),

  revokeSession: (id: string) =>
    useOffline ? offlineApi.revokeSession() : request<{ ok: boolean; activeSessions: number; signedOutCurrent: boolean }>(`/api/sessions/${id}`, { method: 'DELETE' }),

  changePassword: (currentPassword: string, newPassword: string) =>
    useOffline
      ? Promise.reject(new Error('Password changes apply to server email accounts.'))
      : request<{ ok: boolean }>('/api/security/password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        }),

  getAuditLogs: () =>
    useOffline
      ? Promise.resolve<{ logs: AuditLog[] }>({ logs: [] })
      : request<{ logs: AuditLog[] }>('/api/security/audit'),

  setPin: (pin: string, currentPin?: string) =>
    useOffline
      ? offlineApi.setPin(pin)
      : request<{ user: User }>('/api/security/pin', {
          method: 'POST',
          body: JSON.stringify({ pin, currentPin: currentPin || '' }),
        }),

  disablePin: (pin?: string) =>
    useOffline ? offlineApi.disablePin(pin) : request<{ user: User }>('/api/security/pin/disable', { method: 'POST', body: JSON.stringify({ pin: pin || '' }) }),

  verifyPin: (pin: string) =>
    useOffline
      ? offlineApi.verifyPin(pin)
      : request<{ ok: boolean; settings?: Settings }>('/api/security/pin/verify', {
          method: 'POST',
          body: JSON.stringify({ pin }),
        }),

  lockSession: () => (useOffline ? offlineApi.lockSession() : request<{ ok: boolean; isLocked: boolean }>('/api/security/lock', { method: 'POST' })),

  unlockWebAuthn: () =>
    useOffline ? offlineApi.unlockWebAuthn() : request<{ ok: boolean; isLocked: boolean }>('/api/security/unlock', { method: 'POST', body: JSON.stringify({ viaWebAuthn: true }) }),

  getWebAuthnCredentials: () =>
    useOffline
      ? Promise.resolve<{ credentials: WebAuthnCredentialInfo[] }>({ credentials: [] })
      : request<{ credentials: WebAuthnCredentialInfo[] }>('/api/security/webauthn/credentials'),

  deleteWebAuthnCredential: (id: string) =>
    useOffline
      ? Promise.reject(new Error('Biometric unlock requires the online server.'))
      : request<{ ok: boolean; user: User }>(`/api/security/webauthn/credentials/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        }),

  webauthnRegisterOptions: () =>
    useOffline
      ? Promise.reject(new Error('Fingerprint / face unlock requires the online server (HTTPS).'))
      : request<{
          options: {
            challenge: string;
            rp: { name: string; id: string };
            user: { id: string; name: string; displayName: string };
            pubKeyCredParams: Array<{ alg: number; type: 'public-key' }>;
            timeout: number;
            attestation: string;
            hints?: string[];
            excludeCredentials: Array<{ id: string; type: 'public-key'; transports?: string[] }>;
            authenticatorSelection: {
              authenticatorAttachment: string;
              residentKey: string;
              userVerification: string;
            };
          };
        }>('/api/security/webauthn/register/options', { method: 'POST' }),

  webauthnRegisterVerify: (credential: Record<string, unknown>, label?: string) =>
    request<{ ok: boolean; user: User }>('/api/security/webauthn/register/verify', {
      method: 'POST',
      body: JSON.stringify({ credential, label }),
    }),

  webauthnUnlockOptions: () =>
    useOffline
      ? Promise.reject(new Error('Use your 4-digit PIN code to unlock in offline mode.'))
      : request<{
          options: {
            challenge: string;
            rpId: string;
            timeout: number;
            userVerification: string;
            hints?: string[];
            allowCredentials: Array<{ id: string; type: 'public-key'; transports?: string[] }>;
          };
        }>('/api/security/webauthn/unlock/options', { method: 'POST' }),

  webauthnUnlockVerify: (credential: Record<string, unknown>) =>
    request<{ ok: boolean; isLocked: boolean; settings?: Settings }>('/api/security/webauthn/unlock/verify', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    }),

  getMailStatus: async (): Promise<MailStatus> => {
    if (useOffline) return { configured: false, provider: 'none', missingKeys: ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'] };
    return request<MailStatus>('/api/security/mail-status');
  },

  getEntryLockStatus: async (): Promise<EntryLockStatus> =>
    useOffline ? offlineApi.getEntryLockStatus() : request<EntryLockStatus>('/api/security/entry-lock'),

  setEntryLockPassword: (newPassword: string, currentPassword = '') =>
    useOffline
      ? offlineApi.setEntryLockPassword(newPassword, currentPassword)
      : request<{ ok: boolean; user: User }>('/api/security/entry-lock/password', {
          method: 'POST',
          body: JSON.stringify({ newPassword, currentPassword }),
        }),

  toggleEntryLock: (entryId: string, locked: boolean, password = '') =>
    useOffline
      ? offlineApi.toggleEntryLock(entryId, locked, password)
      : request<{ ok: boolean; user: User }>('/api/security/entry-lock/toggle', {
          method: 'POST',
          body: JSON.stringify({ entryId, locked, password }),
        }),

  unlockEntry: (payload: { entryId?: string; unlockAll?: boolean; password: string }) =>
    useOffline
      ? offlineApi.unlockEntry(payload)
      : request<{ ok: boolean; user: User }>('/api/security/entry-lock/unlock', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  relockEntries: (entryId?: string) =>
    useOffline
      ? offlineApi.relockEntries(entryId)
      : request<{ ok: boolean; user: User }>('/api/security/entry-lock/relock', {
          method: 'POST',
          body: JSON.stringify(entryId ? { entryId } : {}),
        }),

  forgotEntryLockPassword: () =>
    useOffline
      ? Promise.reject(new Error('Email recovery requires the online server.'))
      : request<{ ok: boolean; maskedEmail: string; expiresInSec: number }>('/api/security/entry-lock/forgot', {
          method: 'POST',
        }),

  resetEntryLockPassword: (code: string, newPassword: string) =>
    useOffline
      ? Promise.reject(new Error('Email recovery requires the online server.'))
      : request<{ ok: boolean; user: User }>('/api/security/entry-lock/reset', {
          method: 'POST',
          body: JSON.stringify({ code, newPassword }),
        }),

  getDayLockStatus: async (): Promise<DayLockStatus> => {
    if (useOffline) {
      const st = await offlineApi.getEntryLockStatus();
      return {
        hasPassword: st.hasPassword,
        lockedDates: [],
        unlockedDates: [],
        lockedEntryIds: st.lockedEntryIds,
        unlockedEntryIds: st.unlockedEntryIds,
        mail: st.mail,
        recoveryEmail: st.recoveryEmail,
        hasRecoveryEmail: st.hasRecoveryEmail,
      };
    }
    return request<DayLockStatus>('/api/security/entry-lock').then((st) => ({
      hasPassword: st.hasPassword,
      lockedDates: [],
      unlockedDates: [],
      lockedEntryIds: st.lockedEntryIds,
      unlockedEntryIds: st.unlockedEntryIds,
      mail: st.mail,
      recoveryEmail: st.recoveryEmail,
      hasRecoveryEmail: st.hasRecoveryEmail,
    }));
  },

  setDayLockPassword: (newPassword: string, currentPassword = '') =>
    useOffline
      ? offlineApi.setEntryLockPassword(newPassword, currentPassword)
      : request<{ ok: boolean; user: User }>('/api/security/entry-lock/password', {
          method: 'POST',
          body: JSON.stringify({ newPassword, currentPassword }),
        }),

  toggleDayLock: (date: string, locked: boolean, password = '') =>
    useOffline
      ? Promise.reject(new Error('Locks are now per-entry instead of per-day.'))
      : request<{ ok: boolean; user: User }>('/api/security/day-lock/toggle', {
          method: 'POST',
          body: JSON.stringify({ date, locked, password }),
        }),

  unlockDay: (payload: { date?: string; unlockAll?: boolean; password: string }) =>
    useOffline
      ? offlineApi.unlockEntry({ unlockAll: payload.unlockAll, password: payload.password })
      : request<{ ok: boolean; user: User }>('/api/security/day-lock/unlock', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  relockDays: () =>
    useOffline
      ? offlineApi.relockEntries()
      : request<{ ok: boolean; user: User }>('/api/security/entry-lock/relock', {
          method: 'POST',
          body: JSON.stringify({}),
        }),

  forgotDayLockPassword: () =>
    useOffline
      ? Promise.reject(new Error('Email recovery requires the online server.'))
      : request<{ ok: boolean; maskedEmail: string; expiresInSec: number }>('/api/security/entry-lock/forgot', {
          method: 'POST',
        }),

  resetDayLockPassword: (code: string, newPassword: string) =>
    useOffline
      ? Promise.reject(new Error('Email recovery requires the online server.'))
      : request<{ ok: boolean; user: User }>('/api/security/entry-lock/reset', {
          method: 'POST',
          body: JSON.stringify({ code, newPassword }),
        }),

  setPastEditPassword: (newPassword: string, currentPassword = '') =>
    useOffline
      ? Promise.reject(new Error('Past-date edit lock requires the online server.'))
      : request<{ ok: boolean; user: User }>('/api/security/past-edit/password', {
          method: 'POST',
          body: JSON.stringify({ newPassword, currentPassword }),
        }),

  disablePastEditLock: (currentPassword: string) =>
    useOffline
      ? Promise.reject(new Error('Past-date edit lock requires the online server.'))
      : request<{ ok: boolean; user: User }>('/api/security/past-edit/disable', {
          method: 'POST',
          body: JSON.stringify({ currentPassword }),
        }),

  unlockPastEdit: (password: string) =>
    useOffline
      ? Promise.reject(new Error('Past-date edit lock requires the online server.'))
      : request<{ ok: boolean; user: User }>('/api/security/past-edit/unlock', {
          method: 'POST',
          body: JSON.stringify({ password }),
        }),

  relockPastEdit: () =>
    useOffline
      ? Promise.reject(new Error('Past-date edit lock requires the online server.'))
      : request<{ ok: boolean; user: User }>('/api/security/past-edit/relock', {
          method: 'POST',
        }),

  forgotPastEditPassword: () =>
    useOffline
      ? Promise.reject(new Error('Email recovery requires the online server.'))
      : request<{ ok: boolean; maskedEmail: string; expiresInSec: number }>('/api/security/past-edit/forgot', {
          method: 'POST',
        }),

  resetPastEditPassword: (code: string, newPassword: string) =>
    useOffline
      ? Promise.reject(new Error('Email recovery requires the online server.'))
      : request<{ ok: boolean; user: User }>('/api/security/past-edit/reset', {
          method: 'POST',
          body: JSON.stringify({ code, newPassword }),
        }),

  lockAllNow: (reason = 'manual', keepalive = false) => {
    if (useOffline) return offlineApi.lockAllNow();
    return fetch(`${getApiBase()}/api/security/lock-all`, {
      method: 'POST',
      credentials: 'include',
      keepalive,
      headers: {
        'Content-Type': 'application/json',
        'X-Local-Today': getLocalTodayKey(),
      },
      body: JSON.stringify({ reason }),
    }).then(async (res) => {
      if (!res.ok) throw new Error(`Lock failed (${res.status})`);
      return (await res.json()) as { ok: boolean; user: User | null };
    });
  },

  updateSettings: (payload: Partial<Settings>) =>
    useOffline ? offlineApi.updateSettings(payload) : request<{ settings: Settings }>('/api/settings', { method: 'PATCH', body: JSON.stringify(payload) }),

  resetFormatting: () =>
    useOffline ? offlineApi.resetFormatting() : request<{ settings: Settings }>('/api/settings/reset-formatting', { method: 'POST' }),

  getEntries: (params: Record<string, string | number | boolean | undefined> = {}) => {
    if (useOffline) return offlineApi.getEntries(params);
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '' && v !== false) {
        qs.set(k, String(v === true ? '1' : v));
      }
    }
    const q = qs.toString();
    return request<{ entries: Entry[] }>(`/api/entries${q ? `?${q}` : ''}`);
  },

  getOnThisDay: (more: boolean, today?: string) =>
    useOffline
      ? offlineApi.getOnThisDay(more)
      : request<{ entries: Entry[] }>(
          `/api/entries/on-this-day?more=${more ? '1' : '0'}${today ? `&today=${encodeURIComponent(today)}` : ''}`
        ),

  createEntry: (payload: { title?: string; body?: string; bodyHtml?: string; mood?: number | null; entryDate?: string; tagIds?: string[]; isFavorite?: boolean }) =>
    useOffline ? offlineApi.createEntry(payload) : request<{ entry: Entry }>('/api/entries', { method: 'POST', body: JSON.stringify(payload) }),

  duplicateEntry: (id: string) =>
    useOffline ? offlineApi.duplicateEntry(id) : request<{ entry: Entry }>(`/api/entries/${id}/duplicate`, { method: 'POST' }),

  updateEntry: (
    id: string,
    payload: Partial<{ title: string; body: string; bodyHtml: string; mood: number | null; weather: WeatherInfo | null; entryDate: string; isPinned: boolean; isFavorite: boolean; tagIds: string[] }>
  ) =>
    useOffline ? offlineApi.updateEntry(id, payload) : request<{ entry: Entry }>(`/api/entries/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  deleteEntry: (id: string, permanent = false) =>
    useOffline ? offlineApi.deleteEntry(id, permanent) : request<{ ok: boolean; permanent?: boolean; entry?: Entry }>(`/api/entries/${id}${permanent ? '?permanent=true' : ''}`, { method: 'DELETE' }),

  restoreEntry: (id: string) =>
    useOffline ? offlineApi.restoreEntry(id) : request<{ ok: boolean; entry: Entry }>(`/api/entries/${id}/restore`, { method: 'POST' }),

  bulkRestoreEntries: (ids: string[]) =>
    useOffline
      ? offlineApi.bulkRestoreEntries(ids)
      : request<{ ok: boolean; restoredCount: number; skippedLocked: number; skippedPastLocked?: number }>('/api/entries/bulk-restore', {
          method: 'POST',
          body: JSON.stringify({ ids }),
        }),

  bulkDeleteEntries: (ids: string[]) =>
    useOffline
      ? offlineApi.bulkDeleteEntries(ids)
      : request<{ ok: boolean; deletedCount: number; skippedLocked: number; skippedPastLocked?: number }>('/api/entries/bulk-delete', {
          method: 'POST',
          body: JSON.stringify({ ids }),
        }),

  emptyTrash: () =>
    useOffline
      ? offlineApi.emptyTrash()
      : request<{ ok: boolean; deletedCount: number; skippedLocked?: number; skippedPastLocked?: number }>('/api/entries/empty-trash', { method: 'POST' }),

  uploadAttachments: (entryId: string, files: File[]) => {
    if (useOffline) return offlineApi.uploadAttachments(entryId, files);
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    return request<{ attachments: Attachment[] }>(`/api/entries/${entryId}/attachments`, { method: 'POST', body: fd });
  },

  deleteAttachment: (id: string) => (useOffline ? offlineApi.deleteAttachment(id) : request<{ ok: boolean }>(`/api/attachments/${id}`, { method: 'DELETE' })),

  getTags: () => (useOffline ? offlineApi.getTags() : request<{ tags: Tag[] }>('/api/tags')),

  createTag: (payload: { name: string; color: string }) =>
    useOffline ? offlineApi.createTag(payload) : request<{ tag: Tag }>('/api/tags', { method: 'POST', body: JSON.stringify(payload) }),

  updateTag: (id: string, payload: Partial<{ name: string; color: string }>) =>
    useOffline ? offlineApi.updateTag(id, payload) : request<{ tag: Tag }>(`/api/tags/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  deleteTag: (id: string) => (useOffline ? offlineApi.deleteTag(id) : request<{ ok: boolean }>(`/api/tags/${id}`, { method: 'DELETE' })),

  getStats: (params: { period: 'month' | 'year' | 'all'; year: number; month: number; today?: string }) =>
    useOffline
      ? offlineApi.getStats(params)
      : request<StatsResponse>(
          `/api/stats?period=${params.period}&year=${params.year}&month=${params.month}${params.today ? `&today=${encodeURIComponent(params.today)}` : ''}`
        ),

  importFile: (format: 'json' | 'zip' | 'journey' | 'dayone', file: File) => {
    if (useOffline) return offlineApi.importFile(format, file);
    const fd = new FormData();
    fd.append('file', file);
    return request<{ ok: boolean; importedEntries: number; importedMedia?: number }>(`/api/import/${format}`, { method: 'POST', body: fd });
  },

  getIdeas: () => (useOffline ? offlineApi.getIdeas() : request<{ ideas: Idea[] }>('/api/ideas')),

  createIdea: (payload: { message: string; category?: string; rating?: number }) =>
    useOffline ? offlineApi.createIdea(payload) : request<{ idea: Idea }>('/api/ideas', { method: 'POST', body: JSON.stringify(payload) }),

  getDiaryPagesForPdfExport: (password: string) =>
    useOffline
      ? offlineApi.exportAllEntriesWithPassword(password)
      : request<{ entries: Entry[] }>('/api/export/diary-pages', {
          method: 'POST',
          body: JSON.stringify({ password }),
        }),

  downloadExport: async (format: 'txt' | 'json' | 'zip') => {
    if (useOffline) {
      if (format === 'zip') throw new Error('ZIP export requires the PC server. Use JSON or TXT in offline mode.');
      const blob = format === 'txt' ? offlineApi.exportTxtBlob() : offlineApi.exportJsonBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = format === 'txt' ? 'velvet-journal-export.txt' : 'velvet-journal-backup.json';
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    const res = await fetch(`${getApiBase()}/api/export/${format}`, { credentials: 'include' });
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      format === 'txt'
        ? 'velvet-journal-export.txt'
        : format === 'json'
        ? 'velvet-journal-backup.json'
        : 'velvet-journal-backup.zip';
    a.click();
    URL.revokeObjectURL(url);
  },

  searchCities: async (q: string): Promise<{ results: GeocodeCity[] }> => {
    if (q.trim().length < 2) return { results: [] };
    if (useOffline) {
      const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`);
      const d = await r.json();
      return {
        results: (d.results || []).map((it: Record<string, unknown>) => ({
          name: String(it.name || ''),
          admin1: String(it.admin1 || ''),
          country: String(it.country || ''),
          lat: Number(it.latitude),
          lon: Number(it.longitude),
          label: [it.name, it.admin1, it.country].filter(Boolean).join(', '),
        })),
      };
    }
    return request<{ results: GeocodeCity[] }>(`/api/world/geocode?q=${encodeURIComponent(q)}`);
  },

  getLiveWeather: async (opts: { lat?: number; lon?: number; city?: string }): Promise<{ weather: WeatherInfo }> => {
    if (useOffline) {
      let lat = opts.lat;
      let lon = opts.lon;
      let city = opts.city || '';
      if ((lat === undefined || lon === undefined) && city) {
        const g = await api.searchCities(city);
        if (!g.results[0]) throw new Error(`City "${city}" not found`);
        lat = g.results[0].lat;
        lon = g.results[0].lon;
        city = g.results[0].name;
      }
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&timezone=auto`);
      const d = await r.json();
      const c = d.current || {};
      const code = Number(c.weather_code ?? 0);
      const label = code === 0 ? 'Clear sky' : code < 4 ? 'Partly cloudy' : code < 60 ? 'Cloudy/Fog' : code < 70 ? 'Rain' : 'Storm/Snow';
      const icon = code === 0 ? '☀️' : code < 4 ? '⛅' : code < 60 ? '☁️' : code < 70 ? '🌧️' : '⛈️';
      return {
        weather: {
          tempC: Math.round(Number(c.temperature_2m ?? 0) * 10) / 10,
          humidity: Math.round(Number(c.relative_humidity_2m ?? 0)),
          windKmh: Math.round(Number(c.wind_speed_10m ?? 0) * 10) / 10,
          label,
          icon,
          city: city || `${Number(lat).toFixed(2)}, ${Number(lon).toFixed(2)}`,
          source: 'Open-Meteo',
        },
      };
    }
    const qs = new URLSearchParams();
    if (opts.lat !== undefined && opts.lon !== undefined) {
      qs.set('lat', String(opts.lat));
      qs.set('lon', String(opts.lon));
    }
    if (opts.city) qs.set('city', opts.city);
    return request<{ weather: WeatherInfo }>(`/api/world/weather?${qs.toString()}`);
  },

  getWorldHistory: async (month?: number, day?: number): Promise<{ events: HistoricalEvent[]; source: string }> => {
    const now = new Date();
    const m = month || now.getMonth() + 1;
    const d = day || now.getDate();
    if (useOffline) {
      const mm = String(m).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      const r = await fetch(`https://en.wikipedia.org/api/rest_v1/feed/onthisday/selected/${mm}/${dd}`);
      const data = await r.json();
      return {
        source: 'Wikipedia',
        events: (data.selected || []).slice(0, 12).map((ev: { year: number; text: string; pages?: Array<{ title?: string; content_urls?: { desktop?: { page?: string } } }> }) => ({
          year: Number(ev.year),
          text: String(ev.text || ''),
          title: ev.pages?.[0]?.title || '',
          url: ev.pages?.[0]?.content_urls?.desktop?.page || '',
        })),
      };
    }
    return request<{ events: HistoricalEvent[]; source: string }>(`/api/world/on-this-day?month=${m}&day=${d}`);
  },

  getStorageStats: async (): Promise<StorageStats> => {
    if (useOffline) return offlineApi.getStorageStats();
    return request<StorageStats>('/api/world/storage');
  },

  clearAllData: async () => {
    if (useOffline) return offlineApi.clearAllData();
    return request<{ ok: boolean }>('/api/world/clear-all', { method: 'POST' });
  },
};
