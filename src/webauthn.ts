/**
 * Biometric unlock helper for Velvet Journal:
 * - Native Android Capacitor APK: instant offline Android BiometricPrompt (AppLock-style, zero passkey UI)
 * - Web / Windows PC / Microsoft Store: fast device-bound WebAuthn with `hints: ['client-device']`,
 *   `residentKey: 'discouraged'`, `transports: ['internal']`, and prefetched challenge options so
 *   Windows Hello / Face ID / Touch ID / Android fingerprint fires immediately.
 */
import { registerPlugin } from '@capacitor/core';
import { api, isOfflineMode } from './api';
import type { Settings, User } from './types';

interface NativeBiometricPlugin {
  isAvailable(): Promise<{ available: boolean; status?: number }>;
  authenticate(opts?: {
    title?: string;
    subtitle?: string;
    negativeButtonText?: string;
  }): Promise<{ ok: boolean }>;
}

const NativeBiometric = registerPlugin<NativeBiometricPlugin>('BiometricLock');

const AUTO_BIO_KEY = 'vj_auto_biometric';
const NATIVE_BIO_KEY = 'vj_native_bio_enabled';

type UnlockOptionsPayload = Awaited<ReturnType<typeof api.webauthnUnlockOptions>>['options'];

let prefetchedUnlock: { options: UnlockOptionsPayload; fetchedAt: number } | null = null;
let prefetchInFlight: Promise<UnlockOptionsPayload> | null = null;

export function getAutoBiometricEnabled(): boolean {
  try {
    return localStorage.getItem(AUTO_BIO_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAutoBiometricEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_BIO_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota errors
  }
}

export function getNativeBiometricEnabled(): boolean {
  try {
    return localStorage.getItem(NATIVE_BIO_KEY) === '1';
  } catch {
    return false;
  }
}

export function setNativeBiometricEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(NATIVE_BIO_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota errors
  }
}

export function isCapacitorAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.() && cap.getPlatform?.() === 'android');
}

export async function isNativeBiometricAvailable(): Promise<boolean> {
  if (!isCapacitorAndroidApp()) return false;
  try {
    const res = await NativeBiometric.isAvailable();
    return Boolean(res?.available);
  } catch {
    return false;
  }
}

export async function authenticateNativeBiometric(
  subtitle = 'Touch sensor or look at camera to unlock'
): Promise<boolean> {
  const res = await NativeBiometric.authenticate({
    title: 'Unlock Velvet Journal',
    subtitle,
    negativeButtonText: 'Use PIN',
  });
  return Boolean(res?.ok);
}

function base64UrlToBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(base64Url.length / 4) * 4, '=');
  const binary = window.atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function friendlyWebAuthnError(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: string }).name || '');
    if (name === 'NotAllowedError') {
      return 'Biometric verification was cancelled, timed out, or is not set up on this device.';
    }
    if (name === 'InvalidStateError') {
      return 'This device is already registered for fingerprint / face unlock.';
    }
    if (name === 'SecurityError') {
      return 'Fingerprint / face unlock requires HTTPS (or localhost).';
    }
    if (name === 'NotSupportedError') {
      return 'This browser does not support platform biometric unlock.';
    }
  }
  return err instanceof Error ? err.message : 'Biometric authentication failed.';
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (isCapacitorAndroidApp()) {
    return isNativeBiometricAvailable();
  }
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
  if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') {
    return false;
  }
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function clearPrefetchedBiometricOptions(): void {
  prefetchedUnlock = null;
  prefetchInFlight = null;
}

/**
 * Preloads the one-time server challenge while the lock screen renders
 * so tapping the fingerprint button (or auto-prompting) triggers the OS sensor immediately.
 */
export async function prefetchBiometricUnlockOptions(): Promise<void> {
  if (isOfflineMode() || isCapacitorAndroidApp()) return;
  if (prefetchedUnlock && Date.now() - prefetchedUnlock.fetchedAt < 120_000) return;
  if (prefetchInFlight) return;
  prefetchInFlight = api
    .webauthnUnlockOptions()
    .then((r) => {
      prefetchedUnlock = { options: r.options, fetchedAt: Date.now() };
      return r.options;
    })
    .finally(() => {
      prefetchInFlight = null;
    });
  try {
    await prefetchInFlight;
  } catch {
    // ignore prefetch failures; user can still tap PIN or retry
  }
}

async function takeUnlockOptions(): Promise<UnlockOptionsPayload> {
  if (prefetchedUnlock && Date.now() - prefetchedUnlock.fetchedAt < 120_000) {
    const opts = prefetchedUnlock.options;
    prefetchedUnlock = null;
    return opts;
  }
  if (prefetchInFlight) {
    const opts = await prefetchInFlight;
    prefetchedUnlock = null;
    return opts;
  }
  const { options } = await api.webauthnUnlockOptions();
  return options;
}

