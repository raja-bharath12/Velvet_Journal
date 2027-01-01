/**
 * Encrypted Google Drive (appDataFolder) Sync Engine for Velvet Journal
 *
 * - Stores ONLY AES-256-GCM encrypted `.enc` blobs + wrapped `vault-header.json`
 *   inside the user's hidden Google Drive `appDataFolder` (`drive.appdata` scope).
 * - Uses monthly entry shards (`entries-YYYY-MM.enc`) and immutable compressed media
 *   (`media-<id>.enc` + `media-<id>.thumb.enc`) for fast delta syncs.
 * - Keeps decrypted Master Key and short-lived Google access token STRICTLY in memory
 *   and wipes them immediately on lock.
 * - On multi-device offline edit conflicts, keeps the newer entry AND saves a
 *   `(Conflict copy)` duplicate so diary memories are never silently overwritten.
 */
import { api, isOfflineMode } from './api';
import {
  clearFirebaseDriveToken,
  getCurrentFirebaseUser,
  getFirebaseDriveAccessToken,
  signInWithGoogleForDrive,
  signOutFirebase,
} from './firebase';
import { prepareMediaForVault } from './imageCompress';
import type { DriveSyncState, Entry, Settings, Tag } from './types';
import {
  createVault,
  decryptBytes,
  decryptJson,
  encryptBytes,
  encryptJson,
  rewrapVaultPassword,
  sha256Hex,
  unlockVaultWithPassword,
  unlockVaultWithRecoveryKey,
  wipeBytes,
  type VaultHeader,
} from './vaultCrypto';

const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

const HEADER_FILE = 'vault-header.json';
const MANIFEST_FILE = 'manifest.enc';
const SETTINGS_FILE = 'settings.enc';
const TAGS_FILE = 'tags.enc';

const SYNC_IDB_NAME = 'velvet_journal_drive_meta_v1';
const SYNC_IDB_STORE = 'kv';
const META_KEY = 'sync_meta';

interface DriveFileMeta {
  id: string;
  name: string;
  size?: string;
  modifiedTime?: string;
}

interface ShardManifestEntry {
  hash: string;
  updatedAt: string;
  entryCount: number;
}

interface MediaManifestEntry {
  fileId: string;
  thumbFileId?: string;
  mimeType: string;
  thumbMimeType?: string;
  originalName: string;
  size: number;
  entryId: string;
  createdAt: string;
}

interface VaultManifest {
  v: 1;
  updatedAt: string;
  shards: Record<string, ShardManifestEntry>;
  tagsHash?: string;
  settingsHash?: string;
  media: Record<string, MediaManifestEntry>;
}

interface LocalSyncMeta {
  lastSyncedAt: string | null;
  shardHashes: Record<string, string>;
  entryContentHashes: Record<string, string>;
  remoteToLocalId: Record<string, string>;
  localToRemoteId: Record<string, string>;
  remoteBytes: number;
}

interface StoredShardEntry {
  id: string;
  title: string;
  body: string;
  bodyHtml?: string;
  mood: number | null;
  weather?: Entry['weather'];
  entryDate: string;
  isPinned: boolean;
  isFavorite: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  tagNames: string[];
  attachmentIds: string[];
}

// ---------------------------------------------------------------------------
// In-memory sensitive state (wiped on lock/pagehide)
// ---------------------------------------------------------------------------
let accessToken: string | null = null;
let accessTokenExpiresAt = 0;
let masterKey: CryptoKey | null = null;
let rawMasterKey: Uint8Array<ArrayBuffer> | null = null;
let cachedHeader: VaultHeader | null = null;
let cachedHeaderFileId: string | null = null;
let driveEmail: string | null = null;
let syncDebounceTimer: number | null = null;
let activeSyncPromise: Promise<SyncSummary> | null = null;

let currentState: DriveSyncState = {
  phase: 'disconnected',
  lastSyncedAt: null,
  pendingShards: 0,
  pendingMedia: 0,
  remoteBytes: 0,
  message: null,
  email: null,
};

const listeners = new Set<(s: DriveSyncState) => void>();

function emitState(patch: Partial<DriveSyncState>) {
  currentState = { ...currentState, ...patch };
  for (const fn of listeners) {
    try {
      fn(currentState);
    } catch {
      // ignore listener error
    }
  }
}

