/**
 * Browser WebAuthn (FIDO2) client helper for real platform biometrics:
 * Windows Hello (Fingerprint / Face / PIN), Android Biometrics, Touch ID, and Face ID.
 * Public keys are verified on the server — biometric data never leaves your device.
 */
import { api } from './api';
import type { Settings, User } from './types';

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

export async function registerBiometricDevice(label?: string): Promise<{ ok: boolean; user: User }> {
  const available = await isPlatformBiometricAvailable();
  if (!available) {
    throw new Error(
      'No built-in fingerprint, face unlock, or Windows Hello sensor is available in this browser.'
    );
  }

  const { options } = await api.webauthnRegisterOptions();
  const publicKey: PublicKeyCredentialCreationOptions = {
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
    authenticatorSelection: options.authenticatorSelection as AuthenticatorSelectionCriteria,
    excludeCredentials: (options.excludeCredentials || []).map((c) => ({
      id: base64UrlToBytes(c.id),
      type: 'public-key',
      transports: c.transports as AuthenticatorTransport[] | undefined,
    })),
  };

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
  const transports = typeof attResp.getTransports === 'function' ? attResp.getTransports() : [];

  return api.webauthnRegisterVerify(
    {
      id: pkCred.id,
      rawId: bytesToBase64Url(pkCred.rawId),
      type: pkCred.type,
      response: {
        clientDataJSON: bytesToBase64Url(attResp.clientDataJSON),
        attestationObject: bytesToBase64Url(attResp.attestationObject),
        transports,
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
  const available = await isPlatformBiometricAvailable();
  if (!available) {
    throw new Error('Platform biometrics are unavailable here. Please use your 4-digit PIN.');
  }

  const { options } = await api.webauthnUnlockOptions();
  const publicKey: PublicKeyCredentialRequestOptions = {
    challenge: base64UrlToBytes(options.challenge),
    rpId: options.rpId,
    timeout: options.timeout,
    userVerification: options.userVerification as UserVerificationRequirement,
    allowCredentials: (options.allowCredentials || []).map((c) => ({
      id: base64UrlToBytes(c.id),
      type: 'public-key',
      transports: c.transports as AuthenticatorTransport[] | undefined,
    })),
  };

  let assertion: Credential | null;
  try {
    assertion = await navigator.credentials.get({ publicKey });
  } catch (err) {
    throw new Error(friendlyWebAuthnError(err));
  }
  if (!assertion || assertion.type !== 'public-key') {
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
