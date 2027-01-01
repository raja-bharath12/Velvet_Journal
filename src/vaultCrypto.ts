/**
 * Zero-Knowledge Client-Side Encryption Engine for Velvet Journal
 * Uses the native Web Crypto API (AES-256-GCM + PBKDF2-SHA256).
 *
 * Security model:
 * - A random 256-bit Master Key encrypts all diary shards, tags, settings, and media.
 * - That Master Key is wrapped twice inside vault-header.json:
 *   1) With a key derived from the user's strong Vault Lock Password (PBKDF2-SHA256, 310k iterations)
 *   2) With a key derived from a one-time 24-character Recovery Key
 * - Plaintext entries, images, audio, and Master Key NEVER leave the device or persist to disk/server.
 */

const MAGIC = new Uint8Array([0x56, 0x4a, 0x56, 0x31]); // "VJV1"
const DEFAULT_ITERATIONS = 310_000;
const RECOVERY_ITERATIONS = 150_000;
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // excludes 0/O/1/I/L
const VERIFIER_TEXT = 'velvet-journal-vault-v1-ok';

export interface WrappedKeyEnvelope {
  salt: string; // base64
  iv: string; // base64
  ciphertext: string; // base64
  iterations: number;
}

export interface VaultHeader {
  v: 1;
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  pwWrapped: WrappedKeyEnvelope;
  rkWrapped: WrappedKeyEnvelope;
  verifier: {
    iv: string; // base64
    ciphertext: string; // base64
  };
  createdAt: string;
  updatedAt: string;
}

function getSubtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) {
    throw new Error('Web Crypto API is unavailable. Use HTTPS or localhost for encrypted Drive sync.');
  }
  return s;
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const buf = new ArrayBuffer(bin.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomBytes(len: number): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(len);
  const out = new Uint8Array(buf);
  globalThis.crypto.getRandomValues(out);
  return out;
}

function normalizeRecoveryKey(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatRecoveryKey(raw: string): string {
  const clean = normalizeRecoveryKey(raw);
  return clean.match(/.{1,4}/g)?.join('-') || clean;
}

export function generateRecoveryKey(): string {
  const bytes = randomBytes(24);
  let out = '';
  for (let i = 0; i < 24; i++) {
    out += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
  }
  return formatRecoveryKey(out);
}

export function validateVaultPassword(password: string): string | null {
  if (!password || password.length < 8) {
    return 'Vault password must be at least 8 characters long (a passphrase is recommended).';
  }
  if (password.length > 256) {
    return 'Vault password must be 256 characters or fewer.';
  }
  return null;
}

async function deriveKek(secret: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const subtle = getSubtle();
  const baseKey = await subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function wrapMasterKeyBytes(
  rawMasterKey: Uint8Array<ArrayBuffer>,
  secret: string,
  iterations: number
): Promise<WrappedKeyEnvelope> {
  const subtle = getSubtle();
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const kek = await deriveKek(secret, salt, iterations);
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, kek, rawMasterKey);
  return {
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(ct)),
    iterations,
  };
}

async function unwrapMasterKeyBytes(
  env: WrappedKeyEnvelope,
  secret: string
): Promise<Uint8Array<ArrayBuffer>> {
  const subtle = getSubtle();
  const salt = fromBase64(env.salt);
  const iv = fromBase64(env.iv);
  const ct = fromBase64(env.ciphertext);
  const kek = await deriveKek(secret, salt, env.iterations);
  const rawBuf = await subtle.decrypt({ name: 'AES-GCM', iv }, kek, ct);
  return new Uint8Array(rawBuf);
}

async function importMasterKey(rawBytes: Uint8Array<ArrayBuffer>, extractable = false): Promise<CryptoKey> {
  return getSubtle().importKey('raw', rawBytes, { name: 'AES-GCM', length: 256 }, extractable, [
    'encrypt',
    'decrypt',
  ]);
}

async function createVerifier(masterKey: CryptoKey): Promise<{ iv: string; ciphertext: string }> {
  const iv = randomBytes(12);
  const ct = await getSubtle().encrypt(
    { name: 'AES-GCM', iv },
    masterKey,
    new TextEncoder().encode(VERIFIER_TEXT)
  );
  return { iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ct)) };
}

async function checkVerifier(masterKey: CryptoKey, header: VaultHeader): Promise<boolean> {
  try {
    const iv = fromBase64(header.verifier.iv);
    const ct = fromBase64(header.verifier.ciphertext);
    const pt = await getSubtle().decrypt({ name: 'AES-GCM', iv }, masterKey, ct);
    return new TextDecoder().decode(pt) === VERIFIER_TEXT;
  } catch {
    return false;
  }
}