export function subscribeDriveSync(fn: (s: DriveSyncState) => void): () => void {
  listeners.add(fn);
  fn(currentState);
  return () => listeners.delete(fn);
}

export function getDriveSyncState(): DriveSyncState {
  return currentState;
}

export function isDriveVaultUnlocked(): boolean {
  return Boolean(masterKey);
}

// ---------------------------------------------------------------------------
// Sync metadata IndexedDB helper (never stores keys or tokens!)
// ---------------------------------------------------------------------------
function openMetaIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(SYNC_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(SYNC_IDB_STORE)) {
          req.result.createObjectStore(SYNC_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

const EMPTY_META: LocalSyncMeta = {
  lastSyncedAt: null,
  shardHashes: {},
  entryContentHashes: {},
  remoteToLocalId: {},
  localToRemoteId: {},
  remoteBytes: 0,
};

async function readMeta(): Promise<LocalSyncMeta> {
  const conn = await openMetaIdb();
  if (!conn) return { ...EMPTY_META, shardHashes: {}, entryContentHashes: {}, remoteToLocalId: {}, localToRemoteId: {} };
  return new Promise((resolve) => {
    try {
      const tx = conn.transaction(SYNC_IDB_STORE, 'readonly');
      const req = tx.objectStore(SYNC_IDB_STORE).get(META_KEY);
      req.onsuccess = () => {
        const raw = req.result as Partial<LocalSyncMeta> | undefined;
        resolve({
          lastSyncedAt: raw?.lastSyncedAt || null,
          shardHashes: raw?.shardHashes || {},
          entryContentHashes: raw?.entryContentHashes || {},
          remoteToLocalId: raw?.remoteToLocalId || {},
          localToRemoteId: raw?.localToRemoteId || {},
          remoteBytes: Number(raw?.remoteBytes || 0),
        });
      };
      req.onerror = () =>
        resolve({ ...EMPTY_META, shardHashes: {}, entryContentHashes: {}, remoteToLocalId: {}, localToRemoteId: {} });
    } catch {
      resolve({ ...EMPTY_META, shardHashes: {}, entryContentHashes: {}, remoteToLocalId: {}, localToRemoteId: {} });
    }
  });
}

async function writeMeta(meta: LocalSyncMeta): Promise<void> {
  const conn = await openMetaIdb();
  if (!conn) return;
  return new Promise((resolve) => {
    try {
      const tx = conn.transaction(SYNC_IDB_STORE, 'readwrite');
      tx.objectStore(SYNC_IDB_STORE).put(meta, META_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// ---------------------------------------------------------------------------
// Google Drive token & REST helpers (direct client → appDataFolder)
// ---------------------------------------------------------------------------
class DriveError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code = '') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function ensureAccessToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && accessToken && Date.now() < accessTokenExpiresAt - 60_000) {
    return accessToken;
  }
  if (!forceRefresh) {
    const fbTok = getFirebaseDriveAccessToken();
    if (fbTok) {
      accessToken = fbTok.accessToken;
      accessTokenExpiresAt = Date.now() + fbTok.expiresIn * 1000;
      if (fbTok.email) driveEmail = fbTok.email;
      return accessToken;
    }
  }
  const fbUser = getCurrentFirebaseUser();
  const reconnectMsg = fbUser?.email
    ? `Your 1-hour Google Drive session for ${fbUser.email} expired — click Reconnect Google Drive to continue syncing.`
    : 'Click Connect Google Drive to connect your Drive via Firebase.';
  emitState({ phase: 'reconnect_required', email: fbUser?.email || driveEmail, message: reconnectMsg });
  throw new DriveError(reconnectMsg, 401, 'reconnect_required');
}

async function driveFetch(url: string, init: RequestInit = {}, retried = false): Promise<Response> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitState({ phase: 'offline_pending', message: 'Offline — changes stay safe on device and will sync later.' });
    throw new DriveError('No internet connection.', 0, 'offline');
  }
  const token = await ensureAccessToken(retried);
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });

  if (res.status === 401 && !retried) {
    accessToken = null;
    accessTokenExpiresAt = 0;
    return driveFetch(url, init, true);
  }
  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    if (res.status === 403 && /storageQuotaExceeded/i.test(bodyText)) {
      emitState({
        phase: 'quota_full',
        message: 'Google Drive storage is full. Free space in Drive to resume syncing (local data is safe).',
      });
      throw new DriveError('Google Drive storage quota exceeded.', 403, 'storageQuotaExceeded');
    }
    if (res.status === 401) {
      emitState({ phase: 'reconnect_required', message: 'Reconnect Google Drive to resume syncing.' });
      throw new DriveError('Google Drive session expired.', 401, 'reconnect_required');
    }
    throw new DriveError(`Google Drive error (${res.status}).`, res.status);
  }
  return res;
}

