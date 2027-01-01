/**
 * Browser / PWA daily reminder notification helper.
 * Uses ServiceWorkerRegistration.showNotification() when available (Android/Windows PWAs),
 * falling back to standard window.Notification.
 */

const LAST_REMINDER_KEY = 'vj_last_reminder_date';

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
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

export async function sendDiaryNotification(title: string, body: string): Promise<boolean> {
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
