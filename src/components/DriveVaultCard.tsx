import React, { useEffect, useState } from 'react';
import { Cloud, CloudOff, Copy, Download, KeyRound, Lock, RefreshCw, ShieldCheck, Unlock } from 'lucide-react';
import { api, isOfflineMode } from '../api';
import {
  changeDriveVaultPassword,
  disconnectDriveVault,
  isDriveVaultUnlocked,
  lockDriveVault,
  refreshDriveStatus,
  setupDriveVault,
  subscribeDriveSync,
  syncDriveNow,
  unlockDriveVault,
} from '../driveSync';
import type { DriveSyncState, GoogleAuthStatus, User } from '../types';

interface DriveVaultCardProps {
  user: User;
  googleStatus: GoogleAuthStatus | null;
  onUserUpdated: (user: User) => void;
  onRefreshData: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const PHASE_LABELS: Record<DriveSyncState['phase'], string> = {
  disconnected: 'Not connected',
  needs_setup: 'Setup required',
  vault_locked: 'Vault locked',
  idle: 'Unlocked & ready',
  syncing: 'Syncing…',
  offline_pending: 'Offline — pending',
  quota_full: 'Drive full',
  reconnect_required: 'Reconnect required',
  error: 'Sync error',
};

export const DriveVaultCard: React.FC<DriveVaultCardProps> = ({
  user,
  googleStatus,
  onUserUpdated,
  onRefreshData,
  onNotify,
}) => {
  const [syncState, setSyncState] = useState<DriveSyncState>({
    phase: 'disconnected',
    lastSyncedAt: null,
    pendingShards: 0,
    pendingMedia: 0,
    remoteBytes: 0,
    message: null,
    email: null,
  });
  const [busy, setBusy] = useState(false);

  // Setup Vault Password state
  const [setupPw, setSetupPw] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [recoveryKeyShown, setRecoveryKeyShown] = useState<string | null>(null);
  const [savedRecoveryAck, setSavedRecoveryAck] = useState(false);

  // Unlock Vault state
  const [unlockInput, setUnlockInput] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);

  // Change Vault Password state
  const [showChangePw, setShowChangePw] = useState(false);
  const [newVaultPw, setNewVaultPw] = useState('');
  const [newVaultPwConfirm, setNewVaultPwConfirm] = useState('');

  useEffect(() => {
    const unsub = subscribeDriveSync(setSyncState);
    if (!isOfflineMode()) {
      void refreshDriveStatus();
    }
    return unsub;
  }, [user.googleDriveConnected]);

  const handleConnect = () => {
    if (!googleStatus?.configured) {
      onNotify('Add GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET to .env and restart to connect Google Drive.', true);
      return;
    }
    window.location.href = api.getGoogleStartUrl('drive');
  };