async function listAppDataFiles(): Promise<Map<string, DriveFileMeta>> {
  const map = new Map<string, DriveFileMeta>();
  let pageToken = '';
  let totalBytes = 0;

  do {
    const qs = new URLSearchParams({
      spaces: 'appDataFolder',
      fields: 'nextPageToken,files(id,name,size,modifiedTime)',
      pageSize: '1000',
      ...(pageToken ? { pageToken } : {}),
    });
    const res = await driveFetch(`${DRIVE_API}?${qs.toString()}`);
    const data = (await res.json()) as { files?: DriveFileMeta[]; nextPageToken?: string };
    for (const f of data.files || []) {
      map.set(f.name, f);
      totalBytes += Number(f.size || 0);
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);

  emitState({ remoteBytes: totalBytes });
  return map;
}

async function downloadDriveBytes(fileId: string): Promise<ArrayBuffer> {
  const res = await driveFetch(`${DRIVE_API}/${encodeURIComponent(fileId)}?alt=media`);
  return res.arrayBuffer();
}

async function uploadDriveBytes(
  name: string,
  bytes: Uint8Array,
  mimeType: string,
  existingId?: string
): Promise<DriveFileMeta> {
  const bodySlice = new Uint8Array(bytes);
  if (existingId) {
    const res = await driveFetch(
      `${DRIVE_UPLOAD_API}/${encodeURIComponent(existingId)}?uploadType=media&fields=id,name,size,modifiedTime`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': mimeType },
        body: bodySlice,
      }
    );
    return (await res.json()) as DriveFileMeta;
  }

  const boundary = `vj-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  const metadata = JSON.stringify({ name, parents: ['appDataFolder'] });
  const head = new TextEncoder().encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`
  );
  const tail = new TextEncoder().encode(`\r\n--${boundary}--`);
  const merged = new Uint8Array(head.length + bodySlice.length + tail.length);
  merged.set(head, 0);
  merged.set(bodySlice, head.length);
  merged.set(tail, head.length + bodySlice.length);

  const res = await driveFetch(`${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,size,modifiedTime`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: merged,
  });
  return (await res.json()) as DriveFileMeta;
}

// ---------------------------------------------------------------------------
// Vault lifecycle (Firebase connect, init status, setup, unlock, change password, lock)
// ---------------------------------------------------------------------------
export async function connectDriveWithFirebase(opts: { forceConsent?: boolean; linkToAccount?: boolean } = {}): Promise<{
  email: string;
  idToken: string;
  phase: DriveSyncState['phase'];
}> {
  const fb = await signInWithGoogleForDrive({ forceConsent: opts.forceConsent ?? true });
  accessToken = fb.accessToken;
  accessTokenExpiresAt = Date.now() + fb.expiresIn * 1000;
  driveEmail = fb.email || null;

  if (opts.linkToAccount && !isOfflineMode()) {
    await api.firebaseLink(fb.idToken).catch(() => {});
  }

  const st = await refreshDriveStatus();
  return { email: fb.email, idToken: fb.idToken, phase: st.phase };
}

