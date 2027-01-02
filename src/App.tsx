import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { registerPlugin } from '@capacitor/core';
import { Calendar, Globe, Lock, Menu, Plus, Settings as SettingsIcon, SlidersHorizontal } from 'lucide-react';
import { api, isOfflineMode, setOnLockedHandler } from './api';
import { signOutFirebase } from './firebase';
import {
  getLastReminderDate,
  isCapacitorAndroidNotifications,
  sendDiaryNotification,
  setLastReminderDate,
  syncDailyReminderSchedule,
} from './notifications';
import {
  getAutoBiometricEnabled,
  getNativeBiometricEnabled,
  isCapacitorAndroidApp,
  unlockWithBiometrics,
} from './webauthn';
import { AuthScreen } from './components/AuthScreen';
import { DayLockModal, type DayLockModalMode } from './components/DayLockModal';
import { EntriesView } from './components/EntriesView';
import { IdeaModal } from './components/IdeaModal';
import { PinLockOverlay } from './components/PinLockOverlay';
import { Sidebar } from './components/Sidebar';
import { TagModal } from './components/TagModal';

const CalendarView = React.lazy(() =>
  import('./components/CalendarView').then((m) => ({ default: m.CalendarView }))
);
const ExploreView = React.lazy(() =>
  import('./components/ExploreView').then((m) => ({ default: m.ExploreView }))
);
const SettingsOverlay = React.lazy(() =>
  import('./components/SettingsOverlay').then((m) => ({ default: m.SettingsOverlay }))
);
import { APP_NAME, t } from './constants';
import type {
  ActiveView,
  Entry,
  Settings,
  SettingsSection,
  StatsResponse,
  Tag,
  User,
} from './types';

const NativeAppExit = registerPlugin<{ exitApp(): Promise<{ ok: boolean }> }>('AppExit');

