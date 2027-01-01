/**
 * Cross-platform daily reminder notification helper:
 * - Native Android Capacitor APK: uses DailyReminderPlugin (AlarmManager + high-importance
 *   NotificationChannel + BOOT_COMPLETED receiver) so reminders pop up even when the app is closed.
 * - Browser / PWA / Windows Electron: uses ServiceWorkerRegistration.showNotification() when
 *   available, falling back to window.Notification.
 */
import { registerPlugin } from '@capacitor/core';

const LAST_REMINDER_KEY = 'vj_last_reminder_date';

export interface ReminderNativeStatus {
  permission: NotificationPermission | 'unsupported';
  exactAlarmAllowed: boolean;
  scheduled: boolean;
  time: string;
  nextTriggerAt: number;
}

interface NativeDailyReminderPlugin {
  getStatus(): Promise<ReminderNativeStatus>;
  requestPermission(): Promise<{ permission: 'granted' | 'denied' | 'default' }>;
  schedule(opts: {
    enabled: boolean;
    time: string;
    wroteTodayDate?: string;
  }): Promise<ReminderNativeStatus & { ok: boolean }>;
  markWroteToday(opts: { date: string }): Promise<{ ok: boolean }>;
  sendTestNotification(opts?: { title?: string; body?: string }): Promise<{ ok: boolean }>;
  openExactAlarmSettings(): Promise<{ ok: boolean }>;
  openNotificationSettings(): Promise<{ ok: boolean }>;
}

const NativeDailyReminder = registerPlugin<NativeDailyReminderPlugin>('DailyReminder');

export function isCapacitorAndroidNotifications(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  }).Capacitor;
  return Boolean(cap?.isNativePlatform?.() && cap.getPlatform?.() === 'android');
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (isCapacitorAndroidNotifications()) return 'default';
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function getReminderStatus(): Promise<ReminderNativeStatus> {
  if (isCapacitorAndroidNotifications()) {
    try {
      return await NativeDailyReminder.getStatus();
    } catch {
      return {
        permission: 'unsupported',
        exactAlarmAllowed: false,
        scheduled: false,
        time: '21:00',
        nextTriggerAt: 0,
      };
    }
  }
  return {
    permission: getNotificationPermission(),
    exactAlarmAllowed: true,
    scheduled: false,
    time: '21:00',
    nextTriggerAt: 0,
  };
}

export async function getNotificationPermissionAsync(): Promise<NotificationPermission | 'unsupported'> {
  if (isCapacitorAndroidNotifications()) {
    const status = await getReminderStatus();
    return status.permission;
  }
  return getNotificationPermission();
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (isCapacitorAndroidNotifications()) {
    try {
      const res = await NativeDailyReminder.requestPermission();
      return res.permission;
    } catch {
      return 'denied';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission;
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function syncDailyReminderSchedule(opts: {
  enabled: boolean;
  time: string;
  wroteTodayDate?: string;
}): Promise<ReminderNativeStatus | null> {
  if (!isCapacitorAndroidNotifications()) return null;
  try {
    return await NativeDailyReminder.schedule(opts);
  } catch {
    return null;
  }
}

export async function markWroteTodayNative(dateKey: string): Promise<void> {
  if (!isCapacitorAndroidNotifications()) return;
  try {
    await NativeDailyReminder.markWroteToday({ date: dateKey });
  } catch {
    // ignore native bridge errors
  }
}

export async function openExactAlarmSettings(): Promise<boolean> {
  if (!isCapacitorAndroidNotifications()) return false;
  try {
    const res = await NativeDailyReminder.openExactAlarmSettings();
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function openNotificationSettings(): Promise<boolean> {
  if (!isCapacitorAndroidNotifications()) return false;
  try {
    const res = await NativeDailyReminder.openNotificationSettings();
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function sendDiaryNotification(title: string, body: string): Promise<boolean> {
  if (isCapacitorAndroidNotifications()) {
    try {
      const res = await NativeDailyReminder.sendTestNotification({ title, body });
      return Boolean(res?.ok);
    } catch {
      return false;
    }
  }
  if (getNotificationPermission() !== 'granted') return false;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/icons/icon-192.png',
          badge: '/icons/icon-192.png',
          tag: 'velvet-journal-daily-reminder',
        });
        return true;
      }
    }
    new Notification(title, { body, icon: '/icons/icon-192.png' });
    return true;
  } catch {
    return false;
  }
}

export function getLastReminderDate(): string {
  try {
    return localStorage.getItem(LAST_REMINDER_KEY) || '';
  } catch {
    return '';
  }
}

export function setLastReminderDate(dateKey: string): void {
  try {
    localStorage.setItem(LAST_REMINDER_KEY, dateKey);
  } catch {
    // ignore storage errors
  }
}