export async function refreshDriveStatus(): Promise<DriveSyncState> {
  try {
    const meta = await readMeta();
    const fbTok = getFirebaseDriveAccessToken();
    const fbUser = getCurrentFirebaseUser();

    const hasLiveToken = Boolean(fbTok || (accessToken && Date.now() < accessTokenExpiresAt - 60_000));
    const activeEmail = fbTok?.email || driveEmail || fbUser?.email || null;
    if (activeEmail) driveEmail = activeEmail;

    if (!hasLiveToken) {
      if (fbUser?.email) {
        emitState({
          phase: 'reconnect_required',
          email: fbUser.email,
          lastSyncedAt: meta.lastSyncedAt,
          remoteBytes: meta.remoteBytes,
          message: `Signed in as ${fbUser.email}. Click Reconnect Google Drive to refresh your 1-hour Drive access.`,
        });
        return currentState;
      }
      emitState({
        phase: 'disconnected',
        email: null,
        lastSyncedAt: meta.lastSyncedAt,
        remoteBytes: meta.remoteBytes,
        message: null,
      });
      return currentState;
    }

    if (masterKey) {
      emitState({ phase: 'idle', email: activeEmail, lastSyncedAt: meta.lastSyncedAt });
      return currentState;
    }

    const files = await listAppDataFiles();
    const headerMeta = files.get(HEADER_FILE);
    if (!headerMeta) {
      cachedHeader = null;
      cachedHeaderFileId = null;
      emitState({
        phase: 'needs_setup',
        email: activeEmail,
        lastSyncedAt: meta.lastSyncedAt,
        message: 'Set a strong Vault Password to enable zero-knowledge encryption on Google Drive.',
      });
      return currentState;
    }

    const buf = await downloadDriveBytes(headerMeta.id);
    cachedHeader = JSON.parse(new TextDecoder().decode(buf)) as VaultHeader;
    cachedHeaderFileId = headerMeta.id;
    emitState({
      phase: 'vault_locked',
      email: activeEmail,
      lastSyncedAt: meta.lastSyncedAt,
      message: 'Enter your Vault Password (or Recovery Key) to unlock encrypted Google Drive sync.',
    });
    return currentState;
  } catch (err) {
    if (err instanceof DriveError && (err.code === 'reconnect_required' || err.code === 'offline')) {
      return currentState;
    }
    emitState({
      phase: 'error',
      message: err instanceof Error ? err.message : 'Could not inspect Google Drive vault.',
    });
    return currentState;
  }
}

export async function setupDriveVault(password: string): Promise<{ recoveryKey: string }> {
  const { header, masterKey: mk, rawMasterKey: raw, recoveryKey } = await createVault(password);
  const headerBytes = new TextEncoder().encode(JSON.stringify(header, null, 2));
  const uploaded = await uploadDriveBytes(
    HEADER_FILE,
    headerBytes,
    'application/json',
    cachedHeaderFileId || undefined
  );
  cachedHeader = header;
  cachedHeaderFileId = uploaded.id;
  masterKey = mk;
  rawMasterKey = raw;
  emitState({
    phase: 'idle',
    email: driveEmail,
    message: 'Encrypted Google Drive vault ready. Save your Recovery Key safely!',
  });
  return { recoveryKey };
}

export async function unlockDriveVault(secret: string, useRecoveryKey = false): Promise<void> {
  if (!cachedHeader) {
    await refreshDriveStatus();
  }
  if (!cachedHeader) {
    throw new Error('No encrypted vault found on Google Drive yet. Set up a Vault Password first.');
  }
  const unlocked = useRecoveryKey
    ? await unlockVaultWithRecoveryKey(cachedHeader, secret)
    : await unlockVaultWithPassword(cachedHeader, secret);
  masterKey = unlocked.masterKey;
  rawMasterKey = unlocked.rawMasterKey;
  emitState({ phase: 'idle', email: driveEmail, message: 'Encrypted Drive vault unlocked.' });
}

export async function changeDriveVaultPassword(newPassword: string): Promise<void> {
  if (!cachedHeader || !rawMasterKey) {
    throw new Error('Unlock your Drive vault first before changing its password.');
  }
  const nextHeader = await rewrapVaultPassword(cachedHeader, rawMasterKey, newPassword);
  const bytes = new TextEncoder().encode(JSON.stringify(nextHeader, null, 2));
  const uploaded = await uploadDriveBytes(
    HEADER_FILE,
    bytes,
    'application/json',
    cachedHeaderFileId || undefined
  );
  cachedHeader = nextHeader;
  cachedHeaderFileId = uploaded.id;
  emitState({ message: 'Vault password updated (existing encrypted files did not need re-upload).' });
}

export function lockDriveVault(): void {
  if (syncDebounceTimer) {
    window.clearTimeout(syncDebounceTimer);
    syncDebounceTimer = null;
  }
  wipeBytes(rawMasterKey);
  rawMasterKey = null;
  masterKey = null;
  accessToken = null;
  accessTokenExpiresAt = 0;
  clearFirebaseDriveToken();
  if (currentState.phase !== 'disconnected' && currentState.phase !== 'needs_setup') {
    emitState({
      phase: 'vault_locked',
      message: 'Encrypted Drive vault locked.',
    });
  }
}

