/**
 * Firebase Authentication + Google Drive (`drive.appdata`) helper
 * Uses Firebase project `velvetjournal-31c50` (public web config; env vars can override).
 * Keeps the Google Drive OAuth `accessToken` STRICTLY in memory — never in localStorage/IndexedDB.
 */
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User as FirebaseUser,
} from 'firebase/auth';

export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyAMpmtWnG1_EQf9jwtEn0zmzQ6bB-Usb0E',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'velvetjournal-31c50.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'velvetjournal-31c50',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'velvetjournal-31c50.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '283881187496',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:283881187496:web:553ccc5fbb4da9583e3a9d',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-45ZSZDP438',
};

export const firebaseApp: FirebaseApp =
  getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
export const firebaseAuth: Auth = getAuth(firebaseApp);

// In-memory short-lived Google Drive access token (~55 min safe TTL; Google issues ~60 min)
let cachedDriveToken: string | null = null;
let cachedDriveTokenExpiresAt = 0;
let cachedDriveEmail: string | null = null;

export interface FirebaseDriveAuthResult {
  idToken: string;
  accessToken: string;
  expiresIn: number;
  email: string;
  name: string;
  photoURL: string | null;
  uid: string;
}

function friendlyFirebaseError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Add "${host}" to Firebase Console → Authentication → Settings → Authorized domains (no https:// or port).`;
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Enable Google Sign-In in Firebase Console → Authentication → Sign-in method → Google.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Popup was blocked by your browser. Allow popups for this site and try again.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in popup was closed before completing.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while connecting to Firebase Authentication.';
  }
  return err instanceof Error ? err.message : 'Firebase Google sign-in failed.';
}

export function getFirebaseDriveAccessToken(): {
  accessToken: string;
  expiresIn: number;
  email: string | null;
} | null {
  if (!cachedDriveToken) return null;
  const remainingSec = Math.floor((cachedDriveTokenExpiresAt - Date.now()) / 1000);
  if (remainingSec <= 60) {
    cachedDriveToken = null;
    cachedDriveTokenExpiresAt = 0;
    return null;
  }
  return {
    accessToken: cachedDriveToken,
    expiresIn: remainingSec,
    email: cachedDriveEmail,
  };
}

export function isFirebaseDriveConnected(): boolean {
  return Boolean(getFirebaseDriveAccessToken());
}

export function clearFirebaseDriveToken(): void {
  cachedDriveToken = null;
  cachedDriveTokenExpiresAt = 0;
}

export function getCurrentFirebaseUser(): FirebaseUser | null {
  return firebaseAuth.currentUser;
}

export function subscribeFirebaseAuth(cb: (user: FirebaseUser | null) => void): () => void {
  return onAuthStateChanged(firebaseAuth, cb);
}

export async function signInWithGoogleForDrive(
  opts: { forceConsent?: boolean } = {}
): Promise<FirebaseDriveAuthResult> {
  const provider = new GoogleAuthProvider();
  provider.addScope('openid');
  provider.addScope('email');
  provider.addScope('profile');
  provider.addScope(DRIVE_APPDATA_SCOPE);
  provider.setCustomParameters({
    prompt: opts.forceConsent ? 'consent select_account' : 'select_account',
  });

  try {
    const result = await signInWithPopup(firebaseAuth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken;
    if (!accessToken) {
      throw new Error(
        'Google did not grant Drive access token. Enable the Google Drive API and allow app-data permission.'
      );
    }
    const idToken = await result.user.getIdToken();
    const expiresIn = 3500;
    cachedDriveToken = accessToken;
    cachedDriveTokenExpiresAt = Date.now() + expiresIn * 1000;
    cachedDriveEmail = result.user.email || null;

    return {
      idToken,
      accessToken,
      expiresIn,
      email: result.user.email || '',
      name: result.user.displayName || '',
      photoURL: result.user.photoURL || null,
      uid: result.user.uid,
    };
  } catch (err) {
    throw new Error(friendlyFirebaseError(err));
  }
}

export async function signOutFirebase(): Promise<void> {
  clearFirebaseDriveToken();
  cachedDriveEmail = null;
  try {
    await signOut(firebaseAuth);
  } catch {
    // ignore sign-out error when offline
  }
}