  const handleSetupVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (setupPw.length < 8) {
      onNotify('Vault password must be at least 8 characters.', true);
      return;
    }
    if (setupPw !== setupConfirm) {
      onNotify('Passwords do not match.', true);
      return;
    }
    setBusy(true);
    try {
      const { recoveryKey } = await setupDriveVault(setupPw);
      setRecoveryKeyShown(recoveryKey);
      setSavedRecoveryAck(false);
      setSetupPw('');
      setSetupConfirm('');
      onNotify('Encrypted Drive vault created! Save your Recovery Key now.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not create vault', true);
    } finally {
      setBusy(false);
    }
  };

  const handleUnlockVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockInput.trim()) return;
    setBusy(true);
    try {
      await unlockDriveVault(unlockInput.trim(), useRecovery);
      setUnlockInput('');
      setUseRecovery(false);
      onNotify('Encrypted Drive vault unlocked');
      await syncDriveNow();
      await onRefreshData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unlock failed', true);
    } finally {
      setBusy(false);
    }
  };

  const handleSync = async (includeAllMedia = false) => {
    setBusy(true);
    try {
      const summary = await syncDriveNow({ includeAllMedia });
      if (summary.importedEntries > 0 || summary.conflictCopies > 0) {
        await onRefreshData();
      }
      onNotify(
        includeAllMedia
          ? `Migrated ${summary.uploadedShards} month(s) and ${summary.uploadedMedia} encrypted media file(s)`
          : 'Google Drive sync complete'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Sync failed', true);
    } finally {
      setBusy(false);
    }
  };

  const handleChangeVaultPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newVaultPw.length < 8) {
      onNotify('New Vault password must be at least 8 characters.', true);
      return;
    }
    if (newVaultPw !== newVaultPwConfirm) {
      onNotify('New passwords do not match.', true);
      return;
    }
    setBusy(true);
    try {
      await changeDriveVaultPassword(newVaultPw);
      setNewVaultPw('');
      setNewVaultPwConfirm('');
      setShowChangePw(false);
      onNotify('Vault password updated');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not change vault password', true);
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    if (
      !window.confirm(
        'Disconnect Google Drive? Your local entries and existing encrypted Drive backup files will NOT be deleted.'
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await disconnectDriveVault();
      const me = await api.me();
      if (me.user) onUserUpdated(me.user);
      onNotify('Google Drive disconnected');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not disconnect', true);
    } finally {
      setBusy(false);
    }
  };

  const downloadRecoveryKey = (rk: string) => {
    const content = [
      'Velvet Journal — Encrypted Google Drive Recovery Key',
      `Created: ${new Date().toISOString()}`,
      `Account: ${syncState.email || user.googleDriveEmail || user.email || 'Unknown'}`,
      '',
      `RECOVERY KEY: ${rk}`,
      '',
      'KEEP THIS FILE SAFE AND PRIVATE.',
      'Velvet Journal uses zero-knowledge AES-256-GCM encryption.',
      'Neither Velvet Journal nor Google can reset a forgotten Vault Password.',
      'This Recovery Key is the only way to unlock your encrypted Drive vault if you forget your password.',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'velvet-journal-recovery-key.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (isOfflineMode()) {
    return (
      <div style={{ background: 'var(--bg-card)', borderRadius: 12, padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13.5 }}>
          <CloudOff size={16} style={{ color: 'var(--text-muted)' }} />
          Encrypted Google Drive Sync
        </div>
        <p className="settings-desc" style={{ marginTop: 6 }}>
          Connect to your Velvet Journal server over HTTPS/localhost (or configure an OAuth server URL under{' '}
          <strong>Android &amp; PC Apps</strong>) to link your encrypted Google Drive vault (<code>appDataFolder</code>).
        </p>
      </div>
    );
  }

  return (
    <div style={{ background: 'var(--bg-card)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13.5 }}>
          <ShieldCheck size={17} style={{ color: 'var(--accent)' }} />
          Encrypted Google Drive Vault
        </div>
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            padding: '3px 8px',
            borderRadius: 999,
            background: 'var(--bg-hover)',
            color:
              syncState.phase === 'error' || syncState.phase === 'quota_full' || syncState.phase === 'reconnect_required'
                ? '#f87171'
                : 'var(--accent)',
          }}
        >
          {PHASE_LABELS[syncState.phase]}
        </span>
      </div>

      <p className="settings-desc" style={{ margin: 0 }}>
        Stores entries, compressed photos, and voice notes inside your <strong>own hidden Google Drive folder</strong>{' '}
        (<code>drive.appdata</code>), encrypted on-device with <strong>AES-256-GCM</strong>. Opening Google Drive
        directly cannot read anything without your Vault Password.
      </p>

      {syncState.email && (
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <span>
            <Cloud size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
            {syncState.email}
          </span>
          <span>Vault size: {formatBytes(syncState.remoteBytes)}</span>
          {syncState.lastSyncedAt && (
            <span>Last sync: {new Date(syncState.lastSyncedAt).toLocaleString()}</span>
          )}
        </div>
      )}

      {syncState.message && (
        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
          {syncState.message}
        </div>
      )}

      {/* One-time Recovery Key Display (shown immediately after vault creation) */}
      {recoveryKeyShown && (
        <div style={{ border: '1px solid var(--accent)', borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--accent)' }}>
            Save your one-time Recovery Key now!
          </div>
          <p className="settings-desc" style={{ margin: 0 }}>
            Neither Velvet Journal nor Google can reset a forgotten Vault Password. This key is the{' '}
            <strong>only</strong> way to unlock your Drive backup if you forget your password.
          </p>
          <code
            style={{
              display: 'block',
              textAlign: 'center',
              padding: '10px 8px',
              borderRadius: 8,
              background: 'var(--bg-primary)',
              fontSize: 13.5,
              fontWeight: 700,
              letterSpacing: 1,
              userSelect: 'all',
            }}
          >
            {recoveryKeyShown}
          </code>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                void navigator.clipboard?.writeText(recoveryKeyShown);
                onNotify('Recovery Key copied');
              }}
            >
              <Copy size={12} /> Copy
            </button>
            <button type="button" className="btn btn-sm" onClick={() => downloadRecoveryKey(recoveryKeyShown)}>
              <Download size={12} /> Download .txt
            </button>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={savedRecoveryAck}
              onChange={(e) => setSavedRecoveryAck(e.target.checked)}
            />
            I have saved my Recovery Key in a safe place
          </label>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={!savedRecoveryAck}
            onClick={() => {
              setRecoveryKeyShown(null);
              void handleSync(true);
            }}
          >
            Continue &amp; upload encrypted backup
          </button>
        </div>
      )}

      {/* Disconnected / Reconnect */}
      {(syncState.phase === 'disconnected' || syncState.phase === 'reconnect_required') && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={handleConnect}>
              <Cloud size={14} />{' '}
              {syncState.phase === 'reconnect_required' ? 'Reconnect Google Drive' : 'Connect Google Drive'}
            </button>
          </div>
          {googleStatus && !googleStatus.configured && (
            <div className="settings-desc" style={{ fontSize: 11.5, lineHeight: 1.5 }}>
              Server setup needed: enable the <strong>Google Drive API</strong> in Google Cloud Console, add
              <code> GOOGLE_CLIENT_ID</code> &amp; <code>GOOGLE_CLIENT_SECRET</code> to <code>.env</code>, and use
              redirect URI <code>{googleStatus.redirectUri}</code>.
            </div>
          )}
        </div>
      )}

      {/* Needs Vault Setup */}
      {syncState.phase === 'needs_setup' && !recoveryKeyShown && (
        <form onSubmit={(e) => void handleSetupVault(e)} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12, color: 'var(--text-primary)', fontWeight: 600 }}>
            Create your Vault Encryption Password (min. 8 characters)
          </div>
          <p className="settings-desc" style={{ margin: 0 }}>
            Keep this separate from your 4-digit quick PIN. Strong passphrases prevent offline brute-force attacks.
          </p>
          <input
            type="password"
            className="pd-input"
            placeholder="Strong Vault Password"
            autoComplete="new-password"
            value={setupPw}
            onChange={(e) => setSetupPw(e.target.value)}
          />
          <input
            type="password"
            className="pd-input"
            placeholder="Confirm Vault Password"
            autoComplete="new-password"
            value={setupConfirm}
            onChange={(e) => setSetupConfirm(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>
              <KeyRound size={13} /> Enable Encrypted Vault
            </button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void handleDisconnect()}>
              Disconnect
            </button>
          </div>
        </form>
      )}

      {/* Vault Locked */}
      {syncState.phase === 'vault_locked' && !recoveryKeyShown && (
        <form onSubmit={(e) => void handleUnlockVault(e)} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <input
            type={useRecovery ? 'text' : 'password'}
            className="pd-input"
            placeholder={useRecovery ? 'XXXX-XXXX-XXXX-XXXX-XXXX-XXXX' : 'Enter Vault Password'}
            autoComplete="off"
            value={unlockInput}
            onChange={(e) => setUnlockInput(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !unlockInput.trim()}>
              <Unlock size={13} /> Unlock &amp; sync
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setUseRecovery((v) => !v);
                setUnlockInput('');
              }}
            >
              {useRecovery ? 'Use password instead' : 'Use Recovery Key'}
            </button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void handleDisconnect()}>
              Disconnect
            </button>
          </div>
        </form>
      )}

      {/* Vault Unlocked Controls */}
      {isDriveVaultUnlocked() && !recoveryKeyShown && syncState.phase !== 'disconnected' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy || syncState.phase === 'syncing'}
              onClick={() => void handleSync(false)}
            >
              <RefreshCw size={13} /> {syncState.phase === 'syncing' ? 'Syncing…' : 'Sync now'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy || syncState.phase === 'syncing'}
              onClick={() => void handleSync(true)}
            >
              Migrate all data to Drive
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => setShowChangePw((v) => !v)}
            >
              Change Vault Password
            </button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => lockDriveVault()}>
              <Lock size={13} /> Lock vault
            </button>
            <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => void handleDisconnect()}>
              Disconnect
            </button>
          </div>

          {showChangePw && (
            <form
              onSubmit={(e) => void handleChangeVaultPassword(e)}
              style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 4 }}
            >
              <input
                type="password"
                className="pd-input"
                placeholder="New Vault Password (min 8 chars)"
                autoComplete="new-password"
                value={newVaultPw}
                onChange={(e) => setNewVaultPw(e.target.value)}
              />
              <input
                type="password"
                className="pd-input"
                placeholder="Confirm new Vault Password"
                autoComplete="new-password"
                value={newVaultPwConfirm}
                onChange={(e) => setNewVaultPwConfirm(e.target.value)}
              />
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>
                  Save new password
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setShowChangePw(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