export async function disconnectDriveVault(): Promise<void> {
  lockDriveVault();
  cachedHeader = null;
  cachedHeaderFileId = null;
  driveEmail = null;
  await signOutFirebase();
  emitState({
    phase: 'disconnected',
    email: null,
    pendingShards: 0,
    pendingMedia: 0,
    message: 'Google Drive disconnected. Local entries and existing encrypted Drive files remain untouched.',
  });
}

// ---------------------------------------------------------------------------
// Delta Sync Engine (monthly shards + conflict copies + compressed media)
// ---------------------------------------------------------------------------
export interface SyncSummary {
  uploadedShards: number;
  downloadedShards: number;
  uploadedMedia: number;
  importedEntries: number;
  conflictCopies: number;
}

function monthKeyOf(iso: string): string {
  const s = String(iso || '');
  return /^\d{4}-\d{2}/.test(s) ? s.slice(0, 7) : 'undated';
}

function shardFilename(monthKey: string): string {
  return `entries-${monthKey}.enc`;
}

async function computeEntryContentHash(e: {
  title: string;
  body: string;
  bodyHtml?: string;
  mood: number | null;
  deletedAt: string | null;
}): Promise<string> {
  return sha256Hex(
    JSON.stringify({
      t: e.title || '',
      b: e.body || '',
      h: e.bodyHtml || '',
      m: e.mood ?? null,
      d: e.deletedAt ?? null,
    })
  );
}

function toShardEntry(e: Entry, canonicalId?: string): StoredShardEntry {
  return {
    id: canonicalId || e.id,
    title: e.title,
    body: e.body,
    bodyHtml: e.bodyHtml,
    mood: e.mood,
    weather: e.weather ?? null,
    entryDate: e.entryDate,
    isPinned: e.isPinned,
    isFavorite: e.isFavorite,
    deletedAt: e.deletedAt,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
    tagNames: e.tags.map((t) => t.name),
    attachmentIds: e.attachments.map((a) => a.id),
  };
}

export function scheduleDriveSync(delayMs = 7000): void {
  if (!masterKey) return;
  if (syncDebounceTimer) window.clearTimeout(syncDebounceTimer);
  syncDebounceTimer = window.setTimeout(() => {
    syncDebounceTimer = null;
    void syncDriveNow().catch(() => {
      // state already updated inside syncDriveNow
    });
  }, delayMs);
}