interface Toast {
  id: number;
  msg: string;
  isError?: boolean;
  actionLabel?: string;
  onAction?: () => void;
}

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function localDateKey(d = new Date()): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function localIsoNow(d = new Date()): string {
  return `${localDateKey(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export const App: React.FC = () => {
  const now = new Date();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [activeSessions, setActiveSessions] = useState(1);
  const [allowGuestMode, setAllowGuestMode] = useState(false);

  const [activeView, setActiveView] = useState<ActiveView>('entries');
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [filterDate, setFilterDate] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [entries, setEntries] = useState<Entry[]>([]);
  const [allEntriesForCal, setAllEntriesForCal] = useState<Entry[]>([]);
  const favoriteCount = useMemo(
    () => allEntriesForCal.filter((e) => e.isFavorite && !e.deletedAt).length,
    [allEntriesForCal]
  );
  const [onThisDay, setOnThisDay] = useState<Entry[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [statsPeriod, setStatsPeriod] = useState<'month' | 'year' | 'all'>('month');
  const [statsYear, setStatsYear] = useState(now.getFullYear());
  const [statsMonth, setStatsMonth] = useState(now.getMonth() + 1);

  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('appearance');
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [editingTag, setEditingTag] = useState<Tag | null>(null);
  const [attachTagToEntryId, setAttachTagToEntryId] = useState<string | null>(null);
  const [ideaModalOpen, setIdeaModalOpen] = useState(false);
  const [pinMode, setPinMode] = useState<'setup' | 'change-current' | 'change-new' | 'disable' | 'confirm-delete' | null>(null);
  const [dayLockModal, setDayLockModal] = useState<{
    scope?: 'entry_lock' | 'day_lock' | 'past_edit';
    mode: DayLockModalMode;
    entryId?: string | null;
    entryTitle?: string | null;
    dateKey?: string | null;
  } | null>(null);
  const [pendingCurrentPin, setPendingCurrentPin] = useState('');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const lastReminderDayRef = useRef<string>('');
  const lastBackPressRef = useRef<number>(0);
  const loadEntriesSeqRef = useRef<number>(0);
  const edgeSwipeRef = useRef<{ x: number; y: number; time: number; edge: 'left' | 'right' } | null>(null);
  const topSwipeRef = useRef<{ x: number; y: number; time: number; blocked: boolean } | null>(null);
  const TOP_VIEW_ORDER: Array<'entries' | 'calendar' | 'explore'> = ['entries', 'calendar', 'explore'];

  const notify = useCallback(
    (
      msg: string,
      isError = false,
      opts?: { actionLabel?: string; onAction?: () => void; durationMs?: number }
    ) => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [
        ...prev,
        { id, msg, isError, actionLabel: opts?.actionLabel, onAction: opts?.onAction },
      ]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((x) => x.id !== id));
      }, opts?.durationMs ?? 3200);
    },
    []
  );

  // Unified mobile edge-swipe & Android back handler: walks back stack first,
  // then exits cleanly on the second edge-swipe at root within 2.5 seconds.
  const handleBackOrExit = useCallback((): boolean => {
    if (pinMode) {
      setPendingCurrentPin('');
      setPinMode(null);
      return true;
    }
    if (dayLockModal) {
      setDayLockModal(null);
      return true;
    }
    if (ideaModalOpen) {
      setIdeaModalOpen(false);
      return true;
    }
    if (tagModalOpen) {
      setTagModalOpen(false);
      setEditingTag(null);
      setAttachTagToEntryId(null);
      return true;
    }
    if (settingsOpen) {
      setSettingsOpen(false);
      return true;
    }
    if (mobileMenuOpen) {
      setMobileMenuOpen(false);
      return true;
    }
    // Allow CalendarView (or any subview) to close its open entry first
    const backEv = new CustomEvent('vj:back', { cancelable: true });
    window.dispatchEvent(backEv);
    if (backEv.defaultPrevented) {
      return true;
    }
    if (selectedEntryId) {
      setSelectedEntryId(null);
      return true;
    }
    if (activeView !== 'entries' && !(user?.pinEnabled && user?.isLocked)) {
      setActiveView('entries');
      setSelectedTagId(null);
      setFilterDate(null);
      setSelectedEntryId(null);
      return true;
    }
    const nowMs = Date.now();
    if (nowMs - lastBackPressRef.current <= 2500) {
      lastBackPressRef.current = 0;
      return false;
    }
    lastBackPressRef.current = nowMs;
    notify('Swipe back again to exit (1/2)', false, { durationMs: 2500 });
    return true;
  }, [
    pinMode,
    dayLockModal,
    ideaModalOpen,
    tagModalOpen,
    settingsOpen,
    mobileMenuOpen,
    selectedEntryId,
    activeView,
    user?.pinEnabled,
    user?.isLocked,
    notify,
  ]);

  useEffect(() => {
    const win = window as unknown as { __vjHandleBack?: () => boolean };
    win.__vjHandleBack = handleBackOrExit;
    return () => {
      if (win.__vjHandleBack === handleBackOrExit) delete win.__vjHandleBack;
    };
  }, [handleBackOrExit]);

  const handleBodyTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (window.innerWidth > 720 || e.touches.length !== 1) {
      edgeSwipeRef.current = null;
      topSwipeRef.current = null;
      return;
    }
    const t = e.touches[0];
    // Corner / screen-edge swipe (left or right edge <= 24px) handles back & app exit
    if (t.clientX <= 24 || t.clientX >= window.innerWidth - 24) {
      edgeSwipeRef.current = {
        x: t.clientX,
        y: t.clientY,
        time: Date.now(),
        edge: t.clientX <= 24 ? 'left' : 'right',
      };
      topSwipeRef.current = null;
      return;
    }
    edgeSwipeRef.current = null;
    if (
      settingsOpen ||
      tagModalOpen ||
      ideaModalOpen ||
      dayLockModal ||
      pinMode ||
      selectedEntryId ||
      (activeView !== 'entries' && activeView !== 'calendar' && activeView !== 'explore')
    ) {
      topSwipeRef.current = null;
      return;
    }
    let el = e.target instanceof HTMLElement ? e.target : null;
    let blocked = false;
    while (el && el !== e.currentTarget) {
      const tag = el.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        el.isContentEditable ||
        el.classList.contains('editor-pane') ||
        el.classList.contains('sidebar')
      ) {
        blocked = true;
        break;
      }
      if (el.scrollWidth > el.clientWidth + 4) {
        const ov = getComputedStyle(el).overflowX;
        if (ov === 'auto' || ov === 'scroll') {
          blocked = true;
          break;
        }
      }
      el = el.parentElement;
    }
    topSwipeRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), blocked };
  };

  const handleBodyTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const edgeStart = edgeSwipeRef.current;
    edgeSwipeRef.current = null;
    if (edgeStart && e.changedTouches.length === 1 && Date.now() - edgeStart.time <= 700) {
      const t = e.changedTouches[0];
      const dx = t.clientX - edgeStart.x;
      const dy = t.clientY - edgeStart.y;
      const inward = edgeStart.edge === 'left' ? dx : -dx;
      if (inward >= 60 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        const handled = handleBackOrExit();
        if (!handled) {
          if (isCapacitorAndroidApp()) {
            void NativeAppExit.exitApp().catch(() => {});
          } else {
            notify('Use your browser tab close or home button to exit.');
          }
        }
        return;
      }
    }

    const start = topSwipeRef.current;
    topSwipeRef.current = null;
    if (!start || start.blocked || e.changedTouches.length !== 1) return;
    if (Date.now() - start.time > 700) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 65 || Math.abs(dx) <= Math.abs(dy) * 1.5) return;
    const idx = TOP_VIEW_ORDER.indexOf(activeView as 'entries' | 'calendar' | 'explore');
    if (idx === -1) return;
    if (dx < 0 && idx < TOP_VIEW_ORDER.length - 1) {
      const next = TOP_VIEW_ORDER[idx + 1];
      setActiveView(next);
      setSelectedEntryId(null);
      if (next !== 'entries') setFilterDate(null);
    } else if (dx > 0 && idx > 0) {
      const prev = TOP_VIEW_ORDER[idx - 1];
      setActiveView(prev);
      setSelectedEntryId(null);
      if (prev === 'entries') setSelectedTagId(null);
    }
  };

  // Live online / offline detector banner + auto-close mobile drawer on breakpoint resize
  useEffect(() => {
    const onOffline = () => {
      setIsOnline(false);
      notify('No internet — continuing offline', true);
    };
    const onOnline = () => {
      setIsOnline(true);
      notify('Back online');
    };
    const onResize = () => {
      if (window.innerWidth <= 720) setMobileMenuOpen(false);
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('resize', onResize);
    };
  }, [notify]);

  // Global 423 Locked handler — immediately displays PIN lock gate!
  useEffect(() => {
    setOnLockedHandler(() => {
      setUser((prev) => (prev ? { ...prev, isLocked: true } : prev));
    });
    return () => setOnLockedHandler(null);
  }, []);

  // Register offline-ready service worker (required for Android PWA & Microsoft Store PWABuilder)
  useEffect(() => {
    if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  // Apply live theme + accent color attributes & sync mobile status/navigation bar color
  useEffect(() => {
    const root = document.documentElement;
    const syncBarColor = (fallback: string) => {
      const barColor = getComputedStyle(root).getPropertyValue('--bg-shell').trim() || fallback;
      let meta = document.querySelector('meta[name="theme-color"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute('name', 'theme-color');
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', barColor);
    };
    if (!settings) {
      root.setAttribute('data-theme', 'dark');
      root.setAttribute('data-accent', 'violet');
      syncBarColor('#120f1a');
      return;
    }
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const apply = () => {
      const useDark =
        settings.themeMode === 'dark' || (settings.themeMode === 'system' && Boolean(mq?.matches));
      root.setAttribute('data-theme', useDark ? settings.darkTheme : settings.lightTheme);
      root.setAttribute('data-accent', settings.themeColor);
      syncBarColor(useDark ? '#120f1a' : '#efeff2');
    };
    apply();
    mq?.addEventListener?.('change', apply);
    return () => mq?.removeEventListener?.('change', apply);
  }, [settings?.themeMode, settings?.lightTheme, settings?.darkTheme, settings?.themeColor]);

  // Debounce search
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Daily reminder scheduling:
  // - Native Android: syncs real AlarmManager alarm + today's written flag so notifications fire even when closed.
  // - Web / PWA / Desktop: polls with a 5-minute grace window so throttled tabs don't miss the reminder minute.
  useEffect(() => {
    if (!user || !settings) return;
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dayKey = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const wroteToday = allEntriesForCal.some((en) => en.entryDate.slice(0, 10) === dayKey);

    if (isCapacitorAndroidNotifications()) {
      void syncDailyReminderSchedule({
        enabled: Boolean(settings.dailyReminder && settings.reminderTime),
        time: settings.reminderTime || '21:00',
        wroteTodayDate: wroteToday ? dayKey : '',
      });
      return;
    }

    if (!settings.dailyReminder || !settings.reminderTime) return;
    const [targetH, targetM] = settings.reminderTime.split(':').map((v) => Number(v));
    if (!Number.isFinite(targetH) || !Number.isFinite(targetM)) return;
    const targetMinutes = targetH * 60 + targetM;

    const check = () => {
      const now = new Date();
      const nowDayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      if (nowMinutes < targetMinutes || nowMinutes - targetMinutes > 5) return;
      if (lastReminderDayRef.current === nowDayKey || getLastReminderDate() === nowDayKey) return;
      lastReminderDayRef.current = nowDayKey;
      setLastReminderDate(nowDayKey);
      const alreadyWrote = allEntriesForCal.some((en) => en.entryDate.slice(0, 10) === nowDayKey);
      if (alreadyWrote) return;
      notify('Time for your daily reflection!');
      void sendDiaryNotification(APP_NAME, 'Take a quiet minute to capture today in your diary.');
    };
    check();
    const interval = window.setInterval(check, 30000);
    return () => window.clearInterval(interval);
  }, [user?.id, settings?.dailyReminder, settings?.reminderTime, allEntriesForCal, notify]);

  const loadTags = useCallback(async () => {
    const res = await api.getTags();
    setTags(res.tags);
  }, []);

  const loadEntries = useCallback(async () => {
    if (!settings) return;
    const seq = ++loadEntriesSeqRef.current;
    const isUnfiltered = !debouncedSearch && activeView !== 'tag' && activeView !== 'deleted' && activeView !== 'favorites' && !filterDate;
    const res = await api.getEntries({
      search: debouncedSearch || undefined,
      tagId: activeView === 'tag' && selectedTagId ? selectedTagId : undefined,
      favorite: activeView === 'favorites' ? '1' : undefined,
      date: filterDate || undefined,
      deleted: activeView === 'deleted' ? '1' : '0',
      order: settings.entryOrder,
    });
    // Ignore stale in-flight responses so active pages can never overwrite Deleted view (or vice versa)
    if (seq !== loadEntriesSeqRef.current) return;
    setEntries(res.entries);
    if (isUnfiltered) {
      // Avoid double-fetching the entire entry list when feed is unfiltered!
      setAllEntriesForCal(res.entries);
    }
  }, [settings, debouncedSearch, activeView, selectedTagId, filterDate]);

  const loadAllForCalendar = useCallback(async () => {
    const res = await api.getEntries({ deleted: '0', order: 'newest' });
    setAllEntriesForCal(res.entries);
  }, []);

  const loadStats = useCallback(async () => {
    const res = await api.getStats({ period: statsPeriod, year: statsYear, month: statsMonth, today: localDateKey() });
    setStats(res);
  }, [statsPeriod, statsYear, statsMonth]);

  const loadOnThisDay = useCallback(async () => {
    if (!settings?.showOnThisDay) {
      setOnThisDay([]);
      return;
    }
    const res = await api.getOnThisDay(settings.moreOnThisDay, localDateKey());
    setOnThisDay(res.entries);
  }, [settings?.showOnThisDay, settings?.moreOnThisDay]);

  const refreshAll = useCallback(async () => {
    const isFiltered = Boolean(debouncedSearch) || activeView === 'tag' || activeView === 'deleted' || activeView === 'favorites' || Boolean(filterDate);
    await Promise.all([
      loadTags(),
      loadEntries(),
      ...(isFiltered ? [loadAllForCalendar()] : []),
      loadStats(),
      loadOnThisDay(),
    ]);
  }, [debouncedSearch, activeView, filterDate, loadTags, loadEntries, loadAllForCalendar, loadStats, loadOnThisDay]);

  const [autoLockMin, setAutoLockMin] = useState<number>(() => {
    const raw = Number(localStorage.getItem('vj_autolock_min') ?? '2');
    return Number.isFinite(raw) && [0, 1, 2, 5, 15].includes(raw) ? raw : 2;
  });
  const lastActivityRef = useRef<number>(Date.now());
  const hiddenTimerRef = useRef<number | null>(null);
  const hiddenAtRef = useRef<number | null>(null);

  useEffect(() => {
    const onChange = (e: Event) => {
      const val = Number((e as CustomEvent).detail);
      if (Number.isFinite(val)) setAutoLockMin(val);
    };
    window.addEventListener('vj:autolock-change', onChange);
    return () => window.removeEventListener('vj:autolock-change', onChange);
  }, []);

  const handleLockNow = useCallback(
    async (reason = 'manual') => {
      const hasAnyLock = Boolean(
        user?.pinEnabled ||
          (user?.unlockedEntryIds || []).length > 0 ||
          (user?.unlockedDates || []).length > 0 ||
          user?.pastEditUnlocked
      );
      if (!user || !hasAnyLock) return;
      try {
        (document.activeElement as HTMLElement | null)?.blur?.();
        // Clear any plaintext unsaved drafts from localStorage on lock
        try {
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const k = localStorage.key(i);
            if (k && k.startsWith('vj_draft_')) localStorage.removeItem(k);
          }
        } catch {
          // ignore storage cleanup errors
        }
        const res = await api.lockAllNow(reason, false);
        setSettingsOpen(false);
        setTagModalOpen(false);
        setIdeaModalOpen(false);
        setDayLockModal(null);
        setSelectedEntryId(null);
        if (user.pinEnabled) {
          setEntries([]);
          setAllEntriesForCal([]);
          setOnThisDay([]);
          setStats(null);
        }
        if (res.user) {
          setUser(res.user);
        } else if (user.pinEnabled) {
          setUser((prev) => (prev ? { ...prev, isLocked: true, unlockedEntryIds: [], unlockedDates: [], pastEditUnlocked: false } : prev));
        }
        if (!user.pinEnabled) {
          await refreshAll();
        }
      } catch (err) {
        if (reason === 'manual') {
          notify(err instanceof Error ? err.message : 'Could not lock diary', true);
        }
      }
    },
    [user, notify, refreshAll]
  );

  // Physical device protection: auto-relock on idle, tab switch/screen lock (>10s), and tab close/reload!
  useEffect(() => {
    if (!user) return;
    const hasUnlockedProtection = Boolean(
      (user.pinEnabled && !user.isLocked) ||
        (user.unlockedEntryIds || []).length > 0 ||
        (user.unlockedDates || []).length > 0 ||
        Boolean(user.pastEditLockEnabled && user.pastEditUnlocked)
    );
    if (!hasUnlockedProtection) return;

    lastActivityRef.current = Date.now();
    const bump = () => {
      lastActivityRef.current = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach((ev) => window.addEventListener(ev, bump, { passive: true }));

    const idleInterval =
      autoLockMin > 0
        ? window.setInterval(() => {
            if (Date.now() - lastActivityRef.current >= autoLockMin * 60 * 1000) {
              void handleLockNow('idle');
            }
          }, 5000)
        : null;

    const onVisibility = () => {
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
        if (hiddenTimerRef.current) window.clearTimeout(hiddenTimerRef.current);
        hiddenTimerRef.current = window.setTimeout(() => {
          void handleLockNow('background');
        }, 10000);
      } else {
        const hiddenAt = hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (hiddenTimerRef.current) {
          window.clearTimeout(hiddenTimerRef.current);
          hiddenTimerRef.current = null;
        }
        // Immediately lock on resume if Android paused WebView timers for >= 10s
        if (hiddenAt !== null && Date.now() - hiddenAt >= 10000) {
          void handleLockNow('background');
          return;
        }
        bump();
      }
    };

    const onPageHide = () => {
      // Immediately clear unlocked days, past-edit unlocks, and PIN unlock on tab close/refresh!
      void api.lockAllNow('pagehide', true).catch(() => {});
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, bump));
      if (idleInterval) window.clearInterval(idleInterval);
      if (hiddenTimerRef.current) {
        window.clearTimeout(hiddenTimerRef.current);
        hiddenTimerRef.current = null;
      }
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [user, autoLockMin, handleLockNow]);

  const handleCreateEntry = useCallback(
    async (opts?: { initialDate?: string; title?: string; body?: string; bodyHtml?: string }): Promise<Entry | null> => {
      try {
        const nowLocal = localIsoNow();
        const entryDate = opts?.initialDate
          ? opts.initialDate.length === 10
            ? `${opts.initialDate}T${nowLocal.slice(11)}`
            : opts.initialDate
          : nowLocal;
        const res = await api.createEntry({
          title: opts?.title || '',
          body: opts?.body || '',
          bodyHtml: opts?.bodyHtml,
          entryDate,
          isFavorite: activeView === 'favorites',
          tagIds: activeView === 'tag' && selectedTagId ? [selectedTagId] : [],
        });
        setFilterDate(null);
        setEntries((prev) => [res.entry, ...prev]);
        setAllEntriesForCal((prev) => [res.entry, ...prev]);
        void loadStats();
        return res.entry;
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Could not create entry', true);
        return null;
      }
    },
    [activeView, selectedTagId, loadStats, notify]
  );

  useEffect(() => {
    if (!user || user.isLocked) return;
    const qs = new URLSearchParams(window.location.search);
    const v = qs.get('view');
    if (v === 'calendar' || v === 'explore') setActiveView(v);
    if (qs.get('action') === 'new') {
      window.history.replaceState({}, '', '/');
      void handleCreateEntry().then((created) => {
        if (created) {
          setActiveView('entries');
          setSelectedEntryId(created.id);
        }
      });
    }
  }, [user?.id, user?.isLocked]);

  // Keyboard shortcuts (PC power-user feel, strictly blocked while locked!)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!user || user.isLocked) return;
      if (((e.ctrlKey || e.metaKey) || e.altKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        void handleCreateEntry().then((created) => {
          if (created) {
            setActiveView('entries');
            setSelectedEntryId(created.id);
          }
        });
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (window.innerWidth <= 720) setMobileMenuOpen(true);
        else setSidebarCollapsed(false);
        window.setTimeout(() => {
          const searchEl = document.querySelector<HTMLInputElement>('.sidebar-search input');
          searchEl?.focus();
        }, 40);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l' && user.pinEnabled) {
        e.preventDefault();
        void handleLockNow();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleCreateEntry, handleLockNow, user]);

  useEffect(() => {
    api
      .me()
      .then((res) => {
        setUser(res.user);
        setSettings(res.settings);
        setActiveSessions(res.activeSessions || 1);
        setAllowGuestMode(Boolean((res as { allowGuestMode?: boolean }).allowGuestMode));
        if (res.settings?.openCalendarOnStartup) setActiveView('calendar');
      })
      .catch(() => notify('Could not initialize journal', true))
      .finally(() => setLoading(false));
  }, [notify]);

  useEffect(() => {
    if (!user || !settings || user.isLocked) return;
    void loadTags();
    if (debouncedSearch || activeView === 'tag' || activeView === 'deleted' || activeView === 'favorites' || filterDate) {
      void loadAllForCalendar();
    }
  }, [user?.id, user?.isLocked]);

  useEffect(() => {
    if (!user || !settings || user.isLocked) return;
    void loadEntries();
  }, [user?.id, user?.isLocked, loadEntries]);

  useEffect(() => {
    if (!user || !settings || user.isLocked) return;
    void loadStats();
  }, [user?.id, user?.isLocked, activeView, loadStats]);

  // Keep charts & stats fresh when returning to this tab
  useEffect(() => {
    if (!user || !settings || user.isLocked) return;
    const onFocus = () => {
      if (activeView === 'explore') void loadStats();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [user?.id, user?.isLocked, activeView, loadStats]);

  useEffect(() => {
    if (!user || !settings || user.isLocked) return;
    void loadOnThisDay();
  }, [user?.id, user?.isLocked, loadOnThisDay]);

  const handleUpdateSettings = async (patch: Partial<Settings>) => {
    try {
      const res = await api.updateSettings(patch);
      setSettings(res.settings);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save setting', true);
    }
  };

  const handleResetFormatting = async () => {
    try {
      const res = await api.resetFormatting();
      setSettings(res.settings);
      notify('Formatting reset');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reset failed', true);
    }
  };

  const sortEntriesList = useCallback(
    (list: Entry[]) => {
      const order = settings?.entryOrder || 'newest';
      const copy = [...list];
      copy.sort((a, b) => {
        if (activeView === 'deleted') return (b.deletedAt || '').localeCompare(a.deletedAt || '');
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        if (order === 'oldest') return a.entryDate.localeCompare(b.entryDate);
        if (order === 'updated') return b.updatedAt.localeCompare(a.updatedAt);
        return b.entryDate.localeCompare(a.entryDate);
      });
      return copy;
    },
    [settings?.entryOrder, activeView]
  );

  useEffect(() => {
    if (!user || !settings || user.isLocked) return;
    // Preload lazy route chunks on idle so clicking Calendar, Explore, or Settings is instant
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const preload = () => {
      void import('./components/CalendarView');
      void import('./components/ExploreView');
      void import('./components/SettingsOverlay');
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(preload, { timeout: 1800 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(preload, 900);
    return () => window.clearTimeout(timer);
  }, [user?.id, user?.isLocked, Boolean(settings)]);

  const handleEntryUpdated = (updated: Entry) => {
    const existing =
      allEntriesForCal.find((e) => e.id === updated.id) ||
      entries.find((e) => e.id === updated.id);
    const tagsChanged =
      !existing ||
      existing.tags.length !== updated.tags.length ||
      existing.tags.some((tg, i) => tg.id !== updated.tags[i]?.id);
    const statsChanged =
      !existing ||
      existing.mood !== updated.mood ||
      existing.entryDate.slice(0, 10) !== updated.entryDate.slice(0, 10) ||
      existing.deletedAt !== updated.deletedAt ||
      tagsChanged;

    setEntries((prev) => {
      if (activeView === 'deleted' && !updated.deletedAt) {
        return prev.filter((e) => e.id !== updated.id);
      }
      if (activeView !== 'deleted' && updated.deletedAt) {
        return prev.filter((e) => e.id !== updated.id);
      }
      if (activeView === 'favorites' && !updated.isFavorite) {
        return prev.filter((e) => e.id !== updated.id);
      }
      return sortEntriesList(prev.map((e) => (e.id === updated.id ? updated : e)));
    });
    setAllEntriesForCal((prev) => sortEntriesList(prev.map((e) => (e.id === updated.id ? updated : e))));
    if (activeView === 'favorites' && !updated.isFavorite && selectedEntryId === updated.id) {
      setSelectedEntryId(null);
    }
    // Only re-fetch tags/stats when metadata actually changed — prevents network storms while typing!
    if (tagsChanged) void loadTags();
    if (statsChanged) void loadStats();
  };

  const handleEntryDuplicated = (copy: Entry) => {
    setEntries((prev) => [copy, ...prev]);
    setAllEntriesForCal((prev) => [copy, ...prev]);
    setSelectedEntryId(copy.id);
    void loadStats();
  };

  const handleEntryRemoved = (id: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
    setAllEntriesForCal((prev) => prev.filter((e) => e.id !== id));
    if (selectedEntryId === id) setSelectedEntryId(null);
    void loadStats();
  };

  const handleEntryDeleted = (entry: Entry, permanent: boolean) => {
    if (permanent) {
      notify('Page permanently deleted');
      return;
    }
    notify('Moved to Deleted', false, {
      actionLabel: 'Undo',
      durationMs: 7500,
      onAction: () => {
        void api
          .restoreEntry(entry.id)
          .then(async () => {
            await refreshAll();
            setSelectedEntryId(entry.id);
            notify('Page restored');
          })
          .catch((err) => {
            notify(err instanceof Error ? err.message : 'Could not restore page', true);
          });
      },
    });
  };

  const handleLockEntry = async (entry: Entry) => {
    if (!(user?.entryLockEnabled || user?.dayLockEnabled)) {
      setDayLockModal({ scope: 'entry_lock', mode: 'setup', entryId: entry.id, entryTitle: entry.title });
      return;
    }
    try {
      const res = await api.toggleEntryLock(entry.id, true);
      setUser(res.user);
      await refreshAll();
      notify('Page locked');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not lock page', true);
    }
  };

  const handleUnlockEntry = (entry: Entry) => {
    setDayLockModal({ scope: 'entry_lock', mode: 'unlock', entryId: entry.id, entryTitle: entry.title });
  };

  const handleRelockEntry = async (entry: Entry) => {
    try {
      const res = await api.relockEntries(entry.id);
      setUser(res.user);
      await refreshAll();
      notify('Page re-locked');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not re-lock page', true);
    }
  };

  const handleRemoveEntryLock = async (entry: Entry) => {
    const isSessionUnlocked = (user?.unlockedEntryIds || []).includes(entry.id);
    if (isSessionUnlocked) {
      try {
        const res = await api.toggleEntryLock(entry.id, false);
        setUser(res.user);
        await refreshAll();
        notify('Lock removed from page');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Could not remove lock', true);
      }
    } else {
      setDayLockModal({ scope: 'entry_lock', mode: 'disable-entry', entryId: entry.id, entryTitle: entry.title });
    }
  };

  const handleSaveTag = async (payload: { name: string; color: string }, id?: string) => {
    if (id) {
      await api.updateTag(id, payload);
      notify('Tag updated');
    } else {
      const created = await api.createTag(payload);
      // Auto-attach when created from inside an entry's Add tag menu!
      if (attachTagToEntryId) {
        const target =
          entries.find((e) => e.id === attachTagToEntryId) ||
          allEntriesForCal.find((e) => e.id === attachTagToEntryId);
        if (target) {
          const nextIds = [...target.tags.map((tg) => tg.id), created.tag.id];
          await api.updateEntry(target.id, { tagIds: nextIds });
        }
        setAttachTagToEntryId(null);
      }
      notify('Tag created');
    }
    await Promise.all([loadTags(), loadEntries(), loadAllForCalendar(), loadStats()]);
  };

  const handleDeleteTag = async (tag: Tag) => {
    if (!window.confirm(`Delete tag "${tag.name}"? Entries themselves will stay safe.`)) return;
    await api.deleteTag(tag.id);
    if (selectedTagId === tag.id) {
      setSelectedTagId(null);
      setActiveView('entries');
    }
    await Promise.all([loadTags(), loadEntries(), loadStats()]);
    notify('Tag deleted');
  };

  const unknownRoute =
    typeof window !== 'undefined' &&
    window.location.pathname !== '/' &&
    window.location.pathname !== '/index.html';

  if (unknownRoute) {
    return (
      <div className="auth-screen">
        <div className="auth-card" style={{ textAlign: 'center', maxWidth: 400 }}>
          <div style={{ fontSize: 52, fontWeight: 800, color: 'var(--accent)', lineHeight: 1 }}>404</div>
          <h1 style={{ margin: '4px 0' }}>Page not found</h1>
          <p className="settings-desc">
            The page <code>{window.location.pathname}</code> does not exist. Your diary entries are safe.
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                window.location.href = '/';
              }}
            >
              Back to {APP_NAME}
            </button>
            <a className="btn" href="/support.html">
              Help
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="auth-screen">
        <span style={{ color: 'var(--text-secondary)', fontSize: 14 }}>Loading {APP_NAME}…</span>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        allowGuestMode={allowGuestMode || isOfflineMode()}
        onSignedIn={(data) => {
          setUser(data.user);
          setSettings(data.settings);
          setActiveSessions(data.activeSessions);
          if (data.settings?.openCalendarOnStartup) setActiveView('calendar');
          setSelectedEntryId(null);
        }}
      />
    );
  }

  // Strictly block main UI while PIN-locked (server withholds settings & data until unlocked!)
  if (user.pinEnabled && user.isLocked) {
    return (
      <div className="app-shell">
        <div className="ambient-aura" aria-hidden="true" />
        <PinLockOverlay
          mode="unlock"
          webauthnEnabled={
            isOfflineMode() && isCapacitorAndroidApp()
              ? getNativeBiometricEnabled()
              : user.webauthnEnabled
          }
          autoPromptBiometric={getAutoBiometricEnabled()}
          onWebAuthn={async () => {
            const res = await unlockWithBiometrics();
            if (res.settings) setSettings(res.settings);
            setUser((prev) => (prev ? { ...prev, isLocked: false } : prev));
          }}
          onComplete={async (pin) => {
            const res = await api.verifyPin(pin);
            if (res.settings) setSettings(res.settings);
            setUser((prev) => (prev ? { ...prev, isLocked: false } : prev));
          }}
          onSignOut={async () => {
            try {
              await api.logout();
            } catch {
              // ignore logout error on locked session
            }
            try {
              for (let i = localStorage.length - 1; i >= 0; i--) {
                const k = localStorage.key(i);
                if (k && k.startsWith('vj_draft_')) localStorage.removeItem(k);
              }
            } catch {
              // ignore storage cleanup errors
            }
            setUser(null);
            setSettings(null);
            setEntries([]);
            setAllEntriesForCal([]);
            setTags([]);
            setStats(null);
          }}
        />
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="auth-screen">
        <span style={{ color: 'var(--text-secondary)', fontSize: 14 }}>Loading workspace…</span>
      </div>
    );
  }

  const activeTag = tags.find((tg) => tg.id === selectedTagId) || null;
  const headerTitle =
    activeView === 'deleted'
      ? t(settings.language, 'deleted')
      : activeView === 'favorites'
      ? t(settings.language, 'favorites')
      : activeView === 'tag' && activeTag
      ? activeTag.name
      : t(settings.language, 'entries');

  return (
    <div className="app-shell">
      <div className="ambient-aura" aria-hidden="true" />
      {/* Slim Native-Style Titlebar */}
      <header className="app-topbar">
        <div className="app-brand">
          <button
            type="button"
            className="icon-btn mobile-only-btn"
            style={{ width: 26, height: 26 }}
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
          >
            <Menu size={15} />
          </button>
          <img src="/icon.svg" alt="" className="app-brand-icon" />
          <span style={{ fontWeight: 600 }}>{APP_NAME}</span>
        </div>
        <div className="app-topbar-actions">
          <span className="free-pill">{isOfflineMode() ? 'Offline Free' : 'Free Edition'}</span>
          {user.pinEnabled && !user.isLocked && (
            <button
              type="button"
              className="icon-btn"
              style={{ width: 26, height: 26 }}
              title="Lock diary (Ctrl+L)"
              onClick={() => void handleLockNow()}
            >
              <Lock size={14} />
            </button>
          )}
        </div>
      </header>

      {/* Live Offline Status Banner */}
      {!isOnline && (
        <div className="offline-banner" role="status">
          <span>No internet connection — entries continue saving locally.</span>
          <a href="/offline.html">Offline guide</a>
        </div>
      )}

      <div
        className="app-body"
        onTouchStart={handleBodyTouchStart}
        onTouchEnd={handleBodyTouchEnd}
      >
        <Sidebar
          activeView={activeView}
          selectedTagId={selectedTagId}
          favoriteCount={favoriteCount}
          searchQuery={searchQuery}
          onSearchChange={(q) => {
            setSearchQuery(q);
            if (q && activeView !== 'entries' && activeView !== 'tag' && activeView !== 'deleted') {
              setActiveView('entries');
            }
          }}
          onSelectView={(view, tagId = null) => {
            setActiveView(view);
            setSelectedTagId(tagId);
            setFilterDate(null);
            setSelectedEntryId(null);
          }}
          tags={tags}
          settings={settings}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onOpenCreateTag={() => {
            setEditingTag(null);
            setTagModalOpen(true);
          }}
          onOpenIdea={() => setIdeaModalOpen(true)}
          onOpenSettings={() => {
            setSettingsSection('appearance');
            setSettingsOpen(true);
          }}
        />

        {(activeView === 'entries' || activeView === 'favorites' || activeView === 'tag' || activeView === 'deleted') && (
          <EntriesView
            mode={
              activeView === 'deleted'
                ? 'deleted'
                : activeView === 'favorites'
                ? 'favorites'
                : activeView === 'tag'
                ? 'tag'
                : 'feed'
            }
            headerTitle={headerTitle}
            entries={
              activeView === 'deleted'
                ? entries.filter((e) => Boolean(e.deletedAt))
                : entries.filter((e) => !e.deletedAt)
            }
            onThisDay={onThisDay}
            tags={tags}
            settings={settings}
            lockedEntryIds={user.lockedEntryIds || []}
            unlockedEntryIds={user.unlockedEntryIds || []}
            pastEditLockEnabled={Boolean(user.pastEditLockEnabled)}
            pastEditUnlocked={Boolean(user.pastEditUnlocked)}
            onUnlockPastEdit={() => setDayLockModal({ scope: 'past_edit', mode: 'unlock' })}
            selectedEntryId={selectedEntryId}
            currentStreak={stats?.streaks.current ?? 0}
            onSelectEntry={setSelectedEntryId}
            onCreateEntry={async (opts) => {
              const created = await handleCreateEntry(opts);
              if (created) {
                setActiveView(
                  activeView === 'tag' ? 'tag' : activeView === 'favorites' ? 'favorites' : 'entries'
                );
                setSelectedEntryId(created.id);
              }
            }}
            onEntryUpdated={handleEntryUpdated}
            onEntryDuplicated={handleEntryDuplicated}
            onEntryRemoved={handleEntryRemoved}
            onEntryDeleted={handleEntryDeleted}
            onRefreshAll={refreshAll}
            onOpenCreateTag={() => {
              setEditingTag(null);
              setAttachTagToEntryId(selectedEntryId);
              setTagModalOpen(true);
            }}
            onLockEntry={(entry) => void handleLockEntry(entry)}
            onUnlockEntry={handleUnlockEntry}
            onRelockEntry={(entry) => void handleRelockEntry(entry)}
            onRemoveEntryLock={(entry) => void handleRemoveEntryLock(entry)}
            onForgotEntryLock={() => setDayLockModal({ scope: 'entry_lock', mode: 'forgot' })}
            onNotify={notify}
            filterDateLabel={filterDate}
            onClearFilterDate={() => setFilterDate(null)}
          />
        )}

        {activeView === 'calendar' && (
          <Suspense fallback={<div className="main-surface" style={{ alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>Loading calendar…</div>}>
          <CalendarView
            entries={allEntriesForCal}
            tags={tags}
            settings={settings}
            lockedEntryIds={user.lockedEntryIds || []}
            unlockedEntryIds={user.unlockedEntryIds || []}
            pastEditLockEnabled={Boolean(user.pastEditLockEnabled)}
            pastEditUnlocked={Boolean(user.pastEditUnlocked)}
            onUpdateSettings={handleUpdateSettings}
            onCreateEntryForDate={async (dateKey) => handleCreateEntry({ initialDate: dateKey })}
            onLockEntry={(entry) => void handleLockEntry(entry)}
            onUnlockEntry={handleUnlockEntry}
            onRelockEntry={(entry) => void handleRelockEntry(entry)}
            onRemoveEntryLock={(entry) => void handleRemoveEntryLock(entry)}
            onForgotEntryLock={() => setDayLockModal({ scope: 'entry_lock', mode: 'forgot' })}
            onUnlockPastEdit={() => setDayLockModal({ scope: 'past_edit', mode: 'unlock' })}
            onEntryUpdated={handleEntryUpdated}
            onEntryDuplicated={handleEntryDuplicated}
            onEntryRemoved={handleEntryRemoved}
            onEntryDeleted={handleEntryDeleted}
            onRefreshAll={refreshAll}
            onOpenCreateTag={() => {
              setEditingTag(null);
              setAttachTagToEntryId(null);
              setTagModalOpen(true);
            }}
            onNotify={notify}
          />
          </Suspense>
        )}

        {activeView === 'explore' && (
          <Suspense fallback={<div className="main-surface" style={{ alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>Loading analytics…</div>}>
          <ExploreView
            stats={stats}
            entries={allEntriesForCal}
            period={statsPeriod}
            year={statsYear}
            month={statsMonth}
            settings={settings}
            onChangePeriod={(p, y, m) => {
              setStatsPeriod(p);
              setStatsYear(y);
              setStatsMonth(m);
            }}
            onJumpToDate={(dateKey) => {
              setFilterDate(dateKey);
              setActiveView('entries');
              setSelectedTagId(null);
              setSelectedEntryId(null);
            }}
            onJumpToTag={(tagId) => {
              setSelectedTagId(tagId);
              setActiveView('tag');
              setFilterDate(null);
              setSelectedEntryId(null);
            }}
            onNotify={notify}
          />
          </Suspense>
        )}

      </div>

      {/* Android / Mobile Bottom Navigation Bar with Center FAB */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <button
          type="button"
          className={`mbn-btn ${activeView === 'entries' ? 'active' : ''}`}
          onClick={() => {
            setActiveView('entries');
            setSelectedTagId(null);
            setFilterDate(null);
          }}
        >
          <SlidersHorizontal size={19} />
          <span>{t(settings.language, 'entries')}</span>
        </button>
        <button
          type="button"
          className={`mbn-btn ${activeView === 'calendar' ? 'active' : ''}`}
          onClick={() => setActiveView('calendar')}
        >
          <Calendar size={19} />
          <span>{t(settings.language, 'calendar')}</span>
        </button>
        <button
          type="button"
          className="mbn-fab"
          aria-label="New entry"
          onClick={() =>
            void handleCreateEntry().then((created) => {
              if (created) {
                setActiveView('entries');
                setSelectedEntryId(created.id);
              }
            })
          }
        >
          <Plus size={22} />
        </button>
        <button
          type="button"
          className={`mbn-btn ${activeView === 'explore' ? 'active' : ''}`}
          onClick={() => setActiveView('explore')}
        >
          <Globe size={19} />
          <span>{t(settings.language, 'explore')}</span>
        </button>
        <button
          type="button"
          className={`mbn-btn ${settingsOpen ? 'active' : ''}`}
          onClick={() => setSettingsOpen(true)}
        >
          <SettingsIcon size={19} />
          <span>{t(settings.language, 'settings')}</span>
        </button>
      </nav>

      {/* Settings Overlay (lazy-loaded) */}
      {settingsOpen && (
      <Suspense fallback={null}>
      <SettingsOverlay
        open={settingsOpen}
        initialSection={settingsSection}
        user={user}
        settings={settings}
        tags={tags}
        entries={allEntriesForCal}
        activeSessionsCount={activeSessions}
        totalEntries={stats?.totalEntriesAllTime ?? allEntriesForCal.length}
        onClose={() => setSettingsOpen(false)}
        onUpdateSettings={handleUpdateSettings}
        onResetFormatting={handleResetFormatting}
        onUserUpdated={setUser}
        onSignedOut={() => {
          void signOutFirebase();
          setSettingsOpen(false);
          setUser(null);
          setSettings(null);
          setEntries([]);
          setTags([]);
          setStats(null);
          setSelectedEntryId(null);
        }}
        onOpenCreateTag={() => {
          setEditingTag(null);
          setTagModalOpen(true);
        }}
        onEditTag={(tag) => {
          setEditingTag(tag);
          setTagModalOpen(true);
        }}
        onDeleteTag={handleDeleteTag}
        onOpenPinSetup={() => {
          setPendingCurrentPin('');
          setPinMode('setup');
        }}
        onOpenPinChange={() => {
          setPendingCurrentPin('');
          setPinMode('change-current');
        }}
        onOpenPinDisable={() => setPinMode('disable')}
        onOpenDayLockSetup={() => setDayLockModal({ scope: 'entry_lock', mode: 'setup' })}
        onOpenDayLockChange={() => setDayLockModal({ scope: 'entry_lock', mode: 'change' })}
        onOpenDayLockForgot={() => setDayLockModal({ scope: 'entry_lock', mode: 'forgot' })}
        onRelockAllDays={async () => {
          try {
            const res = await api.relockEntries();
            setUser(res.user);
            await refreshAll();
            notify('All locked entries re-locked');
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Could not re-lock entries', true);
          }
        }}
        onOpenPastEditSetup={() => setDayLockModal({ scope: 'past_edit', mode: 'setup' })}
        onOpenPastEditChange={() => setDayLockModal({ scope: 'past_edit', mode: 'change' })}
        onOpenPastEditUnlock={() => setDayLockModal({ scope: 'past_edit', mode: 'unlock' })}
        onOpenPastEditDisable={() => setDayLockModal({ scope: 'past_edit', mode: 'disable-date' })}
        onOpenPastEditForgot={() => setDayLockModal({ scope: 'past_edit', mode: 'forgot' })}
        onRelockPastEdit={async () => {
          try {
            const res = await api.relockPastEdit();
            setUser(res.user);
            notify('Past-date editing locked again');
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Could not lock past edits', true);
          }
        }}
        onOpenDeleteConfirm={() => setPinMode('confirm-delete')}
        onLockNow={() => handleLockNow('manual')}
        onSessionsCountChange={setActiveSessions}
        onRefreshData={refreshAll}
        onNotify={notify}
      />
      </Suspense>
      )}

      <TagModal
        open={tagModalOpen}
        editingTag={editingTag}
        onClose={() => {
          setTagModalOpen(false);
          setEditingTag(null);
          setAttachTagToEntryId(null);
        }}
        onSave={handleSaveTag}
      />

      <IdeaModal open={ideaModalOpen} onClose={() => setIdeaModalOpen(false)} onNotify={notify} />

      {dayLockModal && (
        <DayLockModal
          scope={dayLockModal.scope || 'entry_lock'}
          mode={dayLockModal.mode}
          entryId={dayLockModal.entryId}
          entryTitle={dayLockModal.entryTitle}
          dateKey={dayLockModal.dateKey}
          onSwitchMode={(nextMode) =>
            setDayLockModal((prev) => ({
              scope: prev?.scope || 'entry_lock',
              mode: nextMode,
              entryId: prev?.entryId,
              entryTitle: prev?.entryTitle,
              dateKey: prev?.dateKey,
            }))
          }
          onClose={() => setDayLockModal(null)}
          onSuccess={async (updatedUser, message) => {
            setUser(updatedUser);
            setDayLockModal(null);
            await refreshAll();
            notify(message);
          }}
        />
      )}

      {pinMode && (
        <PinLockOverlay
          mode={pinMode}
          onCancel={() => {
            setPendingCurrentPin('');
            setPinMode(null);
          }}
          onComplete={async (pin) => {
            if (pinMode === 'setup') {
              const res = await api.setPin(pin);
              setUser(res.user);
              notify('PIN-code enabled');
              setPinMode(null);
            } else if (pinMode === 'change-current') {
              await api.verifyPin(pin);
              setPendingCurrentPin(pin);
              setPinMode('change-new');
            } else if (pinMode === 'change-new') {
              const res = await api.setPin(pin, pendingCurrentPin);
              setUser(res.user);
              setPendingCurrentPin('');
              notify('PIN-code updated');
              setPinMode(null);
            } else if (pinMode === 'confirm-delete') {
              await api.deleteAccount(pin);
              void signOutFirebase();
              setPinMode(null);
              setSettingsOpen(false);
              setUser(null);
              setSettings(null);
              setEntries([]);
              setTags([]);
              setStats(null);
              setSelectedEntryId(null);
              notify('Account deleted');
            } else {
              const res = await api.disablePin(pin);
              setUser(res.user);
              notify('PIN-code disabled');
              setPinMode(null);
            }
          }}
        />
      )}

      <div className="toast-container">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast-item ${toast.isError ? 'error' : ''}`}>
            <span>{toast.msg}</span>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                className="toast-action-btn"
                onClick={() => {
                  const fn = toast.onAction;
                  setToasts((prev) => prev.filter((x) => x.id !== toast.id));
                  fn?.();
                }}
              >
                {toast.actionLabel}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