export async function registerBiometricDevice(label?: string): Promise<{ ok: boolean; user: User }> {
  const available = await isPlatformBiometricAvailable();
  if (!available) {
    throw new Error(
      'No built-in fingerprint, face unlock, or Windows Hello sensor is available in this browser.'
    );
  }

  const { options } = await api.webauthnRegisterOptions();
  const publicKey = {
    challenge: base64UrlToBytes(options.challenge),
    rp: options.rp,
    user: {
      id: base64UrlToBytes(options.user.id),
      name: options.user.name,
      displayName: options.user.displayName,
    },
    pubKeyCredParams: options.pubKeyCredParams as PublicKeyCredentialParameters[],
    timeout: options.timeout,
    attestation: options.attestation as AttestationConveyancePreference,
    hints: options.hints || ['client-device'],
    authenticatorSelection: options.authenticatorSelection as AuthenticatorSelectionCriteria,
    excludeCredentials: (options.excludeCredentials || []).map((c) => ({
      id: base64UrlToBytes(c.id),
      type: 'public-key' as const,
      transports: (c.transports?.length ? c.transports : ['internal']) as AuthenticatorTransport[],
    })),
  } as PublicKeyCredentialCreationOptions;

  let created: Credential | null;
  try {
    created = await navigator.credentials.create({ publicKey });
  } catch (err) {
    throw new Error(friendlyWebAuthnError(err));
  }
  if (!created || created.type !== 'public-key') {
    throw new Error('Could not create biometric credential on this device.');
  }

  const pkCred = created as PublicKeyCredential;
  const attResp = pkCred.response as AuthenticatorAttestationResponse;
  const transports = typeof attResp.getTransports === 'function' ? attResp.getTransports() : ['internal'];

  return api.webauthnRegisterVerify(
    {
      id: pkCred.id,
      rawId: bytesToBase64Url(pkCred.rawId),
      type: pkCred.type,
      response: {
        clientDataJSON: bytesToBase64Url(attResp.clientDataJSON),
        attestationObject: bytesToBase64Url(attResp.attestationObject),
        transports: transports.length ? transports : ['internal'],
      },
    },
    label
  );
}

export async function unlockWithBiometrics(): Promise<{
  ok: boolean;
  isLocked: boolean;
  settings?: Settings;
}> {
  // Fast instant native AppLock path for offline Capacitor Android APK
  if (isOfflineMode() && isCapacitorAndroidApp()) {
    if (!getNativeBiometricEnabled()) {
      throw new Error('Enable Fingerprint / Face Unlock inside Settings → Security first.');
    }
    const ok = await authenticateNativeBiometric();
    if (!ok) throw new Error('Biometric verification failed.');
    return { ok: true, isLocked: false };
  }

  const available = await isPlatformBiometricAvailable();
  if (!available) {
    throw new Error('Platform biometrics are unavailable here. Please use your 4-digit PIN.');
  }

  const options = await takeUnlockOptions();
  const publicKey = {
    challenge: base64UrlToBytes(options.challenge),
    rpId: options.rpId,
    timeout: options.timeout,
    userVerification: options.userVerification as UserVerificationRequirement,
    hints: options.hints || ['client-device'],
    allowCredentials: (options.allowCredentials || []).map((c) => ({
      id: base64UrlToBytes(c.id),
      type: 'public-key' as const,
      transports: (c.transports?.length ? c.transports : ['internal']) as AuthenticatorTransport[],
    })),
  } as PublicKeyCredentialRequestOptions;

  let assertion: Credential | null;
  try {
    assertion = await navigator.credentials.get({ publicKey });
  } catch (err) {
    // Queue a fresh one-time challenge so the next tap stays instant
    void prefetchBiometricUnlockOptions();
    throw new Error(friendlyWebAuthnError(err));
  }
  if (!assertion || assertion.type !== 'public-key') {
    void prefetchBiometricUnlockOptions();
    throw new Error('No biometric confirmation received.');
  }

  const pkCred = assertion as PublicKeyCredential;
  const resp = pkCred.response as AuthenticatorAssertionResponse;

  return api.webauthnUnlockVerify({
    id: pkCred.id,
    rawId: bytesToBase64Url(pkCred.rawId),
    type: pkCred.type,
    response: {
      clientDataJSON: bytesToBase64Url(resp.clientDataJSON),
      authenticatorData: bytesToBase64Url(resp.authenticatorData),
      signature: bytesToBase64Url(resp.signature),
      userHandle: resp.userHandle ? bytesToBase64Url(resp.userHandle) : null,
    },
  });
}