export async function syncDriveNow(opts?: { includeAllMedia?: boolean }): Promise<SyncSummary> {
  if (activeSyncPromise) return activeSyncPromise;
  if (!masterKey) {
    throw new Error('Unlock your Google Drive vault first.');
  }

  activeSyncPromise = (async (): Promise<SyncSummary> => {
    const key = masterKey;
    if (!key) throw new Error('Vault locked.');

    emitState({ phase: 'syncing', message: 'Syncing encrypted vault with Google Drive…' });
    const summary: SyncSummary = {
      uploadedShards: 0,
      downloadedShards: 0,
      uploadedMedia: 0,
      importedEntries: 0,
      conflictCopies: 0,
    };

    try {
      const meta = await readMeta();
      const files = await listAppDataFiles();

      // 1. Load remote manifest (if present)
      let manifest: VaultManifest = { v: 1, updatedAt: new Date().toISOString(), shards: {}, media: {} };
      const manifestMeta = files.get(MANIFEST_FILE);
      if (manifestMeta) {
        const encBuf = await downloadDriveBytes(manifestMeta.id);
        manifest = await decryptJson<VaultManifest>(key, encBuf, MANIFEST_FILE);
      }

      // 2. Load local active entries, tags, and settings
      const [entriesRes, tagsRes, meRes] = await Promise.all([
        api.getEntries({ deleted: '0', order: 'newest' }),
        api.getTags(),
        api.me(),
      ]);
      const localEntries = entriesRes.entries.filter((e) => !e.isDayLocked);
      const localTags: Tag[] = tagsRes.tags;
      const localSettings: Settings | null = meRes.settings;
      const tagByName = new Map(localTags.map((t) => [t.name.toLowerCase(), t]));

      const ensureTagId = async (name: string): Promise<string | null> => {
        const clean = name.trim().slice(0, 48);
        if (!clean) return null;
        const found = tagByName.get(clean.toLowerCase());
        if (found) return found.id;
        const created = await api.createTag({ name: clean, color: '#7c5cbf' });
        tagByName.set(clean.toLowerCase(), created.tag);
        return created.tag.id;
      };

      // 3. Sync tags & settings
      const tagsPayload = localTags.map((t) => ({ name: t.name, color: t.color }));
      const localTagsHash = await sha256Hex(JSON.stringify(tagsPayload));
      const tagsDriveMeta = files.get(TAGS_FILE);
      if (tagsDriveMeta && manifest.tagsHash && manifest.tagsHash !== localTagsHash) {
        const remoteTags = await decryptJson<Array<{ name: string; color: string }>>(
          key,
          await downloadDriveBytes(tagsDriveMeta.id),
          TAGS_FILE
        );
        for (const rt of remoteTags) {
          if (!tagByName.has(rt.name.toLowerCase())) {
            const c = await api.createTag({ name: rt.name, color: rt.color || '#7c5cbf' });
            tagByName.set(rt.name.toLowerCase(), c.tag);
          }
        }
      }
      if (manifest.tagsHash !== localTagsHash) {
        const encTags = await encryptJson(key, tagsPayload, TAGS_FILE);
        await uploadDriveBytes(TAGS_FILE, encTags, 'application/octet-stream', tagsDriveMeta?.id);
        manifest.tagsHash = localTagsHash;
      }

      if (localSettings) {
        const settingsHash = await sha256Hex(JSON.stringify(localSettings));
        if (manifest.settingsHash !== settingsHash) {
          const encSettings = await encryptJson(key, localSettings, SETTINGS_FILE);
          await uploadDriveBytes(
            SETTINGS_FILE,
            encSettings,
            'application/octet-stream',
            files.get(SETTINGS_FILE)?.id
          );
          manifest.settingsHash = settingsHash;
        }
      }

      // 4. Group local entries by month shard
      const localShards = new Map<string, Entry[]>();
      const localById = new Map<string, Entry>();
      for (const e of localEntries) {
        localById.set(e.id, e);
        const mk = monthKeyOf(e.entryDate);
        const arr = localShards.get(mk) || [];
        arr.push(e);
        localShards.set(mk, arr);
      }

      // 5. Pull any changed/new remote shards and merge with conflict-copy protection
      const nextEntryHashes: Record<string, string> = { ...meta.entryContentHashes };
      const remoteToLocalId: Record<string, string> = { ...meta.remoteToLocalId };
      const localToRemoteId: Record<string, string> = { ...meta.localToRemoteId };
      const allMonthKeys = new Set([...localShards.keys(), ...Object.keys(manifest.shards)]);

      for (const mk of allMonthKeys) {
        const remoteShardInfo = manifest.shards[mk];
        const fileName = shardFilename(mk);
        const remoteFile = files.get(fileName);
        if (!remoteShardInfo || !remoteFile) continue;
        if (meta.shardHashes[mk] === remoteShardInfo.hash && localShards.has(mk)) continue;

        const encShard = await downloadDriveBytes(remoteFile.id);
        const remoteEntries = await decryptJson<StoredShardEntry[]>(key, encShard, fileName);
        summary.downloadedShards += 1;

        for (const re of remoteEntries) {
          const mappedLocalId = remoteToLocalId[re.id] || re.id;
          const localMatch = localById.get(mappedLocalId);
          const remoteHash = await computeEntryContentHash(re);
          if (!localMatch) {
            const tagIds: string[] = [];
            for (const tn of re.tagNames || []) {
              const tid = await ensureTagId(tn);
              if (tid) tagIds.push(tid);
            }
            const created = await api.createEntry({
              title: re.title,
              body: re.body,
              bodyHtml: re.bodyHtml,
              mood: re.mood,
              entryDate: re.entryDate,
              tagIds,
            });
            remoteToLocalId[re.id] = created.entry.id;
            localToRemoteId[created.entry.id] = re.id;
            localById.set(created.entry.id, created.entry);
            const arr = localShards.get(mk) || [];
            arr.push(created.entry);
            localShards.set(mk, arr);
            nextEntryHashes[re.id] = remoteHash;
            summary.importedEntries += 1;
            continue;
          }

          remoteToLocalId[re.id] = localMatch.id;
          localToRemoteId[localMatch.id] = re.id;
          const localHash = await computeEntryContentHash(localMatch);
          const baseHash = meta.entryContentHashes[re.id] || meta.entryContentHashes[localMatch.id];
          if (localHash === remoteHash) {
            nextEntryHashes[re.id] = localHash;
            continue;
          }
          const remoteNewer = Date.parse(re.updatedAt) > Date.parse(localMatch.updatedAt);
          const bothDirty = Boolean(baseHash && localHash !== baseHash && remoteHash !== baseHash);

          if (bothDirty) {
            // Preserve the older version as a "(Conflict copy)" instead of silently overwriting!
            const loser = remoteNewer ? localMatch : re;
            const winner = remoteNewer ? re : localMatch;
            const copyTagIds: string[] = [];
            const loserTagNames =
              'tagNames' in loser ? loser.tagNames : loser.tags.map((t) => t.name);
            for (const tn of loserTagNames || []) {
              const tid = await ensureTagId(tn);
              if (tid) copyTagIds.push(tid);
            }
            const dup = await api.createEntry({
              title: loser.title ? `${loser.title} (Conflict copy)` : 'Untitled (Conflict copy)',
              body: loser.body,
              bodyHtml: loser.bodyHtml,
              mood: loser.mood,
              entryDate: loser.entryDate,
              tagIds: copyTagIds,
            });
            localById.set(dup.entry.id, dup.entry);
            const arr = localShards.get(mk) || [];
            arr.push(dup.entry);
            localShards.set(mk, arr);
            if (remoteNewer) {
              const winTagIds: string[] = [];
              for (const tn of re.tagNames || []) {
                const tid = await ensureTagId(tn);
                if (tid) winTagIds.push(tid);
              }
              const upd = await api.updateEntry(localMatch.id, {
                title: winner.title,
                body: winner.body,
                bodyHtml: winner.bodyHtml,
                mood: winner.mood,
                tagIds: winTagIds,
              });
              localById.set(upd.entry.id, upd.entry);
              const idx = arr.findIndex((x) => x.id === localMatch.id);
              if (idx >= 0) arr[idx] = upd.entry;
            }
            summary.conflictCopies += 1;
          } else if (remoteNewer) {
            const winTagIds: string[] = [];
            for (const tn of re.tagNames || []) {
              const tid = await ensureTagId(tn);
              if (tid) winTagIds.push(tid);
            }
            const upd = await api.updateEntry(localMatch.id, {
              title: re.title,
              body: re.body,
              bodyHtml: re.bodyHtml,
              mood: re.mood,
              tagIds: winTagIds,
            });
            localById.set(upd.entry.id, upd.entry);
            const arr = localShards.get(mk) || [];
            const idx = arr.findIndex((x) => x.id === localMatch.id);
            if (idx >= 0) arr[idx] = upd.entry;
          }
          nextEntryHashes[re.id] = remoteNewer ? remoteHash : localHash;
        }
      }

      // 6. Upload missing media attachments (compressed to WebP + thumbnail, then AES-256-GCM encrypted)
      for (const e of localEntries) {
        for (const a of e.attachments) {
          if (manifest.media[a.id] && !opts?.includeAllMedia) continue;
          if (manifest.media[a.id] && files.get(`media-${a.id}.enc`)) continue;
          try {
            const resp = await fetch(a.url, { credentials: 'include' });
            if (!resp.ok) continue;
            const blob = await resp.blob();
            const prepared = await prepareMediaForVault(blob, a.mimeType);
            const encMain = await encryptBytes(key, prepared.main, `media-${a.id}.enc`);
            const upMain = await uploadDriveBytes(
              `media-${a.id}.enc`,
              encMain,
              'application/octet-stream',
              files.get(`media-${a.id}.enc`)?.id
            );

            let thumbFileId: string | undefined;
            if (prepared.thumbnail) {
              const encThumb = await encryptBytes(key, prepared.thumbnail, `media-${a.id}.thumb.enc`);
              const upThumb = await uploadDriveBytes(
                `media-${a.id}.thumb.enc`,
                encThumb,
                'application/octet-stream',
                files.get(`media-${a.id}.thumb.enc`)?.id
              );
              thumbFileId = upThumb.id;
            }

            manifest.media[a.id] = {
              fileId: upMain.id,
              thumbFileId,
              mimeType: prepared.mainMime,
              thumbMimeType: prepared.thumbMime || undefined,
              originalName: a.originalName,
              size: prepared.main.length,
              entryId: e.id,
              createdAt: a.createdAt,
            };
            summary.uploadedMedia += 1;
          } catch (mediaErr) {
            if (mediaErr instanceof DriveError && mediaErr.code === 'storageQuotaExceeded') throw mediaErr;
            // Skip single unreadable attachment without aborting entire sync
          }
        }
      }

      // 7. Upload changed local month shards (using canonical sync IDs to avoid cross-device duplicates)
      const nextShardHashes: Record<string, string> = { ...meta.shardHashes };
      for (const [mk, list] of localShards.entries()) {
        const stored = list
          .map((e) => {
            const canon = localToRemoteId[e.id] || e.id;
            localToRemoteId[e.id] = canon;
            remoteToLocalId[canon] = e.id;
            return toShardEntry(e, canon);
          })
          .sort((a, b) => a.id.localeCompare(b.id));
        const shardJson = JSON.stringify(stored);
        const shardHash = await sha256Hex(shardJson);
        if (manifest.shards[mk]?.hash === shardHash && files.has(shardFilename(mk))) {
          nextShardHashes[mk] = shardHash;
          continue;
        }
        const encShard = await encryptJson(key, stored, shardFilename(mk));
        await uploadDriveBytes(
          shardFilename(mk),
          encShard,
          'application/octet-stream',
          files.get(shardFilename(mk))?.id
        );
        manifest.shards[mk] = {
          hash: shardHash,
          updatedAt: new Date().toISOString(),
          entryCount: stored.length,
        };
        nextShardHashes[mk] = shardHash;
        summary.uploadedShards += 1;

        for (const e of list) {
          const canon = localToRemoteId[e.id] || e.id;
          nextEntryHashes[canon] = await computeEntryContentHash(e);
        }
      }

      // 8. Save updated encrypted manifest
      const nowIso = new Date().toISOString();
      manifest.updatedAt = nowIso;
      const encManifest = await encryptJson(key, manifest, MANIFEST_FILE);
      await uploadDriveBytes(MANIFEST_FILE, encManifest, 'application/octet-stream', manifestMeta?.id);

      const finalFiles = await listAppDataFiles();
      const totalBytes = [...finalFiles.values()].reduce((acc, f) => acc + Number(f.size || 0), 0);
      await writeMeta({
        lastSyncedAt: nowIso,
        shardHashes: nextShardHashes,
        entryContentHashes: nextEntryHashes,
        remoteToLocalId,
        localToRemoteId,
        remoteBytes: totalBytes,
      });

      const msgParts = [];
      if (summary.uploadedShards) msgParts.push(`${summary.uploadedShards} month(s) uploaded`);
      if (summary.downloadedShards) msgParts.push(`${summary.downloadedShards} month(s) pulled`);
      if (summary.uploadedMedia) msgParts.push(`${summary.uploadedMedia} media encrypted & saved`);
      if (summary.conflictCopies) msgParts.push(`${summary.conflictCopies} conflict copy saved`);

      emitState({
        phase: 'idle',
        lastSyncedAt: nowIso,
        pendingShards: 0,
        pendingMedia: 0,
        remoteBytes: totalBytes,
        message: msgParts.length ? `Synced: ${msgParts.join(' • ')}` : 'Everything is up to date in Google Drive.',
      });

      return summary;
    } catch (err) {
      if (err instanceof DriveError && ['offline', 'storageQuotaExceeded', 'reconnect_required'].includes(err.code)) {
        throw err;
      }
      emitState({
        phase: 'error',
        message: err instanceof Error ? err.message : 'Google Drive sync failed.',
      });
      throw err;
    } finally {
      activeSyncPromise = null;
    }
  })();

  return activeSyncPromise;
}

export async function decryptCachedMedia(fileId: string, mimeType: string, label: string): Promise<string> {
  if (!masterKey) throw new Error('Vault is locked.');
  const buf = await downloadDriveBytes(fileId);
  const plain = await decryptBytes(masterKey, buf, label);
  return URL.createObjectURL(new Blob([plain], { type: mimeType }));
}
