import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, Unlock, X } from 'lucide-react';
import { api } from '../api';
import type { User } from '../types';

export type DayLockModalMode = 'setup' | 'unlock' | 'change' | 'disable-entry' | 'disable-date' | 'forgot';

interface DayLockModalProps {
  scope?: 'entry_lock' | 'day_lock' | 'past_edit';
  mode: DayLockModalMode;
  entryId?: string | null;
  entryTitle?: string | null;
  dateKey?: string | null;
  onSwitchMode: (mode: DayLockModalMode) => void;
  onClose: () => void;
  onSuccess: (user: User, message: string) => Promise<void>;
}

export const DayLockModal: React.FC<DayLockModalProps> = ({
  scope = 'entry_lock',
  mode,
  entryId,
  entryTitle,
  dateKey,
  onSwitchMode,
  onClose,
  onSuccess,
}) => {
  const isPast = scope === 'past_edit';
  const targetEntryLabel = entryTitle?.trim() ? `"${entryTitle.trim().slice(0, 36)}"` : 'this entry';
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
    return () => {
      // Never retain typed lock passwords in component memory after close/switch
      setCurrentPassword('');
      setPassword('');
      setConfirmPassword('');
      setResetCode('');
    };
  }, [mode, entryId, dateKey]);

  const isRemoveMode = mode === 'disable-entry' || mode === 'disable-date';
  const label = isPast ? 'Past-Date Edit Password' : 'Entry-Lock Password';
  const title =
    mode === 'setup'
      ? `Set ${label}`
      : mode === 'change'
      ? `Change ${label}`
      : isRemoveMode
      ? isPast
        ? 'Turn Off Past-Date Edit Lock'
        : `Remove Lock from Entry`
      : mode === 'forgot'
      ? `Reset ${label} via Email`
      : isPast
      ? 'Unlock Past-Date Editing'
      : `Unlock Entry`;

  const desc =
    mode === 'setup'
      ? isPast
        ? 'Set a separate password (4–64 chars). Past entries stay readable, and editing past dates requires this password.'
        : 'Use a separate password (4–64 characters) to lock individual entries in your journal without locking the whole day.'
      : mode === 'change'
      ? `Enter your current ${label.toLowerCase()} and choose a new one.`
      : isRemoveMode
      ? isPast
        ? 'Confirm your past-date edit password to allow editing past dates freely again.'
        : `Confirm your entry-lock password to permanently remove the lock from ${targetEntryLabel}.`
      : mode === 'forgot'
      ? 'For security, Velvet Journal never emails old passwords in plain text. We send a 6-digit one-time reset code to your account email.'
      : isPast
      ? 'Enter your past-date edit password to unlock editing of past dates for this session.'
      : `Enter your entry-lock password to view and edit ${targetEntryLabel} for this session. Other entries on the same day stay unlocked.`;

  const handleSendResetCode = async () => {
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = isPast ? await api.forgotPastEditPassword() : await api.forgotEntryLockPassword();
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
        if (isPast) {
          const res = await api.setPastEditPassword(password);
          await onSuccess(res.user, 'Past-date edit lock enabled');
        } else {
          const res = await api.setEntryLockPassword(password);
          if (entryId) {
            const locked = await api.toggleEntryLock(entryId, true);
            await onSuccess(locked.user, 'Entry-lock password saved and entry locked');
          } else {
            await onSuccess(res.user, 'Entry-lock password saved');
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not save lock password.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'change') {
      if (!currentPassword) return setError(`Enter your current ${label.toLowerCase()}.`);
      if (password.length < 4) return setError('New password must be at least 4 characters.');
      if (password !== confirmPassword) return setError('New passwords do not match.');
      setBusy(true);
      try {
        const res = isPast
          ? await api.setPastEditPassword(password, currentPassword)
          : await api.setEntryLockPassword(password, currentPassword);
        await onSuccess(res.user, `${label} changed`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not change lock password.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'unlock') {
      if (!password) return setError(`Enter your ${label.toLowerCase()}.`);
      setBusy(true);
      try {
        if (isPast) {
          const res = await api.unlockPastEdit(password);
          await onSuccess(res.user, 'Past-date editing unlocked for this session');
        } else {
          const res = await api.unlockEntry({ entryId: entryId || undefined, unlockAll: !entryId, password });
          await onSuccess(res.user, 'Entry unlocked for this session');
        }
      } catch (err) {
        setPassword('');
        setError(err instanceof Error ? err.message : `Incorrect ${label.toLowerCase()}.`);
      } finally {
        setBusy(false);
      }
      return;
    }

    if (isRemoveMode) {
      if (!password) return setError(`Enter your ${label.toLowerCase()}.`);
      setBusy(true);
      try {
        if (isPast) {
          const res = await api.disablePastEditLock(password);
          await onSuccess(res.user, 'Past-date edit lock turned off');
        } else {
          if (!entryId) return setError('Missing entry.');
          const res = await api.toggleEntryLock(entryId, false, password);
          await onSuccess(res.user, 'Lock removed from entry');
        }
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
        const res = isPast
          ? await api.resetPastEditPassword(cleanCode, password)
          : await api.resetEntryLockPassword(cleanCode, password);
        await onSuccess(res.user, `${label} reset via email`);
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
              autoComplete="one-time-code"
              data-lpignore="true"
              data-1p-ignore="true"
              spellCheck={false}
              className="pd-input"
              placeholder="6-digit email code"
              value={resetCode}
              onChange={(e) => setResetCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
            />
          </>
        )}

        {mode === 'change' && (
          <input
            type="text"
            name="vj_cur_gate_val"
            autoComplete="off"
            aria-autocomplete="none"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            data-lpignore="true"
            data-1p-ignore="true"
            data-bwignore="true"
            data-form-type="other"
            className={`pd-input ${showPw ? '' : 'secret-mask-input'}`}
            placeholder={`Current ${label.toLowerCase()}`}
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        )}

        <div className="daylock-pw-wrap">
          <input
            type="text"
            name="vj_gate_val"
            autoComplete="off"
            aria-autocomplete="none"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            data-lpignore="true"
            data-1p-ignore="true"
            data-bwignore="true"
            data-form-type="other"
            className={`pd-input ${showPw ? '' : 'secret-mask-input'}`}
            placeholder={
              mode === 'unlock' || isRemoveMode
                ? label
                : `New ${label.toLowerCase()} (4–64 chars)`
            }
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (mode === 'unlock' || isRemoveMode)) void handleAction();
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
            type="text"
            name="vj_confirm_gate_val"
            autoComplete="off"
            aria-autocomplete="none"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            data-lpignore="true"
            data-1p-ignore="true"
            data-bwignore="true"
            data-form-type="other"
            className={`pd-input ${showPw ? '' : 'secret-mask-input'}`}
            placeholder={`Confirm new ${label.toLowerCase()}`}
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
            className={`btn btn-sm ${isRemoveMode ? 'btn-danger' : 'btn-primary'}`}
            disabled={busy}
            onClick={() => void handleAction()}
          >
            {mode === 'setup'
              ? entryId
                ? 'Save & lock entry'
                : 'Save lock password'
              : mode === 'change'
              ? 'Update password'
              : isRemoveMode
              ? 'Remove lock'
              : mode === 'forgot'
              ? 'Reset password'
              : isPast
              ? 'Unlock editing'
              : 'Unlock entry'}
          </button>
        </div>

        {(mode === 'unlock' || mode === 'change' || isRemoveMode) && (
          <button
            type="button"
            className="daylock-link-btn"
            onClick={() => onSwitchMode('forgot')}
          >
            Forgot {label.toLowerCase()}? Get reset code via email
          </button>
        )}
      </div>
    </div>
  );
};
