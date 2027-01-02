import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowUpFromLine,
  Bell,
  BookOpen,
  Calendar,
  Check,
  Edit2,
  Fingerprint,
  HelpCircle,
  Info,
  Languages,
  Lock,
  Palette,
  SlidersHorizontal,
  Smartphone,
  Smile,
  Sparkles,
  Star,
  Tag as TagIcon,
  Trash2,
  Type,
  User as UserIcon,
  X,
} from 'lucide-react';
import { api, isOfflineMode } from '../api';
import { signInWithGoogle } from '../firebase';
import {
  getNotificationPermission,
  getReminderStatus,
  openExactAlarmSettings,
  openNotificationSettings,
  requestNotificationPermission,
  sendDiaryNotification,
  syncDailyReminderSchedule,
  type ReminderNativeStatus,
} from '../notifications';
import {
  authenticateNativeBiometric,
  getAutoBiometricEnabled,
  getNativeBiometricEnabled,
  isCapacitorAndroidApp,
  isPlatformBiometricAvailable,
  registerBiometricDevice,
  setAutoBiometricEnabled,
  setNativeBiometricEnabled,
} from '../webauthn';
import {
  AVATAR_COLORS,
  DARK_THEMES,
  FONT_SIZES,
  FONTS,
  getFontStack,
  LANGUAGES,
  LIGHT_THEMES,
  LINE_SPACINGS,
  THEME_COLORS,
  WHATS_NEW,
} from '../constants';
import type { AuditLog, Entry, GeocodeCity, MailStatus, SessionInfo, Settings, SettingsSection, StorageStats, Tag, User, WebAuthnCredentialInfo } from '../types';
import { DiaryPdfModal } from './DiaryPdfModal';
import { MoodIcon } from './MoodIcon';
import { Toggle } from './Toggle';

interface SettingsOverlayProps {
  open: boolean;
  initialSection: SettingsSection;
  user: User;
  settings: Settings;
  tags: Tag[];
  entries?: Entry[];
  activeSessionsCount: number;
  totalEntries: number;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<Settings>) => Promise<void>;
  onResetFormatting: () => Promise<void>;
  onUserUpdated: (user: User) => void;
  onSignedOut: () => void;
  onOpenCreateTag: () => void;
  onEditTag: (tag: Tag) => void;
  onDeleteTag: (tag: Tag) => Promise<void>;
  onOpenPinSetup: () => void;
  onOpenPinChange: () => void;
  onOpenPinDisable: () => void;
  onOpenDayLockSetup: () => void;
  onOpenDayLockChange: () => void;
  onOpenDayLockForgot: () => void;
  onRelockAllDays: () => Promise<void>;
  onOpenPastEditSetup: () => void;
  onOpenPastEditChange: () => void;
  onOpenPastEditUnlock: () => void;
  onOpenPastEditDisable: () => void;
  onOpenPastEditForgot: () => void;
  onRelockPastEdit: () => Promise<void>;
  onOpenDeleteConfirm: () => void;
  onLockNow: () => Promise<void>;
  onSessionsCountChange: (cnt: number) => void;
  onRefreshData: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

const NAV_ITEMS: Array<{ id: SettingsSection; label: string; icon: React.ReactNode }> = [
  { id: 'appearance', label: 'Appearance', icon: <Palette size={16} /> },
  { id: 'notifications', label: 'Notifications', icon: <Bell size={16} /> },
  { id: 'security', label: 'Security', icon: <Lock size={16} /> },
  { id: 'language', label: 'Language', icon: <Languages size={16} /> },
  { id: 'formatting', label: 'Text formatting', icon: <Type size={16} /> },
  { id: 'entries', label: 'Pages', icon: <SlidersHorizontal size={16} /> },
  { id: 'mood', label: 'Mood', icon: <Smile size={16} /> },
  { id: 'tags', label: 'Tags', icon: <TagIcon size={16} /> },
  { id: 'calendar', label: 'Calendar', icon: <Calendar size={16} /> },
  { id: 'data', label: 'Data', icon: <ArrowUpFromLine size={16} /> },
  { id: 'whats-new', label: "What's New", icon: <Sparkles size={16} /> },
  { id: 'contact', label: 'Contact us', icon: <HelpCircle size={16} /> },
  { id: 'mobile', label: 'Mobile app', icon: <Smartphone size={16} /> },
  { id: 'about', label: 'About', icon: <Info size={16} /> },
  { id: 'rate', label: 'Rate app', icon: <Star size={16} /> },
];

const SECTION_ORDER: SettingsSection[] = [...NAV_ITEMS.map((item) => item.id), 'profile'];

function isSwipeBlockedTarget(target: EventTarget | null, boundary: HTMLElement | null): boolean {
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== boundary) {
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) {
      return true;
    }
    if (el.scrollWidth > el.clientWidth + 4) {
      const ov = getComputedStyle(el).overflowX;
      if (ov === 'auto' || ov === 'scroll') return true;
    }
    el = el.parentElement;
  }
  return false;
}

