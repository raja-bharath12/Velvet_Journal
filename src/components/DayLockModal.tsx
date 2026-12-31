import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, Unlock, X } from 'lucide-react';
import { api } from '../api';
import type { User } from '../types';

export type DayLockModalMode = 'setup' | 'unlock' | 'change' | 'disable-date' | 'forgot';

interface DayLockModalProps {
  mode: DayLockModalMode;
  dateKey?: string | null;
  onSwitchMode: (mode: DayLockModalMode) => void;
  onClose: () => void;
  onSuccess: (user: User, message: string) => Promise<void>;
}

export const DayLockModal: React.FC<DayLockModalProps> = ({
  mode,
  dateKey,
  onSwitchMode,
  onClose,
  onSuccess,
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [codeSentTo, setCodeSentTo] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setError('');
    setInfo('');
    setPassword('');
    setConfirmPassword('');
    if (mode !== 'forgot') setResetCode('');
  }, [mode, dateKey]);

  const title =
    mode === 'setup'
      ? 'Set Day-Lock Password'
      : mode === 'change'
      ? 'Change Day-Lock Password'
      : mode === 'disable-date'
      ? `Remove Lock for ${dateKey || 'day'}`
      : mode === 'forgot'
      ? 'Reset Lock Password via Email'
      : `Unlock ${dateKey || 'Locked Day'}`;

  const desc =
    mode === 'setup'
      ? 'Use a separate password (4–64 characters) to lock individual days in your journal.'
      : mode === 'change'
      ? 'Enter your current day-lock password and choose a new one.'
      : mode === 'disable-date'
      ? 'Confirm your day-lock password to permanently remove the lock from this date.'
      : mode === 'forgot'
      ? 'For security, Velvet Journal never emails old passwords in plain text. We send a 6-digit one-time reset code to your account email.'
      : 'Enter your day-lock password to view and edit entries on this date for this session.';

  const handleSendResetCode = async () => {
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await api.forgotDayLockPassword();
      setCodeSentTo(res.maskedEmail);
      setInfo(`6-digit reset code sent to ${res.maskedEmail}. Check your inbox (and spam folder).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset email.');
    } finally {
      setBusy(false);
    }
  };

  const handleAction = async () => {
    setError('');
    setInfo('');

    if (mode === 'setup') {
      if (password.length < 4) return setError('Password must be at least 4 characters.');
      if (password !== confirmPassword) return setError('Passwords do not match.');
      setBusy(true);
      try {
        const res = await api.setDayLockPassword(password);
        if (dateKey) {
          const locked = await api.toggleDayLock(dateKey, true);
          await onSuccess(locked.user, `Day-lock password saved and ${dateKey} locked`);
        } else {
          await onSuccess(res.user, 'Day-lock password saved');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not save lock password.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'change') {
      if (!currentPassword) return setError('Enter your current day-lock password.');
      if (password.length < 4) return setError('New password must be at least 4 characters.');
      if (password !== confirmPassword) return setError('New passwords do not match.');
      setBusy(true);
      try {
        const res = await api.setDayLockPassword(password, currentPassword);
        await onSuccess(res.user, 'Day-lock password changed');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not change lock password.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'unlock') {
      if (!password) return setError('Enter your day-lock password.');
      setBusy(true);
      try {
        const res = await api.unlockDay({ date: dateKey || undefined, password });
        await onSuccess(res.user, `${dateKey || 'Day'} unlocked for this session`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Incorrect day-lock password.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'disable-date') {
      if (!dateKey) return setError('Missing date.');
      if (!password) return setError('Enter your day-lock password.');
      setBusy(true);
      try {
        const res = await api.toggleDayLock(dateKey, false, password);
        await onSuccess(res.user, `Lock removed from ${dateKey}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not remove lock.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'forgot') {
      const cleanCode = resetCode.replace(/\s+/g, '');
      if (!/^\d{6}$/.test(cleanCode)) return setError('Enter the 6-digit reset code from your email.');
      if (password.length < 4) return setError('New password must be at least 4 characters.');
      if (password !== confirmPassword) return setError('New passwords do not match.');
      setBusy(true);
      try {
        const res = await api.resetDayLockPassword(cleanCode, password);
        await onSuccess(res.user, 'Day-lock password reset via email');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not reset password.');
      } finally {
        setBusy(false);
      }
    }
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 180 }} onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 380 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <span style={{ color: 'var(--accent)', display: 'flex' }}>
              {mode === 'unlock' ? <Unlock size={22} /> : mode === 'forgot' ? <Mail size={22} /> : <Lock size={22} />}
            </span>
            <h2 style={{ fontSize: 17 }}>{title}</h2>
          </div>
          <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <p className="settings-desc">{desc}</p>

        {mode === 'forgot' && (
          <>
            <button type="button" className="btn" disabled={busy} onClick={() => void handleSendResetCode()}>
              <Mail size={15} /> {codeSentTo ? 'Resend 6-digit code' : 'Send 6-digit code to my email'}
            </button>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              className="pd-input"
              placeholder="6-digit email code"
              value={resetCode}
              onChange={(e) => setResetCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
            />
          </>
        )}

        {mode === 'change' && (
          <input
            type={showPw ? 'text' : 'password'}
            className="pd-input"
            placeholder="Current day-lock password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        )}

        <div className="daylock-pw-wrap">
          <input
            type={showPw ? 'text' : 'password'}
            className="pd-input"
            placeholder={
              mode === 'unlock' || mode === 'disable-date'
                ? 'Day-lock password'
                : 'New day-lock password (4–64 chars)'
            }
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (mode === 'unlock' || mode === 'disable-date')) void handleAction();
            }}
          />
          <button
            type="button"
            className="daylock-eye-btn"
            onClick={() => setShowPw((v) => !v)}
            title={showPw ? 'Hide password' : 'Show password'}
          >
            {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>

        {(mode === 'setup' || mode === 'change' || mode === 'forgot') && (
          <input
            type={showPw ? 'text' : 'password'}
            className="pd-input"
            placeholder="Confirm new day-lock password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleAction();
            }}
          />
        )}

        {info && <p style={{ margin: 0, fontSize: 12, color: '#86efac', lineHeight: 1.45 }}>{info}</p>}
        {error && <p className="error-text" style={{ margin: 0 }}>{error}</p>}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'disable-date' ? 'btn-danger' : 'btn-primary'}`}
            disabled={busy}
            onClick={() => void handleAction()}
          >
            {mode === 'setup'
              ? dateKey
                ? 'Save & lock day'
                : 'Save lock password'
              : mode === 'change'
              ? 'Update password'
              : mode === 'disable-date'
              ? 'Remove lock'
              : mode === 'forgot'
              ? 'Reset password'
              : 'Unlock day'}
          </button>
        </div>

        {(mode === 'unlock' || mode === 'change' || mode === 'disable-date') && (
          <button
            type="button"
            className="daylock-link-btn"
            onClick={() => onSwitchMode('forgot')}
          >
            Forgot day-lock password? Get reset code via email
          </button>
        )}
      </div>
    </div>
  );
};