export async function createVault(
  password: string
): Promise<{ header: VaultHeader; masterKey: CryptoKey; rawMasterKey: Uint8Array<ArrayBuffer>; recoveryKey: string }> {
  const pwErr = validateVaultPassword(password);
  if (pwErr) throw new Error(pwErr);

  const rawMasterKey = randomBytes(32);
  const recoveryKey = generateRecoveryKey();
  const normalizedRk = normalizeRecoveryKey(recoveryKey);
  const [pwWrapped, rkWrapped] = await Promise.all([
    wrapMasterKeyBytes(rawMasterKey, password, DEFAULT_ITERATIONS),
    wrapMasterKeyBytes(rawMasterKey, normalizedRk, RECOVERY_ITERATIONS),
  ]);
  const masterKey = await importMasterKey(rawMasterKey, false);
  const verifier = await createVerifier(masterKey);
  const nowIso = new Date().toISOString();

  return {
    header: {
      v: 1,
      alg: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      pwWrapped,
      rkWrapped,
      verifier,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    masterKey,
    rawMasterKey,
    recoveryKey,
  };
}

export async function unlockVaultWithPassword(
  header: VaultHeader,
  password: string
): Promise<{ masterKey: CryptoKey; rawMasterKey: Uint8Array<ArrayBuffer> }> {
  try {
    const rawMasterKey = await unwrapMasterKeyBytes(header.pwWrapped, password);
    const masterKey = await importMasterKey(rawMasterKey, false);
    if (!(await checkVerifier(masterKey, header))) {
      throw new Error('Vault verification failed.');
    }
    return { masterKey, rawMasterKey };
  } catch {
    throw new Error('Incorrect vault password.');
  }
}

export async function unlockVaultWithRecoveryKey(
  header: VaultHeader,
  recoveryKey: string
): Promise<{ masterKey: CryptoKey; rawMasterKey: Uint8Array<ArrayBuffer> }> {
  const normalized = normalizeRecoveryKey(recoveryKey);
  if (normalized.length < 20) {
    throw new Error('Enter your full 24-character Recovery Key.');
  }
  try {
    const rawMasterKey = await unwrapMasterKeyBytes(header.rkWrapped, normalized);
    const masterKey = await importMasterKey(rawMasterKey, false);
    if (!(await checkVerifier(masterKey, header))) {
      throw new Error('Vault verification failed.');
    }
    return { masterKey, rawMasterKey };
  } catch {
    throw new Error('Incorrect Recovery Key.');
  }
}

export async function rewrapVaultPassword(
  header: VaultHeader,
  rawMasterKey: Uint8Array<ArrayBuffer>,
  newPassword: string
): Promise<VaultHeader> {
  const pwErr = validateVaultPassword(newPassword);
  if (pwErr) throw new Error(pwErr);
  const pwWrapped = await wrapMasterKeyBytes(rawMasterKey, newPassword, DEFAULT_ITERATIONS);
  return {
    ...header,
    pwWrapped,
    updatedAt: new Date().toISOString(),
  };
}

export async function encryptBytes(
  masterKey: CryptoKey,
  plaintext: Uint8Array,
  aadLabel?: string
): Promise<Uint8Array<ArrayBuffer>> {
  const iv = randomBytes(12);
  const params: AesGcmParams = aadLabel
    ? { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aadLabel) }
    : { name: 'AES-GCM', iv };
  const input = new Uint8Array(plaintext);
  const ctBuf = await getSubtle().encrypt(params, masterKey, input);
  const ct = new Uint8Array(ctBuf);
  const outBuf = new ArrayBuffer(MAGIC.length + iv.length + ct.length);
  const out = new Uint8Array(outBuf);
  out.set(MAGIC, 0);
  out.set(iv, MAGIC.length);
  out.set(ct, MAGIC.length + iv.length);
  return out;
}

export async function decryptBytes(
  masterKey: CryptoKey,
  envelope: ArrayBuffer | Uint8Array,
  aadLabel?: string
): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = envelope instanceof Uint8Array ? envelope : new Uint8Array(envelope);
  if (bytes.length < MAGIC.length + 12 + 16) {
    throw new Error('Encrypted payload is truncated or corrupted.');
  }
  for (let i = 0; i < MAGIC.length; i++) {
    if (bytes[i] !== MAGIC[i]) throw new Error('Unrecognized vault file format.');
  }
  const ivSlice = bytes.slice(MAGIC.length, MAGIC.length + 12);
  const ctSlice = bytes.slice(MAGIC.length + 12);
  const params: AesGcmParams = aadLabel
    ? { name: 'AES-GCM', iv: ivSlice, additionalData: new TextEncoder().encode(aadLabel) }
    : { name: 'AES-GCM', iv: ivSlice };
  const ptBuf = await getSubtle().decrypt(params, masterKey, ctSlice);
  return new Uint8Array(ptBuf);
}

export async function encryptJson(
  masterKey: CryptoKey,
  value: unknown,
  aadLabel?: string
): Promise<Uint8Array<ArrayBuffer>> {
  const encoded = new TextEncoder().encode(JSON.stringify(value));
  return encryptBytes(masterKey, encoded, aadLabel);
}

export async function decryptJson<T = unknown>(
  masterKey: CryptoKey,
  envelope: ArrayBuffer | Uint8Array,
  aadLabel?: string
): Promise<T> {
  const pt = await decryptBytes(masterKey, envelope, aadLabel);
  return JSON.parse(new TextDecoder().decode(pt)) as T;
}

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const buf = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  const digest = await getSubtle().digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function wipeBytes(bytes: Uint8Array | null | undefined): void {
  if (!bytes) return;
  try {
    bytes.fill(0);
  } catch {
    // ignore
  }
}
