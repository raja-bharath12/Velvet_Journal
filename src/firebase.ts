/**
 * Firebase Authentication helper for Velvet Journal
 * Uses Firebase project `velvetjournal-31c50` (public web config; env vars can override).
 * Requests only basic identity scopes (openid, email, profile).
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

export interface FirebaseAuthResult {
  idToken: string;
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

export function getCurrentFirebaseUser(): FirebaseUser | null {
  return firebaseAuth.currentUser;
}

export function subscribeFirebaseAuth(cb: (user: FirebaseUser | null) => void): () => void {
  return onAuthStateChanged(firebaseAuth, cb);
}

export async function signInWithGoogle(opts: { forceSelect?: boolean } = {}): Promise<FirebaseAuthResult> {
  const provider = new GoogleAuthProvider();
  provider.addScope('openid');
  provider.addScope('email');
  provider.addScope('profile');
  if (opts.forceSelect) {
    provider.setCustomParameters({ prompt: 'select_account' });
  }

  try {
    const result = await signInWithPopup(firebaseAuth, provider);
    const idToken = await result.user.getIdToken();
    return {
      idToken,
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
  try {
    await signOut(firebaseAuth);
  } catch {
    // ignore sign-out error when offline
  }
}