export const SettingsOverlay: React.FC<SettingsOverlayProps> = ({
  open,
  initialSection,
  user,
  settings,
  tags,
  entries = [],
  activeSessionsCount,
  totalEntries,
  onClose,
  onUpdateSettings,
  onResetFormatting,
  onUserUpdated,
  onSignedOut,
  onOpenCreateTag,
  onEditTag,
  onDeleteTag,
  onOpenPinSetup,
  onOpenPinChange,
  onOpenPinDisable,
  onOpenDayLockSetup,
  onOpenDayLockChange,
  onOpenDayLockForgot,
  onRelockAllDays,
  onOpenPastEditSetup,
  onOpenPastEditChange,
  onOpenPastEditUnlock,
  onOpenPastEditDisable,
  onOpenPastEditForgot,
  onRelockPastEdit,
  onOpenDeleteConfirm,
  onLockNow,
  onSessionsCountChange,
  onRefreshData,
  onNotify,
}) => {
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [slideDir, setSlideDir] = useState<'next' | 'prev' | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(user.name);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [contactMsg, setContactMsg] = useState('');
  const [rating, setRating] = useState(5);
  const [ratingNote, setRatingNote] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [syncUrl, setSyncUrl] = useState(() => localStorage.getItem('vj_server_url') || '');
  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<GeocodeCity[]>([]);
  const [savedCityLabel, setSavedCityLabel] = useState(() => {
    try {
      const raw = localStorage.getItem('vj_default_city');
      return raw ? JSON.parse(raw).label || '' : '';
    } catch {
      return '';
    }
  });
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [mailStatus, setMailStatus] = useState<MailStatus | null>(null);
  const [biometricCreds, setBiometricCreds] = useState<WebAuthnCredentialInfo[]>([]);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState<boolean | null>(null);
  const [autoBiometric, setAutoBiometric] = useState<boolean>(() => getAutoBiometricEnabled());
  const [nativeBioEnabled, setNativeBioEnabled] = useState<boolean>(() => getNativeBiometricEnabled());
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() => getNotificationPermission());
  const [reminderStatus, setReminderStatus] = useState<ReminderNativeStatus | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletePw, setDeletePw] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const isNativeAndroid = isCapacitorAndroidApp();
  const [autoLockMin, setAutoLockMin] = useState<number>(() => {
    const raw = Number(localStorage.getItem('vj_autolock_min') ?? '2');
    return Number.isFinite(raw) && [0, 1, 2, 5, 15].includes(raw) ? raw : 2;
  });

  const importJsonRef = useRef<HTMLInputElement>(null);
  const importZipRef = useRef<HTMLInputElement>(null);
  const importJourneyRef = useRef<HTMLInputElement>(null);
  const importDayOneRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number; blocked: boolean } | null>(null);

  const selectSection = (next: SettingsSection, dir: 'next' | 'prev' | null = null) => {
    if (next === section) return;
    setSlideDir(dir);
    setSection(next);
    if (panelRef.current) panelRef.current.scrollTop = 0;
  };

  useEffect(() => {
    if (!open) return;
    const activeBtn = navRef.current?.querySelector('.settings-nav-item.active') as HTMLElement | null;
    activeBtn?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [open, section]);

  const handlePanelTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    touchStartRef.current = {
      x: t.clientX,
      y: t.clientY,
      time: Date.now(),
      blocked: isSwipeBlockedTarget(e.target, panelRef.current),
    };
  };

  const handlePanelTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || start.blocked || e.changedTouches.length !== 1) return;
    const dt = Date.now() - start.time;
    if (dt > 700) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 55 || Math.abs(dx) <= Math.abs(dy) * 1.4) return;
    const idx = SECTION_ORDER.indexOf(section);
    if (idx === -1) return;
    if (dx < 0 && idx < SECTION_ORDER.length - 1) {
      selectSection(SECTION_ORDER[idx + 1], 'next');
    } else if (dx > 0 && idx > 0) {
      selectSection(SECTION_ORDER[idx - 1], 'prev');
    }
  };

  useEffect(() => {
    if (open) {
      setSlideDir(null);
      setSection(initialSection);
      setNameDraft(user.name);
      setEditingName(false);
    }
  }, [open, initialSection, user.name]);

  useEffect(() => {
    if (open && section === 'mobile') {
      const targetUrl = window.location.origin;
      QRCode.toDataURL(targetUrl, { width: 220, margin: 1 })
        .then(setQrDataUrl)
        .catch(() => setQrDataUrl(''));
    }
  }, [open, section]);

  useEffect(() => {
    if (open && section === 'security' && sessionsOpen) {
      api
        .getSessions()
        .then((res) => {
          setSessions(res.sessions);
          onSessionsCountChange(res.sessions.length);
        })
        .catch((err) => {
          onNotify(err instanceof Error ? err.message : 'Could not load active sessions', true);
        });
    }
    if (open && section === 'security' && auditOpen) {
      api
        .getAuditLogs()
        .then((res) => setAuditLogs(res.logs))
        .catch(() => setAuditLogs([]));
    }
    if (open && section === 'notifications') {
      void getReminderStatus().then((st) => {
        setReminderStatus(st);
        setNotifPerm(st.permission);
      });
    }
    if (open && section === 'security') {
      api
        .getMailStatus()
        .then(setMailStatus)
        .catch(() => setMailStatus(null));
      void isPlatformBiometricAvailable().then(setBiometricAvailable);
      setAutoBiometric(getAutoBiometricEnabled());
      setNativeBioEnabled(getNativeBiometricEnabled());
      if (!isOfflineMode()) {
        api
          .getWebAuthnCredentials()
          .then((res) => setBiometricCreds(res.credentials))
          .catch(() => setBiometricCreds([]));
      }
    }
    if (open && (section === 'data' || section === 'about')) {
      api
        .getStorageStats()
        .then(setStorageStats)
        .catch(() => setStorageStats(null));
    }
  }, [open, section, sessionsOpen, auditOpen]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const systemIsDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const fontStack = getFontStack(settings.fontFamily);

  const saveName = async () => {
    setEditingName(false);
    if (nameDraft.trim() === user.name) return;
    try {
      const res = await api.updateProfile({ name: nameDraft.trim() });
      onUserUpdated(res.user);
      onNotify('Name updated');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update name', true);
    }
  };

  const handleImport = async (format: 'json' | 'zip' | 'journey' | 'dayone', file?: File) => {
    if (!file) return;
    setImportBusy(true);
    try {
      const res = await api.importFile(format, file);
      await onRefreshData();
      onNotify(`Imported ${res.importedEntries} entr${res.importedEntries === 1 ? 'y' : 'ies'}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Import failed', true);
    } finally {
      setImportBusy(false);
    }
  };

  const handleToggleDailyReminder = async (next: boolean) => {
    await onUpdateSettings({ dailyReminder: next });
    if (next) {
      const perm = await requestNotificationPermission();
      setNotifPerm(perm);
      const st = await syncDailyReminderSchedule({ enabled: true, time: settings.reminderTime || '21:00' });
      if (st) setReminderStatus(st);
      if (perm === 'granted') {
        onNotify(`Daily reminder scheduled for ${settings.reminderTime}`);
      } else if (perm === 'denied') {
        onNotify(
          isNativeAndroid
            ? 'Notifications are blocked. Tap Open settings to enable them.'
            : 'Notifications are blocked in your browser settings.',
          true
        );
      }
    } else {
      const st = await syncDailyReminderSchedule({ enabled: false, time: settings.reminderTime || '21:00' });
      if (st) setReminderStatus(st);
      onNotify('Daily reminder turned off');
    }
  };

  const handleReminderTimeChange = async (nextTime: string) => {
    if (!nextTime) return;
    await onUpdateSettings({ reminderTime: nextTime });
    if (settings.dailyReminder && isNativeAndroid) {
      const st = await syncDailyReminderSchedule({ enabled: true, time: nextTime });
      if (st) setReminderStatus(st);
      onNotify(`Daily reminder updated to ${nextTime}`);
    }
  };

  const handleToggleNativeBiometric = async (next: boolean) => {
    if (next) {
      if (!user.pinEnabled) {
        onNotify('Enable a 4-digit PIN first as a backup unlock method.', true);
        return;
      }
      setBiometricBusy(true);
      try {
        const ok = await authenticateNativeBiometric('Verify to enable instant Fingerprint / Face Unlock');
        if (ok) {
          setNativeBiometricEnabled(true);
          setNativeBioEnabled(true);
          onNotify('Instant native Fingerprint / Face Unlock enabled');
        }
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Could not enable biometric lock', true);
      } finally {
        setBiometricBusy(false);
      }
    } else {
      setNativeBiometricEnabled(false);
      setNativeBioEnabled(false);
      onNotify('Native Fingerprint / Face Unlock disabled');
    }
  };

  const handleRegisterBiometric = async () => {
    if (!user.pinEnabled) {
      onNotify('Set up a 4-digit PIN first as a backup unlock method.', true);
      return;
    }
    setBiometricBusy(true);
    try {
      const res = await registerBiometricDevice();
      onUserUpdated(res.user);
      const list = await api.getWebAuthnCredentials();
      setBiometricCreds(list.credentials);
      onNotify('Fingerprint / Face unlock enabled on this device');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not enable biometric unlock', true);
    } finally {
      setBiometricBusy(false);
    }
  };

  const handleRemoveBiometric = async (cred: WebAuthnCredentialInfo) => {
    setBiometricBusy(true);
    try {
      const res = await api.deleteWebAuthnCredential(cred.id);
      onUserUpdated(res.user);
      setBiometricCreds((prev) => prev.filter((c) => c.id !== cred.id));
      onNotify('Biometric device removed');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not remove biometric device', true);
    } finally {
      setBiometricBusy(false);
    }
  };

  const initials = (user.name || user.email || 'P').trim().charAt(0).toUpperCase();

  return (
    <div className="settings-overlay">
      <div className="settings-click-away" onClick={onClose} />
      <div className="settings-drawer" role="dialog" aria-modal="true" aria-label="Settings">
        {/* Settings Left Rail */}
        <div className="settings-nav" ref={navRef}>
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`settings-nav-item ${section === item.id ? 'active' : ''}`}
              onClick={() => selectSection(item.id, null)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
          <div className="settings-nav-spacer" />
          {/* NO "Last Chance Sale -30%" upsell — 100% Free Forever! */}
          <button
            type="button"
            className={`settings-nav-item ${section === 'profile' ? 'active' : ''}`}
            onClick={() => selectSection('profile', null)}
          >
            <UserIcon size={16} />
            <span>Profile</span>
          </button>
        </div>

        {/* Settings Active Panel */}
        <div
          className="settings-panel"
          ref={panelRef}
          onTouchStart={handlePanelTouchStart}
          onTouchEnd={handlePanelTouchEnd}
        >
          <button
            type="button"
            className="icon-btn settings-panel-close"
            onClick={onClose}
            aria-label="Close settings"
            title="Close settings (Esc)"
          >
            <X size={18} />
          </button>
          <div
            key={section}
            className={
              slideDir === 'next'
                ? 'settings-panel-body slide-next'
                : slideDir === 'prev'
                ? 'settings-panel-body slide-prev'
                : 'settings-panel-body'
            }
          >
          {section === 'appearance' && (
            <>
              <h2>Appearance</h2>
              <div className="setting-row">
                <span className="setting-row-title">Theme mode</span>
                <select
                  className="pd-select"
                  value={settings.themeMode}
                  onChange={(e) =>
                    void onUpdateSettings({ themeMode: e.target.value as Settings['themeMode'] })
                  }
                >
                  <option value="system">System</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </div>
              <p className="settings-desc">
                The app theme will follow the system settings.
                <br />
                Current system theme:{' '}
                <strong style={{ color: 'var(--accent)' }}>{systemIsDark ? 'Dark' : 'Light'}</strong>.
              </p>

              <h3>Light</h3>
              <div className="theme-grid">
                {LIGHT_THEMES.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    className={`theme-choice ${settings.lightTheme === th.id ? 'active' : ''}`}
                    onClick={() => void onUpdateSettings({ lightTheme: th.id, themeMode: 'light' })}
                  >
                    <span className="theme-preview-box" style={{ background: th.bg }}>
                      <span className="theme-preview-bar" style={{ background: 'var(--accent)' }} />
                      <span className="theme-preview-line" style={{ background: th.line, marginTop: 4 }} />
                      <span className="theme-preview-line" style={{ background: th.line, width: '75%' }} />
                    </span>
                    <span>{th.label}</span>
                  </button>
                ))}
              </div>

              <h3>Dark</h3>
              <div className="theme-grid">
                {DARK_THEMES.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    className={`theme-choice ${settings.darkTheme === th.id ? 'active' : ''}`}
                    onClick={() => void onUpdateSettings({ darkTheme: th.id, themeMode: 'dark' })}
                  >
                    <span className="theme-preview-box" style={{ background: th.bg }}>
                      <span className="theme-preview-bar" style={{ background: 'var(--accent)' }} />
                      <span className="theme-preview-line" style={{ background: th.line, marginTop: 4 }} />
                      <span className="theme-preview-line" style={{ background: th.line, width: '75%' }} />
                    </span>
                    <span>{th.label}</span>
                  </button>
                ))}
              </div>

              <h3>Theme color</h3>
              <div className="accent-grid">
                {THEME_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`accent-swatch ${settings.themeColor === c.id ? 'active' : ''}`}
                    style={{ background: c.hex }}
                    title={c.label}
                    aria-label={c.label}
                    onClick={() => void onUpdateSettings({ themeColor: c.id })}
                  >
                    {settings.themeColor === c.id && <Check size={17} strokeWidth={3} />}
                  </button>
                ))}
              </div>
            </>
          )}

          {section === 'notifications' && (
            <>
              <h2>Notifications</h2>
              <div className="setting-row">
                <span className="setting-row-title">Daily reminder</span>
                <Toggle
                  checked={settings.dailyReminder}
                  onChange={(v) => void handleToggleDailyReminder(v)}
                  ariaLabel="Daily reminder"
                />
              </div>
              <div className="setting-row">
                <span className="setting-row-title">Reminder time</span>
                <input
                  type="time"
                  className="editor-date-input"
                  value={settings.reminderTime}
                  disabled={!settings.dailyReminder}
                  onChange={(e) => void handleReminderTimeChange(e.target.value)}
                />
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <span className="setting-row-title">
                    {isNativeAndroid ? 'Android notification permission' : 'Browser / PWA permission'}
                  </span>
                  <span className="setting-row-desc">
                    {notifPerm === 'granted'
                      ? isNativeAndroid
                        ? 'Notifications allowed — reminders pop up even when the app is closed.'
                        : 'Notifications allowed — reminders will fire once a day if you have not written yet.'
                      : notifPerm === 'denied'
                      ? isNativeAndroid
                        ? 'Notifications are blocked. Enable them in Android App Settings.'
                        : 'Notifications are blocked. Enable them in your browser or phone site settings.'
                      : notifPerm === 'unsupported'
                      ? 'This device does not support system notifications.'
                      : 'Allow notifications so Velvet Journal can remind you daily.'}
                  </span>
                </div>
                {notifPerm === 'default' && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={async () => {
                      const p = await requestNotificationPermission();
                      setNotifPerm(p);
                      if (p === 'granted' && settings.dailyReminder && isNativeAndroid) {
                        const st = await syncDailyReminderSchedule({
                          enabled: true,
                          time: settings.reminderTime || '21:00',
                        });
                        if (st) setReminderStatus(st);
                      }
                      onNotify(p === 'granted' ? 'Notifications enabled' : 'Permission not granted', p !== 'granted');
                    }}
                  >
                    Allow
                  </button>
                )}
                {notifPerm === 'denied' && isNativeAndroid && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void openNotificationSettings()}
                  >
                    Open settings
                  </button>
                )}
                {notifPerm === 'granted' && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={async () => {
                      const ok = await sendDiaryNotification(
                        'Velvet Journal',
                        'Daily reminder test — your streak stays alive when you write today!'
                      );
                      onNotify(ok ? 'Test notification sent' : 'Could not display notification', !ok);
                    }}
                  >
                    Send test
                  </button>
                )}
              </div>
              {isNativeAndroid && settings.dailyReminder && reminderStatus && !reminderStatus.exactAlarmAllowed && (
                <div className="setting-row">
                  <div className="setting-row-text">
                    <span className="setting-row-title">Exact reminder timing</span>
                    <span className="setting-row-desc">
                      Allow Alarms &amp; reminders so your notification fires at the exact minute on Android 14+.
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void openExactAlarmSettings()}
                  >
                    Allow
                  </button>
                </div>
              )}
              <p className="settings-desc">
                {isNativeAndroid
                  ? settings.dailyReminder
                    ? `Android alarm scheduled for ${settings.reminderTime} daily (skipped if you already wrote today).` +
                      (reminderStatus?.nextTriggerAt
                        ? ` Next: ${new Date(reminderStatus.nextTriggerAt).toLocaleString()}.`
                        : '')
                    : 'Turn on Daily reminder to receive a native Android notification even when the app is closed.'
                  : `Keep Velvet Journal open or installed as a Windows / Android app to receive a daily reminder at ${settings.reminderTime}.`}
              </p>
            </>
          )}

          {section === 'security' && (
            <>
              <h2>Security</h2>
              <div className="setting-row">
                <span className="setting-row-title">PIN-code</span>
                <Toggle
                  checked={user.pinEnabled}
                  onChange={(next) => {
                    if (next) onOpenPinSetup();
                    else onOpenPinDisable();
                  }}
                  ariaLabel="PIN-code"
                />
              </div>
              {user.pinEnabled && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-sm" onClick={onOpenPinChange}>
                    Change PIN
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => void onLockNow()}>
                    <Lock size={13} /> Lock now
                  </button>
                </div>
              )}

              <div className="settings-divider" />
              <div className="setting-row">
                <div className="setting-row-text">
                  <span className="setting-row-title">Per-Page Lock</span>
                  <span className="setting-row-desc">
                    {user.entryLockEnabled || user.dayLockEnabled
                      ? `Separate password active • ${(user.lockedEntryIds || []).length} locked page${(user.lockedEntryIds || []).length === 1 ? '' : 's'}`
                      : 'Lock individual pages with a separate changeable password — other pages on the same day stay unlocked.'}
                  </span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {!(user.entryLockEnabled || user.dayLockEnabled) ? (
                  <button type="button" className="btn btn-sm btn-primary" onClick={onOpenDayLockSetup}>
                    <Lock size={13} /> Set lock password
                  </button>
                ) : (
                  <>
                    <button type="button" className="btn btn-sm" onClick={onOpenDayLockChange}>
                      Change lock password
                    </button>
                    <button type="button" className="btn btn-sm" onClick={onOpenDayLockForgot}>
                      Reset via email
                    </button>
                    {(user.unlockedEntryIds || []).length > 0 && (
                      <button type="button" className="btn btn-sm" onClick={() => void onRelockAllDays()}>
                        <Lock size={13} /> Re-lock all pages
                      </button>
                    )}
                  </>
                )}
              </div>
              {mailStatus && (
                <p className="setting-row-desc" style={{ margin: 0 }}>
                  {mailStatus.configured
                    ? `Email recovery ready (${mailStatus.provider === 'resend' ? 'Resend' : 'SMTP'}) — sends a 6-digit one-time reset code.`
                    : 'Email recovery not configured yet. Add Gmail App Password (SMTP_HOST, SMTP_USER, SMTP_PASS) or RESEND_API_KEY to .env on the server.'}
                </p>
              )}

              <div className="settings-divider" />
              <div className="setting-row">
                <div className="setting-row-text">
                  <span className="setting-row-title">Past-Date Edit Lock</span>
                  <span className="setting-row-desc">
                    {user.pastEditLockEnabled
                      ? user.pastEditUnlocked
                        ? 'Past dates are currently unlocked for editing in this session.'
                        : 'Past entries are read-only review. Future dates are always locked until they arrive.'
                      : 'Keep past dates readable while protecting edits with an individual password. Future dates are always locked.'}
                  </span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {!user.pastEditLockEnabled ? (
                  <button type="button" className="btn btn-sm btn-primary" onClick={onOpenPastEditSetup}>
                    <Lock size={13} /> Enable &amp; set edit password
                  </button>
                ) : (
                  <>
                    {user.pastEditUnlocked ? (
                      <button type="button" className="btn btn-sm" onClick={() => void onRelockPastEdit()}>
                        <Lock size={13} /> Lock past edits
                      </button>
                    ) : (
                      <button type="button" className="btn btn-sm btn-primary" onClick={onOpenPastEditUnlock}>
                        Unlock past edits
                      </button>
                    )}
                    <button type="button" className="btn btn-sm" onClick={onOpenPastEditChange}>
                      Change edit password
                    </button>
                    <button type="button" className="btn btn-sm" onClick={onOpenPastEditForgot}>
                      Reset via email
                    </button>
                    <button type="button" className="btn btn-sm btn-danger" onClick={onOpenPastEditDisable}>
                      Turn off
                    </button>
                  </>
                )}
              </div>

              <div className="setting-row">
                <div className="setting-row-text">
                  <span className="setting-row-title">Auto-lock when idle or leaving app</span>
                  <span className="setting-row-desc">
                    Passwords are never auto-saved. Automatically re-locks PIN, locked entries &amp; past-date edit mode on tab close/refresh, backgrounding (&gt;10s), or inactivity.
                  </span>
                </div>
                <select
                  className="pd-select"
                  value={autoLockMin}
                  onChange={(e) => {
                    const mins = Number(e.target.value);
                    setAutoLockMin(mins);
                    localStorage.setItem('vj_autolock_min', String(mins));
                    window.dispatchEvent(new CustomEvent('vj:autolock-change', { detail: mins }));
                    onNotify(mins === 0 ? 'Idle auto-lock turned off (tab close still re-locks)' : `Auto-lock set to ${mins} min`);
                  }}
                >
                  <option value={1}>1 min</option>
                  <option value={2}>2 min</option>
                  <option value={5}>5 min</option>
                  <option value={15}>15 min</option>
                  <option value={0}>Off</option>
                </select>
              </div>

              <div className="setting-row" style={{ alignItems: 'flex-start' }}>
                <div className="setting-row-text">
                  <span className="setting-row-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Fingerprint size={15} style={{ color: 'var(--accent)' }} />
                    Fingerprint / Face Unlock
                  </span>
                  <span className="setting-row-desc">
                    {isNativeAndroid && isOfflineMode()
                      ? 'Instant offline Android AppLock (native BiometricPrompt — no passkey delay). 4-digit PIN stays as backup.'
                      : 'Fast device-bound Windows Hello, Face ID, Touch ID, or Android biometrics (4-digit PIN stays as backup). If you added this device earlier, remove and re-add once to skip the passkey picker.'}
                  </span>
                  {!user.pinEnabled && (
                    <span className="setting-row-desc" style={{ color: 'var(--accent)', marginTop: 4 }}>
                      Enable a 4-digit PIN above first to register this device.
                    </span>
                  )}
                  {isOfflineMode() && !isNativeAndroid && (
                    <span className="setting-row-desc" style={{ color: 'var(--text-muted)', marginTop: 4 }}>
                      Offline browser mode uses your 4-digit PIN. Native Android APK and online HTTPS support biometrics.
                    </span>
                  )}
                  {!(isOfflineMode() && !isNativeAndroid) && biometricAvailable === false && (
                    <span className="setting-row-desc" style={{ color: 'var(--text-muted)', marginTop: 4 }}>
                      No built-in fingerprint, face unlock, or Windows Hello sensor detected on this device.
                    </span>
                  )}
                </div>
                {isNativeAndroid && isOfflineMode() ? (
                  <Toggle
                    checked={nativeBioEnabled}
                    onChange={(next) => void handleToggleNativeBiometric(next)}
                    ariaLabel="Native Android Fingerprint / Face Unlock"
                  />
                ) : (
                  <button
                    type="button"
                    className={`btn btn-sm ${biometricCreds.length === 0 ? 'btn-primary' : ''}`}
                    style={{ flexShrink: 0 }}
                    disabled={biometricBusy || !user.pinEnabled || isOfflineMode() || biometricAvailable === false}
                    onClick={() => void handleRegisterBiometric()}
                  >
                    {biometricBusy
                      ? 'Waiting…'
                      : biometricCreds.length > 0
                      ? 'Add device'
                      : 'Enable'}
                  </button>
                )}
              </div>
              {(biometricCreds.length > 0 || (isNativeAndroid && isOfflineMode() && nativeBioEnabled)) && (
                <div className="setting-row">
                  <div className="setting-row-text">
                    <span className="setting-row-title">Auto-prompt on lock screen</span>
                    <span className="setting-row-desc">
                      Automatically trigger Fingerprint / Face / Windows Hello as soon as Velvet Journal locks (like mobile AppLock).
                    </span>
                  </div>
                  <Toggle
                    checked={autoBiometric}
                    onChange={(next) => {
                      setAutoBiometric(next);
                      setAutoBiometricEnabled(next);
                      onNotify(next ? 'Auto-prompt biometrics turned on' : 'Auto-prompt biometrics turned off');
                    }}
                    ariaLabel="Auto-prompt biometrics on lock screen"
                  />
                </div>
              )}
              {biometricCreds.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: -4 }}>
                  {biometricCreds.map((c) => (
                    <div
                      key={c.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 12.5,
                        padding: '7px 10px',
                        borderRadius: 9,
                        border: '1px solid var(--border)',
                        background: 'var(--bg-elevated)',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600 }}>{c.deviceLabel}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {c.rpId} • Added {new Date(c.createdAt).toLocaleDateString()}
                          {c.lastUsedAt ? ` • Last used ${new Date(c.lastUsedAt).toLocaleDateString()}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        disabled={biometricBusy}
                        onClick={() => void handleRemoveBiometric(c)}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                className="setting-row"
                style={{ border: 'none', background: 'transparent', padding: '4px 0', width: '100%' }}
                onClick={() => setSessionsOpen((v) => !v)}
              >
                <div className="setting-row-text" style={{ textAlign: 'left' }}>
                  <span className="setting-row-title">Active sessions</span>
                  <span className="setting-row-desc">Where your account is signed in</span>
                </div>
                <span style={{ fontWeight: 600, color: 'var(--accent)', fontSize: 13.5 }}>
                  {activeSessionsCount}
                </span>
              </button>

              {sessionsOpen && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      style={{
                        background: 'var(--bg-card)',
                        borderRadius: 9,
                        padding: '9px 11px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <div className="setting-row-text">
                        <span className="setting-row-title" style={{ fontSize: 12.5 }}>
                          {s.deviceLabel} {s.isCurrent ? '(this device)' : ''}
                        </span>
                        <span className="setting-row-desc">
                          Active {new Date(s.lastActiveAt).toLocaleString()}
                          {s.expiresAt ? ` • Expires ${new Date(s.expiresAt).toLocaleDateString()}` : ''}
                        </span>
                      </div>
                      {!s.isCurrent && (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={async () => {
                            try {
                              const res = await api.revokeSession(s.id);
                              setSessions((prev) => prev.filter((x) => x.id !== s.id));
                              onSessionsCountChange(res.activeSessions);
                              onNotify('Session revoked');
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'Revoke failed', true);
                            }
                          }}
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {!user.isGuest && user.email && user.hasPassword !== false && (
                <>
                  <div className="settings-divider" />
                  <h3>Change password</h3>
                  <input
                    type="password"
                    name="vj-acct-cur-pw"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    className="pd-input"
                    placeholder="Current password"
                    value={curPw}
                    onChange={(e) => setCurPw(e.target.value)}
                  />
                  <input
                    type="password"
                    name="vj-acct-new-pw"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    className="pd-input"
                    placeholder="New password (8+ chars, letters & numbers)"
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                  />
                  <div>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={!curPw || !newPw || pwBusy}
                      onClick={async () => {
                        setPwBusy(true);
                        try {
                          await api.changePassword(curPw, newPw);
                          setCurPw('');
                          setNewPw('');
                          onNotify('Password updated & other sessions revoked');
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Password update failed', true);
                        } finally {
                          setPwBusy(false);
                        }
                      }}
                    >
                      Update password
                    </button>
                  </div>
                </>
              )}

              {!isOfflineMode() && (
                <>
                  <div className="settings-divider" />
                  <button
                    type="button"
                    className="setting-row"
                    style={{ border: 'none', background: 'transparent', padding: '4px 0', width: '100%' }}
                    onClick={() => setAuditOpen((v) => !v)}
                  >
                    <div className="setting-row-text" style={{ textAlign: 'left' }}>
                      <span className="setting-row-title">Security audit log</span>
                      <span className="setting-row-desc">Recent sign-ins, PIN locks, exports &amp; changes</span>
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>
                      {auditOpen ? 'Hide' : 'View'}
                    </span>
                  </button>
                  {auditOpen && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
                      {auditLogs.length === 0 ? (
                        <p className="settings-desc">No security events recorded yet.</p>
                      ) : (
                        auditLogs.map((ev) => (
                          <div key={ev.id} style={{ background: 'var(--bg-card)', borderRadius: 8, padding: '7px 10px', fontSize: 11.5 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                              <strong style={{ color: 'var(--accent)' }}>{ev.action}</strong>
                              <span style={{ color: 'var(--text-muted)' }}>{new Date(ev.createdAt).toLocaleString()}</span>
                            </div>
                            {ev.detail && <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{ev.detail}</div>}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {section === 'language' && (
            <>
              <h2>Language</h2>
              <div className="setting-row-text">
                <span className="setting-row-title">Language</span>
                <select
                  className="pd-select"
                  style={{ width: '100%', marginTop: 4 }}
                  value={settings.language}
                  onChange={(e) => void onUpdateSettings({ language: e.target.value })}
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <span className="setting-row-desc" style={{ marginTop: 4 }}>
                  Choose your preferred language
                </span>
              </div>

              <div className="setting-row">
                <div className="setting-row-text">
                  <span className="setting-row-title">Right-to-left text direction</span>
                  <span className="setting-row-desc">
                    Enables right-to-left text input without changing the interface layout
                  </span>
                </div>
                <Toggle
                  checked={settings.rtlText}
                  onChange={(v) => void onUpdateSettings({ rtlText: v })}
                  ariaLabel="Right-to-left text direction"
                />
              </div>

              <p className="settings-desc">
                Want to help improve translations for this free diary app? Share translation notes anytime.
              </p>
              <div>
                <button type="button" className="btn btn-sm" onClick={() => selectSection('contact', null)}>
                  Write
                </button>
              </div>
            </>
          )}

          {section === 'formatting' && (
            <>
              <h2>Text formatting</h2>
              <div className="formatting-preview" style={{ fontFamily: fontStack }}>
                <h4 style={{ fontSize: `${Math.max(15, settings.fontSize + 1)}px` }}>A quiet evening</h4>
                <p style={{ fontSize: `${settings.fontSize}px`, lineHeight: settings.lineSpacing }}>
                  The rain stopped just before sunset, and the whole street smelled of wet leaves.
                </p>
              </div>

              <div className="setting-row">
                <span className="setting-row-title">Font</span>
                <select
                  className="pd-select"
                  value={settings.fontFamily}
                  onChange={(e) => void onUpdateSettings({ fontFamily: e.target.value })}
                >
                  {FONTS.map((f) => (
                    <option key={f.name} value={f.name}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="setting-row">
                <span className="setting-row-title">Font size</span>
                <select
                  className="pd-select"
                  value={settings.fontSize}
                  onChange={(e) => void onUpdateSettings({ fontSize: Number(e.target.value) })}
                >
                  {FONT_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-row-text">
                  <span className="setting-row-title">Line spacing</span>
                  <span className="setting-row-desc">The space between the lines</span>
                </div>
                <select
                  className="pd-select"
                  value={settings.lineSpacing}
                  onChange={(e) => void onUpdateSettings({ lineSpacing: Number(e.target.value) })}
                >
                  {LINE_SPACINGS.map((ls) => (
                    <option key={ls} value={ls}>
                      {ls}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-sm" onClick={() => void onResetFormatting()}>
                  Reset
                </button>
              </div>
            </>
          )}

          {section === 'entries' && (
            <>
              <h2>Pages</h2>
              <h3>Feed</h3>
              <div className="setting-row">
                <span className="setting-row-title">Entry order</span>
                <select
                  className="pd-select"
                  value={settings.entryOrder}
                  onChange={(e) =>
                    void onUpdateSettings({ entryOrder: e.target.value as Settings['entryOrder'] })
                  }
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="updated">Recently updated</option>
                </select>
              </div>

              <div className="setting-row">
                <span className="setting-row-title">Show time on entry card</span>
                <Toggle
                  checked={settings.showTimeOnCard}
                  onChange={(v) => void onUpdateSettings({ showTimeOnCard: v })}
                />
              </div>
              <div className="setting-row">
                <span className="setting-row-title">Show day of the week</span>
                <Toggle
                  checked={settings.showDayOfWeek}
                  onChange={(v) => void onUpdateSettings({ showDayOfWeek: v })}
                />
              </div>
              <div className="setting-row">
                <span className="setting-row-title">Show tags on entry card</span>
                <Toggle
                  checked={settings.showTagsOnCard}
                  onChange={(v) => void onUpdateSettings({ showTagsOnCard: v })}
                />
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <span className="setting-row-title">Show “On this day” entries in the feed</span>
                  <span className="setting-row-desc">A card in the feed with entries from earlier years</span>
                </div>
                <Toggle
                  checked={settings.showOnThisDay}
                  onChange={(v) => void onUpdateSettings({ showOnThisDay: v })}
                />
              </div>
              <div className="setting-row" style={{ opacity: settings.showOnThisDay ? 1 : 0.45 }}>
                <div className="setting-row-text">
                  <span className="setting-row-title">More “On this day” entries</span>
                  <span className="setting-row-desc">Show entries from a month and six months ago</span>
                </div>
                <Toggle
                  checked={settings.moreOnThisDay}
                  disabled={!settings.showOnThisDay}
                  onChange={(v) => void onUpdateSettings({ moreOnThisDay: v })}
                />
              </div>

              <h3>Page screen</h3>
              <div className="setting-row">
                <span className="setting-row-title">Always show the title field</span>
                <Toggle
                  checked={settings.alwaysShowTitle}
                  onChange={(v) => void onUpdateSettings({ alwaysShowTitle: v })}
                />
              </div>
              <div className="setting-row">
                <span className="setting-row-title">Check spelling</span>
                <Toggle
                  checked={settings.checkSpelling}
                  onChange={(v) => void onUpdateSettings({ checkSpelling: v })}
                />
              </div>
            </>
          )}

          {section === 'mood' && (
            <>
              <h2>Mood</h2>
              <div className="setting-row">
                <div className="setting-row-text">
                  <span className="setting-row-title">Track mood</span>
                  <span className="setting-row-desc">Use mood tracking</span>
                </div>
                <Toggle
                  checked={settings.trackMood}
                  onChange={(v) => void onUpdateSettings({ trackMood: v })}
                />
              </div>
              <p className="settings-desc">
                You can switch mood tracking off entirely. You won&apos;t be able to add a mood to entries, and
                mood won&apos;t appear in statistics. Moods you&apos;ve already set are kept.
              </p>

              <h3>Mood style</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {[0, 1, 2, 3, 4, 5].map((styleIdx) => (
                  <button
                    key={styleIdx}
                    type="button"
                    className="mood-style-row"
                    onClick={() => void onUpdateSettings({ moodStyle: styleIdx })}
                  >
                    <span className="mood-style-icons">
                      {[1, 2, 3, 4, 5].map((m) => (
                        <MoodIcon key={m} mood={m} styleIndex={styleIdx} size={24} />
                      ))}
                    </span>
                    <span className={`mood-radio ${settings.moodStyle === styleIdx ? 'active' : ''}`}>
                      {settings.moodStyle === styleIdx && <Check size={12} strokeWidth={3} />}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}

          {section === 'tags' && (
            <>
              <h2>Tags</h2>
              <div className="setting-row">
                <div className="setting-row-text">
                  <span className="setting-row-title">Show tags</span>
                  <span className="setting-row-desc">Use tags</span>
                </div>
                <Toggle
                  checked={settings.showTags}
                  onChange={(v) => void onUpdateSettings({ showTags: v })}
                />
              </div>
              <p className="settings-desc">
                You can switch tags off entirely. You won&apos;t be able to add tags to entries or sort entries
                by tag. Tags already on entries are kept, but hidden.
              </p>

              {tags.length === 0 ? (
                <div className="empty-state" style={{ padding: '26px 8px' }}>
                  <div className="empty-state-icon">
                    <TagIcon size={36} strokeWidth={1.6} />
                  </div>
                  <h2 style={{ fontSize: 17 }}>You have no tags</h2>
                  <p style={{ fontSize: 12.5, marginBottom: 12 }}>Create tags to catalog your entries</p>
                  <button type="button" className="btn btn-sm" onClick={onOpenCreateTag}>
                    Create tag
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {tags.map((tg) => (
                    <div
                      key={tg.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        background: 'var(--bg-card)',
                        borderRadius: 9,
                        padding: '8px 10px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span className="tag-chip" style={{ background: tg.color }}>
                          {tg.name}
                        </span>
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {tg.entryCount || 0}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          onClick={() => onEditTag(tg)}
                          title="Edit tag"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn danger"
                          style={{ width: 28, height: 28 }}
                          onClick={() => void onDeleteTag(tg)}
                          title="Delete tag"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                  <div>
                    <button type="button" className="btn btn-sm" onClick={onOpenCreateTag}>
                      Create tag
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {section === 'calendar' && (
            <>
              <h2>Calendar</h2>
              <div className="setting-row">
                <div className="setting-row-text">
                  <span className="setting-row-title">View</span>
                  <span className="setting-row-desc">How much of the calendar is shown at once</span>
                </div>
                <select
                  className="pd-select"
                  value={settings.calendarView}
                  onChange={(e) =>
                    void onUpdateSettings({ calendarView: e.target.value as Settings['calendarView'] })
                  }
                >
                  <option value="month">Month</option>
                  <option value="week">Week</option>
                  <option value="year">Year</option>
                </select>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <span className="setting-row-title">Open calendar on startup</span>
                  <span className="setting-row-desc">Open the calendar instead of the feed</span>
                </div>
                <Toggle
                  checked={settings.openCalendarOnStartup}
                  onChange={(v) => void onUpdateSettings({ openCalendarOnStartup: v })}
                />
              </div>
              <div className="setting-row">
                <span className="setting-row-title">First day of the week</span>
                <select
                  className="pd-select"
                  value={settings.firstDayOfWeek}
                  onChange={(e) =>
                    void onUpdateSettings({
                      firstDayOfWeek: e.target.value as Settings['firstDayOfWeek'],
                    })
                  }
                >
                  <option value="auto">Automatic</option>
                  <option value="sunday">Sunday</option>
                  <option value="monday">Monday</option>
                  <option value="saturday">Saturday</option>
                </select>
              </div>
            </>
          )}

          {section === 'data' && (
            <>
              <h2>Data</h2>
              <p className="settings-desc" style={{ paddingRight: 32 }}>
                {isOfflineMode()
                  ? 'Your pages, tags, and voice notes are saved privately on this device.'
                  : 'Your pages, tags, and voice notes are saved automatically to your database.'}
              </p>

              <h3>Export</h3>
              <div className="setting-row-text">
                <span className="setting-row-title">Download your diary</span>
                <span className="setting-row-desc">
                  Choose a cover &amp; inner page theme and download all your unlocked diary pages as a print-ready PDF book.
                </span>
                <div style={{ marginTop: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => setPdfModalOpen(true)}
                  >
                    <BookOpen size={14} /> Download your diary
                  </button>
                </div>
              </div>

              <div className="setting-row-text">
                <span className="setting-row-title">Full backup</span>
                <span className="setting-row-desc">
                  Export all diary data including entries, tags, settings, and voice notes.
                </span>
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  {!isOfflineMode() && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        void api
                          .downloadExport('zip')
                          .catch((err) => onNotify(err instanceof Error ? err.message : 'Export failed', true))
                      }
                    >
                      Export ZIP
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      void api
                        .downloadExport('json')
                        .catch((err) => onNotify(err instanceof Error ? err.message : 'Export failed', true))
                    }
                  >
                    Export JSON
                  </button>
                </div>
              </div>

              <div className="settings-divider" />

              <h3>Live Weather City (Open-Meteo)</h3>
              <p className="settings-desc">
                {savedCityLabel ? `Current default: ${savedCityLabel}` : 'No default city set (uses browser location if allowed).'}
              </p>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="pd-input"
                  placeholder="Search city (e.g. Mumbai)"
                  value={cityQuery}
                  onChange={(e) => setCityQuery(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === 'Enter' && cityQuery.trim().length >= 2) {
                      try {
                        const r = await api.searchCities(cityQuery.trim());
                        setCityResults(r.results);
                      } catch (err) {
                        onNotify(err instanceof Error ? err.message : 'City lookup failed', true);
                      }
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    try {
                      const r = await api.searchCities(cityQuery.trim());
                      setCityResults(r.results);
                      if (r.results.length === 0) onNotify('No matching cities found', true);
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'City lookup failed', true);
                    }
                  }}
                >
                  Find
                </button>
              </div>
              {cityResults.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {cityResults.map((c) => (
                    <button
                      key={`${c.lat}-${c.lon}`}
                      type="button"
                      className="tag-popover-item"
                      style={{ background: 'var(--bg-card)' }}
                      onClick={() => {
                        localStorage.setItem('vj_default_city', JSON.stringify(c));
                        setSavedCityLabel(c.label);
                        setCityResults([]);
                        setCityQuery('');
                        onNotify(`Weather city set to ${c.label}`);
                      }}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              )}

              {storageStats && (
                <>
                  <div className="settings-divider" />
                  <h3>Real Storage Usage</h3>
                  <div className="stats-cards-row">
                    <div className="stat-card">
                      <div className="stat-card-value">{(storageStats.dbBytes / 1024).toFixed(1)} KB</div>
                      <div className="stat-card-label">Database size</div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-card-value">{(storageStats.uploadsBytes / 1024).toFixed(1)} KB</div>
                      <div className="stat-card-label">{storageStats.totalAudio} voice note{storageStats.totalAudio === 1 ? '' : 's'}</div>
                    </div>
                  </div>
                </>
              )}

              <div className="settings-divider" />

              <h3>Start Fresh</h3>
              <p className="settings-desc">
                Remove all starter/existing entries, tags, and attachments so your journal contains only new real data you write.
              </p>
              <div>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={async () => {
                    if (!window.confirm('Delete ALL entries, tags, and attachments to start with a completely empty journal?')) return;
                    try {
                      await api.clearAllData();
                      await onRefreshData();
                      const fresh = await api.getStorageStats().catch(() => null);
                      setStorageStats(fresh);
                      onNotify('Journal cleared — ready for your real entries!');
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'Could not clear data', true);
                    }
                  }}
                >
                  Clear all data &amp; start fresh
                </button>
              </div>

              <div className="settings-divider" />

              <h3>Import</h3>
              <p className="settings-desc">
                Select JSON if you exported entries before, or ZIP for a full backup with tags and attached
                files.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  disabled={importBusy}
                  onClick={() => importJsonRef.current?.click()}
                >
                  Import JSON
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={importBusy}
                  onClick={() => importZipRef.current?.click()}
                >
                  Import ZIP
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={importBusy}
                  onClick={() => importJourneyRef.current?.click()}
                >
                  Import Journey
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={importBusy}
                  onClick={() => importDayOneRef.current?.click()}
                >
                  Import Day One
                </button>
                <input
                  ref={importJsonRef}
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={(e) => {
                    void handleImport('json', e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={importZipRef}
                  type="file"
                  accept=".zip,application/zip"
                  hidden
                  onChange={(e) => {
                    void handleImport('zip', e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={importJourneyRef}
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={(e) => {
                    void handleImport('journey', e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={importDayOneRef}
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={(e) => {
                    void handleImport('dayone', e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>
            </>
          )}

          {section === 'whats-new' && (
            <>
              <h2>What&apos;s New</h2>
              {WHATS_NEW.map((rel) => (
                <div
                  key={rel.version}
                  style={{ background: 'var(--bg-card)', borderRadius: 10, padding: 13 }}
                >
                  <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 4 }}>{rel.version}</div>
                  <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                    {rel.items.map((it) => (
                      <li key={it}>{it}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </>
          )}

          {section === 'contact' && (
            <>
              <h2>Contact us</h2>
              <p className="settings-desc">
                Send a note, bug report, or translation contribution. Notes are stored privately in your local
                database.
              </p>
              <textarea
                className="pd-textarea"
                placeholder="Write your message…"
                value={contactMsg}
                onChange={(e) => setContactMsg(e.target.value)}
              />
              <div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!contactMsg.trim()}
                  onClick={async () => {
                    try {
                      await api.createIdea({ message: contactMsg.trim(), category: 'contact' });
                      setContactMsg('');
                      onNotify('Message saved. Thank you!');
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'Could not save message', true);
                    }
                  }}
                >
                  Send message
                </button>
              </div>
            </>
          )}

          {section === 'mobile' && (
            <>
              <h2>Android &amp; PC Apps</h2>
              <p className="settings-desc" style={{ textAlign: 'center' }}>
                Install Velvet Journal on Android, Windows PC, or via the Microsoft Store package. Scan this QR
                code on your phone over Wi-Fi to connect or install the app.
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onNotify('Android: install the APK from android/ or Chrome → Add to Home screen')}
                >
                  Android APK
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onNotify('Windows PC: run npm run desktop or build MSIX for Microsoft Store')}
                >
                  Windows / Store
                </button>
              </div>
              {qrDataUrl && (
                <div className="qr-box">
                  <img src={qrDataUrl} alt="QR code to open Velvet Journal on mobile" />
                </div>
              )}
              <div className="settings-divider" />
              <div className="setting-row-text">
                <span className="setting-row-title">Optional PC Sync Server URL</span>
                <span className="setting-row-desc">
                  On Android APK, leave blank for standalone offline storage or enter your PC URL (e.g. http://192.168.1.10:3456).
                </span>
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  <input
                    className="pd-input"
                    placeholder="Offline (default)"
                    value={syncUrl}
                    onChange={(e) => setSyncUrl(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      if (syncUrl.trim()) localStorage.setItem('vj_server_url', syncUrl.trim());
                      else localStorage.removeItem('vj_server_url');
                      onNotify('Server preference saved — reload to apply');
                    }}
                  >
                    Apply
                  </button>
                </div>
              </div>
            </>
          )}

          {section === 'about' && (
            <>
              <h2>About</h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <img src="/icon.svg" alt="Velvet Journal" width={42} height={42} style={{ borderRadius: 11 }} />
                <div>
                  <div style={{ fontWeight: 700 }}>Velvet Journal — Free Edition</div>
                  <div className="settings-desc">Version 2.2.0 • Hardened Security • Android, PC &amp; Store ready</div>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-card-value">{totalEntries}</div>
                <div className="stat-card-label">
                  {isOfflineMode() ? 'Entries stored offline on device' : 'Total saved entries in SQLite'}
                </div>
              </div>
              <p className="settings-desc">
                Free, private, open-architecture personal journal with rich text editing, voice notes, mood
                analytics, tags, backup/import, and PIN security.
              </p>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <a className="btn btn-sm" href="/privacy.html" target="_blank" rel="noreferrer">
                  Privacy Policy
                </a>
                <a className="btn btn-sm" href="/terms.html" target="_blank" rel="noreferrer">
                  Terms
                </a>
                <a className="btn btn-sm" href="/support.html" target="_blank" rel="noreferrer">
                  Help &amp; Support
                </a>
                <a className="btn btn-sm" href="/offline.html" target="_blank" rel="noreferrer">
                  Offline Status
                </a>
              </div>
            </>
          )}

          {section === 'rate' && (
            <>
              <h2>Rate app</h2>
              <p className="settings-desc">How are you enjoying your free Velvet Journal?</p>
              <div style={{ display: 'flex', gap: 6 }}>
                {[1, 2, 3, 4, 5].map((st) => (
                  <button
                    key={st}
                    type="button"
                    className="icon-btn"
                    onClick={() => setRating(st)}
                    aria-label={`${st} stars`}
                  >
                    <Star
                      size={24}
                      fill={st <= rating ? 'var(--accent)' : 'none'}
                      style={{ color: st <= rating ? 'var(--accent)' : 'var(--text-muted)' }}
                    />
                  </button>
                ))}
              </div>
              <textarea
                className="pd-textarea"
                placeholder="Optional note…"
                value={ratingNote}
                onChange={(e) => setRatingNote(e.target.value)}
              />
              <div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={async () => {
                    try {
                      await api.createIdea({
                        category: 'rating',
                        rating,
                        message: ratingNote.trim() || `Rated ${rating}/5 stars`,
                      });
                      setRatingNote('');
                      onNotify(`Thanks for rating ${rating}/5 stars!`);
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'Could not save rating', true);
                    }
                  }}
                >
                  Save rating
                </button>
              </div>
            </>
          )}

          {section === 'profile' && (
            <>
              <h2>Profile</h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <button
                  type="button"
                  className="profile-avatar"
                  style={{ background: user.avatarColor }}
                  onClick={() => setShowColorPicker((v) => !v)}
                  title="Change avatar color"
                >
                  {user.avatarUrl ? <img src={user.avatarUrl} alt="Avatar" /> : initials}
                </button>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => avatarInputRef.current?.click()}
                  >
                    Upload photo
                  </button>
                  {user.avatarUrl && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={async () => {
                        try {
                          const res = await api.removeAvatar();
                          onUserUpdated(res.user);
                          onNotify('Avatar removed');
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Could not remove avatar', true);
                        }
                      }}
                    >
                      Remove
                    </button>
                  )}
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    hidden
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      try {
                        const res = await api.uploadAvatar(f);
                        onUserUpdated(res.user);
                        onNotify('Avatar updated');
                      } catch (err) {
                        onNotify(err instanceof Error ? err.message : 'Upload failed', true);
                      }
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              {showColorPicker && (
                <div className="accent-grid">
                  {AVATAR_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`accent-swatch ${user.avatarColor === hex ? 'active' : ''}`}
                      style={{ background: hex, borderRadius: '50%' }}
                      onClick={async () => {
                        try {
                          const res = await api.updateProfile({ avatarColor: hex });
                          onUserUpdated(res.user);
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Could not update color', true);
                        }
                      }}
                    >
                      {user.avatarColor === hex && <Check size={14} />}
                    </button>
                  ))}
                </div>
              )}

              <div>
                <div className="setting-row-desc" style={{ marginBottom: 4 }}>Name</div>
                {editingName ? (
                  <input
                    className="profile-name-input"
                    autoFocus
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onBlur={() => void saveName()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void saveName();
                      if (e.key === 'Escape') {
                        setNameDraft(user.name);
                        setEditingName(false);
                      }
                    }}
                  />
                ) : (
                  <div className="profile-name-row">
                    <span style={{ fontSize: 13.5, color: user.name ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                      {user.name || 'Set name'}
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      onClick={() => setEditingName(true)}
                      aria-label="Edit name"
                    >
                      <Edit2 size={14} />
                    </button>
                  </div>
                )}
              </div>

              <div className="profile-two-col">
                <div className="setting-row-text">
                  <span className="setting-row-desc">Gender</span>
                  <select
                    className="pd-select"
                    value={user.gender}
                    onChange={async (e) => {
                      try {
                        const res = await api.updateProfile({ gender: e.target.value });
                        onUserUpdated(res.user);
                      } catch (err) {
                        onNotify(err instanceof Error ? err.message : 'Could not save gender', true);
                      }
                    }}
                  >
                    <option value="">Select</option>
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Non-binary">Non-binary</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                </div>
                <div className="setting-row-text">
                  <span className="setting-row-desc">Age</span>
                  <select
                    className="pd-select"
                    value={user.age}
                    onChange={async (e) => {
                      try {
                        const res = await api.updateProfile({ age: e.target.value });
                        onUserUpdated(res.user);
                      } catch (err) {
                        onNotify(err instanceof Error ? err.message : 'Could not save age', true);
                      }
                    }}
                  >
                    <option value="">Select</option>
                    <option value="Under 18">Under 18</option>
                    <option value="18–24">18–24</option>
                    <option value="25–34">25–34</option>
                    <option value="35–44">35–44</option>
                    <option value="45–54">45–54</option>
                    <option value="55+">55+</option>
                  </select>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row-text" style={{ minWidth: 0 }}>
                  <span className="setting-row-title">User ID</span>
                  <span className="setting-row-desc" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {user.id.slice(0, 13)}…
                  </span>
                </div>
                <button
                  type="button"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--accent)',
                    fontSize: 13,
                    fontWeight: 500,
                  }}
                  onClick={() => {
                    void navigator.clipboard?.writeText(user.id);
                    onNotify('User ID copied');
                  }}
                >
                  Copy
                </button>
              </div>

              <div>
                <div className="setting-row-desc" style={{ marginBottom: 4 }}>Connected accounts</div>
                <div className="google-row">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 13.5, minWidth: 0 }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
                      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.9 3.5 14.7 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z" />
                    </svg>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {user.googleLinked && user.googleEmail ? user.googleEmail : 'Google'}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={async () => {
                      if (user.googleLinked) {
                        try {
                          const res = await api.unlinkGoogle();
                          onUserUpdated(res.user);
                          onNotify('Google account unlinked');
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Could not unlink Google', true);
                        }
                        return;
                      }
                      try {
                        const fb = await signInWithGoogle({ forceSelect: true });
                        const res = await api.firebaseLink(fb.idToken);
                        onUserUpdated(res.user);
                        onNotify(`Google account linked (${fb.email})`);
                      } catch (err) {
                        onNotify(err instanceof Error ? err.message : 'Could not link Google account', true);
                      }
                    }}
                  >
                    {user.googleLinked ? 'Unlink' : 'Link'}
                  </button>
                </div>
              </div>

              <div className="settings-divider" />

              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    try {
                      await api.logout();
                      try {
                        for (let i = localStorage.length - 1; i >= 0; i--) {
                          const k = localStorage.key(i);
                          if (k && k.startsWith('vj_draft_')) localStorage.removeItem(k);
                        }
                      } catch {
                        // ignore storage cleanup errors
                      }
                      onSignedOut();
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'Sign out failed', true);
                    }
                  }}
                >
                  Sign out
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => {
                    if (user.pinEnabled) {
                      onOpenDeleteConfirm();
                      return;
                    }
                    setDeletePw('');
                    setDeleteConfirmOpen(true);
                  }}
                >
                  Delete account
                </button>
              </div>
              {deleteConfirmOpen && !user.pinEnabled && (
                <div
                  style={{
                    marginTop: 8,
                    padding: 12,
                    borderRadius: 10,
                    border: '1px solid var(--danger, #e53935)',
                    background: 'var(--bg-elevated)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 600 }}>
                    Permanently delete your account and all diary entries?
                  </span>
                  {user.hasPassword && !isOfflineMode() && (
                    <input
                      type="password"
                      className="pd-input"
                      autoComplete="current-password"
                      placeholder="Enter your account password to confirm"
                      value={deletePw}
                      onChange={(e) => setDeletePw(e.target.value)}
                    />
                  )}
                  {!user.hasPassword && !user.isGuest && !isOfflineMode() && (
                    <input
                      type="text"
                      className="pd-input"
                      placeholder="Type DELETE to confirm"
                      value={deletePw}
                      onChange={(e) => setDeletePw(e.target.value)}
                    />
                  )}
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      disabled={
                        deleteBusy ||
                        (Boolean(user.hasPassword) && !isOfflineMode() && !deletePw) ||
                        (!user.hasPassword &&
                          !user.isGuest &&
                          !isOfflineMode() &&
                          deletePw.trim().toUpperCase() !== 'DELETE')
                      }
                      onClick={async () => {
                        setDeleteBusy(true);
                        try {
                          await api.deleteAccount(
                            '',
                            user.hasPassword ? deletePw : '',
                            !user.hasPassword && !user.isGuest ? deletePw.trim().toUpperCase() : ''
                          );
                          try {
                            for (let i = localStorage.length - 1; i >= 0; i--) {
                              const k = localStorage.key(i);
                              if (k && k.startsWith('vj_draft_')) localStorage.removeItem(k);
                            }
                          } catch {
                            // ignore storage cleanup errors
                          }
                          setDeleteConfirmOpen(false);
                          setDeletePw('');
                          onSignedOut();
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Could not delete account', true);
                        } finally {
                          setDeleteBusy(false);
                        }
                      }}
                    >
                      {deleteBusy ? 'Deleting…' : 'Confirm delete'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={deleteBusy}
                      onClick={() => {
                        setDeleteConfirmOpen(false);
                        setDeletePw('');
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
          </div>
        </div>
      </div>

      <DiaryPdfModal
        open={pdfModalOpen}
        entries={entries}
        defaultAuthor={user.name}
        onClose={() => setPdfModalOpen(false)}
        onNotify={onNotify}
      />
    </div>
  );
};
