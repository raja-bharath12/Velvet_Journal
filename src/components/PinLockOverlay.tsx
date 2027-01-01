import React, { useEffect, useRef, useState } from 'react';
import { Delete, Fingerprint, Lock } from 'lucide-react';
import { clearPrefetchedBiometricOptions, prefetchBiometricUnlockOptions } from '../webauthn';

interface PinLockOverlayProps {
  mode: 'unlock' | 'setup' | 'change-current' | 'change-new' | 'disable' | 'confirm-delete';
  webauthnEnabled?: boolean;
  autoPromptBiometric?: boolean;
  onComplete: (pin: string) => Promise<void>;
  onWebAuthn?: () => Promise<void>;
  onCancel?: () => void;
  onSignOut?: () => Promise<void>;
}

export const PinLockOverlay: React.FC<PinLockOverlayProps> = ({
  mode,
  webauthnEnabled,
  autoPromptBiometric = false,
  onComplete,
  onWebAuthn,
  onCancel,
  onSignOut,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const autoPromptedRef = useRef(false);

  useEffect(() => {
    setPin('');
    setError('');
    autoPromptedRef.current = false;
  }, [mode]);

  const tryFinish = async (nextPin: string) => {
    if (nextPin.length !== 4) return;
    setBusy(true);
    setError('');
    try {
      await onComplete(nextPin);
      setPin('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect PIN');
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  const pushDigit = (d: string) => {
    if (busy || pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    setError('');
    if (next.length === 4) {
      void tryFinish(next);
    }
  };

  const popDigit = () => {
    if (busy) return;
    setPin((prev) => prev.slice(0, -1));
    setError('');
  };

  const handleBiometric = async () => {
    if (busy || !onWebAuthn) return;
    setBusy(true);
    setError('');
    try {
      await onWebAuthn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Biometric unlock failed. Enter your PIN.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (mode !== 'unlock' || !webauthnEnabled || !onWebAuthn) return;
    void prefetchBiometricUnlockOptions();
    if (autoPromptBiometric && !autoPromptedRef.current) {
      autoPromptedRef.current = true;
      const timer = window.setTimeout(() => {
        void handleBiometric();
      }, 120);
      return () => window.clearTimeout(timer);
    }
    return () => {
      clearPrefetchedBiometricOptions();
    };
  }, [mode, webauthnEnabled, autoPromptBiometric]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (/^\d$/.test(e.key)) pushDigit(e.key);
      else if (e.key === 'Backspace') popDigit();
      else if (e.key === 'Escape' && onCancel) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const title =
    mode === 'setup'
      ? 'Set 4-digit PIN'
      : mode === 'change-current'
      ? 'Enter current PIN'
      : mode === 'change-new'
      ? 'Enter new 4-digit PIN'
      : mode === 'confirm-delete'
      ? 'Confirm PIN to delete account'
      : mode === 'disable'
      ? 'Enter current PIN to disable'
      : 'Velvet Journal is locked';

  const subtitle =
    mode === 'setup' || mode === 'change-new'
      ? 'Automatically saves when you enter the 4th digit.'
      : 'Enter your 4-digit PIN to continue.';

  return (
    <div className="modal-backdrop" style={{ zIndex: 200 }}>
      <div className="modal-card" style={{ textAlign: 'center', maxWidth: 310 }}>
        <div style={{ display: 'flex', justifyContent: 'center', color: 'var(--accent)' }}>
          <Lock size={30} />
        </div>
        <h2>{title}</h2>
        <p className="settings-desc">{subtitle}</p>
        <div className="pin-dots">
          {[0, 1, 2, 3].map((idx) => (
            <span key={idx} className={`pin-dot ${pin.length > idx ? 'filled' : ''}`} />
          ))}
        </div>
        {error && <p className="error-text">{error}</p>}
        <div className="pin-keypad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button key={d} type="button" className="pin-key" onClick={() => pushDigit(d)} disabled={busy}>
              {d}
            </button>
          ))}
          {mode === 'unlock' && webauthnEnabled && onWebAuthn ? (
            <button
              type="button"
              className="pin-key"
              onClick={() => void handleBiometric()}
              disabled={busy}
              title="Unlock with Fingerprint / Face / Windows Hello"
              aria-label="Unlock with biometrics"
            >
              <Fingerprint size={20} />
            </button>
          ) : (
            <button
              type="button"
              className="pin-key"
              style={{ fontSize: 13 }}
              onClick={onCancel || (() => {})}
              disabled={!onCancel}
            >
              {onCancel ? 'Cancel' : ''}
            </button>
          )}
          <button type="button" className="pin-key" onClick={() => pushDigit('0')} disabled={busy}>
            0
          </button>
          <button type="button" className="pin-key" onClick={popDigit} aria-label="Backspace">
            <Delete size={19} />
          </button>
        </div>
        {mode === 'unlock' && onSignOut && (
          <button
            type="button"
            className="btn btn-sm"
            style={{ marginTop: 10, width: '100%' }}
            onClick={() => void onSignOut()}
          >
            Sign out
          </button>
        )}
      </div>
    </div>
  );
};
