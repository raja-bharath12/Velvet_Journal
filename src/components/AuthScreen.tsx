import React, { useEffect, useState } from 'react';
import { api } from '../api';
import type { GoogleAuthStatus, Settings, User } from '../types';

interface AuthScreenProps {
  allowGuestMode?: boolean;
  onSignedIn: (data: { user: User; settings: Settings | null; activeSessions: number }) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ allowGuestMode = false, onSignedIn }) => {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleStatus, setGoogleStatus] = useState<GoogleAuthStatus | null>(null);
  const [showGoogleHelp, setShowGoogleHelp] = useState(false);

  useEffect(() => {
    api
      .getGoogleStatus()
      .then(setGoogleStatus)
      .catch(() => setGoogleStatus(null));
  }, []);

  const handleAction = async () => {
    setError('');
    setBusy(true);
    try {
      const res =
        tab === 'login'
          ? await api.login({ email, password })
          : await api.register({ email, password, name });
      onSignedIn({ user: res.user, settings: res.settings, activeSessions: res.activeSessions });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setShowGoogleHelp(false);
    let status = googleStatus;
    if (!status?.configured) {
      try {
        status = await api.getGoogleStatus();
        setGoogleStatus(status);
      } catch {
        status = null;
      }
    }
    if (!status?.configured) {
      const isLocal =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
      if (isLocal) {
        setShowGoogleHelp(true);
        setError('Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env to enable Google Sign-In.');
      } else {
        setError('Google Sign-In is temporarily unavailable. Please sign in or create an account with email.');
      }
      return;
    }
    window.location.href = api.getGoogleStartUrl('login');
  };

  const handleGuest = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await api.continueGuest();
      onSignedIn({ user: res.user, settings: res.settings, activeSessions: res.activeSessions });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open local diary');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img src="/icon.svg" alt="Velvet Journal" width={34} height={34} style={{ borderRadius: 9 }} />
          <div>
            <h1 style={{ margin: 0, fontSize: 20 }}>Velvet Journal</h1>
            <p className="settings-desc">100% Free &amp; Private • Android &amp; Windows PC</p>
          </div>
        </div>

        <button type="button" className="btn" style={{ width: '100%', gap: 9 }} onClick={() => void handleGoogleSignIn()}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.9 3.5 14.7 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z" />
          </svg>
          Continue with Google
        </button>

        {showGoogleHelp && googleStatus && !googleStatus.configured && (
          <div style={{ background: 'var(--bg-card)', borderRadius: 9, padding: '10px 12px', fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            <strong>Google OAuth Setup Needed</strong>
            <br />
            1. Create an OAuth Client ID in Google Cloud Console.
            <br />
            2. Redirect URI: <code>{googleStatus.redirectUri}</code>
            <br />
            3. Add <code>GOOGLE_CLIENT_ID</code> &amp; <code>GOOGLE_CLIENT_SECRET</code> to <code>.env</code> and restart.
          </div>
        )}

        <div className="settings-divider" />

        <div className="auth-tabs">
          <button
            type="button"
            className={`auth-tab ${tab === 'login' ? 'active' : ''}`}
            onClick={() => {
              setTab('login');
              setError('');
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            className={`auth-tab ${tab === 'register' ? 'active' : ''}`}
            onClick={() => {
              setTab('register');
              setError('');
            }}
          >
            Create account
          </button>
        </div>

        {tab === 'register' && (
          <input
            className="pd-input"
            type="text"
            placeholder="Your name (optional)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
        <input
          className="pd-input"
          type="email"
          placeholder="Email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleAction();
          }}
        />
        <input
          className="pd-input"
          type="password"
          placeholder={tab === 'register' ? 'Password (8+ chars, letters & numbers)' : 'Password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleAction();
          }}
        />

        {error && <p className="error-text">{error}</p>}

        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void handleAction()}>
          {tab === 'login' ? 'Sign in' : 'Create account'}
        </button>

        {allowGuestMode && (
          <>
            <div className="settings-divider" />
            <button type="button" className="btn" disabled={busy} onClick={() => void handleGuest()}>
              Continue with Local Free Diary
            </button>
          </>
        )}

        <div style={{ textAlign: 'center', fontSize: 11.5, color: 'var(--text-muted)', display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <a href="/privacy.html" target="_blank" rel="noreferrer" style={{ color: 'var(--accent)', textDecoration: 'none' }}>
            Privacy
          </a>
          <span>•</span>
          <a href="/terms.html" target="_blank" rel="noreferrer" style={{ color: 'var(--accent)', textDecoration: 'none' }}>
            Terms
          </a>
          <span>•</span>
          <a href="/support.html" target="_blank" rel="noreferrer" style={{ color: 'var(--accent)', textDecoration: 'none' }}>
            Support
          </a>
        </div>
      </div>
    </div>
  );
};
