package com.velvetjournal.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/**
 * Schedules, cancels, persists, and displays Velvet Journal's native daily reminder
 * notifications using AlarmManager and a high-importance NotificationChannel so reminders
 * pop up even when the app is closed or after a device reboot.
 */
public final class ReminderScheduler {

    public static final String PREFS_NAME = "velvet_journal_reminder";
    public static final String KEY_ENABLED = "enabled";
    public static final String KEY_TIME = "time";
    public static final String KEY_LAST_WRITTEN_DATE = "last_written_date";
    public static final String KEY_LAST_FIRED_DATE = "last_fired_date";
    public static final String KEY_NEXT_TRIGGER_AT = "next_trigger_at";

    public static final String CHANNEL_ID = "velvet_journal_daily_reminder";
    private static final String CHANNEL_NAME = "Daily Reminder";
    private static final String CHANNEL_DESC = "Daily reminder notifications to write in your Velvet Journal";

    private static final int ALARM_REQUEST_CODE = 2107;
    public static final int REMINDER_NOTIFICATION_ID = 2108;
    public static final int TEST_NOTIFICATION_ID = 2109;

    public static final String DEFAULT_TIME = "21:00";
    public static final String DEFAULT_TITLE = "Velvet Journal";
    public static final String DEFAULT_BODY = "Take a quiet minute to capture today in your diary.";

    private ReminderScheduler() {
    }

    public static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void ensureChannel(Context context) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel existing = manager.getNotificationChannel(CHANNEL_ID);
        if (existing != null) return;

        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            CHANNEL_NAME,
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription(CHANNEL_DESC);
        channel.enableVibration(true);
        channel.enableLights(true);
        channel.setLightColor(Color.parseColor("#A855F7"));
        channel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(channel);
    }

    public static boolean hasNotificationPermission(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                return false;
            }
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    public static boolean canScheduleExactAlarms(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return alarmManager != null && alarmManager.canScheduleExactAlarms();
    }

    public static String todayKey() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    public static int[] parseTime(String time) {
        String value = (time == null || time.trim().isEmpty()) ? DEFAULT_TIME : time.trim();
        String[] parts = value.split(":");
        int hour = 21;
        int minute = 0;
        if (parts.length == 2) {
            try {
                int h = Integer.parseInt(parts[0]);
                int m = Integer.parseInt(parts[1]);
                if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
                    hour = h;
                    minute = m;
                }
            } catch (NumberFormatException ignored) {
                // Keep default 21:00
            }
        }
        return new int[]{hour, minute};
    }

    public static String formatTime(int hour, int minute) {
        return String.format(Locale.US, "%02d:%02d", hour, minute);
    }

    public static long computeNextTriggerMillis(int hour, int minute) {
        Calendar now = Calendar.getInstance();
        Calendar target = Calendar.getInstance();
        target.set(Calendar.HOUR_OF_DAY, hour);
        target.set(Calendar.MINUTE, minute);
        target.set(Calendar.SECOND, 0);
        target.set(Calendar.MILLISECOND, 0);
        // Schedule for tomorrow if the target time already passed (or is within the next 1 second)
        if (target.getTimeInMillis() <= now.getTimeInMillis() + 1000L) {
            target.add(Calendar.DAY_OF_YEAR, 1);
        }
        return target.getTimeInMillis();
    }

    private static PendingIntent alarmPendingIntent(Context context) {
        Intent intent = new Intent(context.getApplicationContext(), DailyReminderReceiver.class);
        intent.setAction(DailyReminderReceiver.ACTION_DAILY_REMINDER);
        return PendingIntent.getBroadcast(
            context.getApplicationContext(),
            ALARM_REQUEST_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static long schedule(Context context, boolean enabled, String timeStr, String wroteTodayDate) {
        ensureChannel(context);
        int[] hm = parseTime(timeStr);
        String normalizedTime = formatTime(hm[0], hm[1]);

        SharedPreferences sp = prefs(context);
        String prevTime = sp.getString(KEY_TIME, "");
        SharedPreferences.Editor editor = sp.edit()
            .putBoolean(KEY_ENABLED, enabled)
            .putString(KEY_TIME, normalizedTime);

        if (wroteTodayDate != null) {
            editor.putString(KEY_LAST_WRITTEN_DATE, wroteTodayDate.trim());
        }

        if (!enabled) {
            cancelAlarmOnly(context);
            editor.putLong(KEY_NEXT_TRIGGER_AT, 0L).apply();
            return 0L;
        }

        long triggerAt = computeNextTriggerMillis(hm[0], hm[1]);
        // If the user moved the reminder time to a new future slot today, allow firing today again
        if (!normalizedTime.equals(prevTime)) {
            Calendar targetCal = Calendar.getInstance();
            targetCal.setTimeInMillis(triggerAt);
            String targetDay = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(targetCal.getTime());
            if (targetDay.equals(todayKey())) {
                editor.remove(KEY_LAST_FIRED_DATE);
            }
        }

        setAlarm(context, triggerAt);
        editor.putLong(KEY_NEXT_TRIGGER_AT, triggerAt).apply();
        return triggerAt;
    }

    public static long scheduleFromPrefs(Context context) {
        SharedPreferences sp = prefs(context);
        boolean enabled = sp.getBoolean(KEY_ENABLED, false);
        String timeStr = sp.getString(KEY_TIME, DEFAULT_TIME);
        if (!enabled) {
            cancelAlarmOnly(context);
            sp.edit().putLong(KEY_NEXT_TRIGGER_AT, 0L).apply();
            return 0L;
        }
        ensureChannel(context);
        int[] hm = parseTime(timeStr);
        long triggerAt = computeNextTriggerMillis(hm[0], hm[1]);
        setAlarm(context, triggerAt);
        sp.edit().putLong(KEY_NEXT_TRIGGER_AT, triggerAt).apply();
        return triggerAt;
    }

    public static long scheduleNextDay(Context context) {
        SharedPreferences sp = prefs(context);
        boolean enabled = sp.getBoolean(KEY_ENABLED, false);
        if (!enabled) {
            sp.edit().putLong(KEY_NEXT_TRIGGER_AT, 0L).apply();
            return 0L;
        }
        int[] hm = parseTime(sp.getString(KEY_TIME, DEFAULT_TIME));
        Calendar target = Calendar.getInstance();
        target.add(Calendar.DAY_OF_YEAR, 1);
        target.set(Calendar.HOUR_OF_DAY, hm[0]);
        target.set(Calendar.MINUTE, hm[1]);
        target.set(Calendar.SECOND, 0);
        target.set(Calendar.MILLISECOND, 0);
        long triggerAt = target.getTimeInMillis();
        setAlarm(context, triggerAt);
        sp.edit().putLong(KEY_NEXT_TRIGGER_AT, triggerAt).apply();
        return triggerAt;
    }

    private static void setAlarm(Context context, long triggerAtMillis) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;
        PendingIntent pi = alarmPendingIntent(context);
        alarmManager.cancel(pi);

        if (canScheduleExactAlarms(context)) {
            try {
                alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
                return;
            } catch (SecurityException ignored) {
                // Fall back to inexact Doze-safe alarm if permission was revoked
            }
        }
        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
    }

    public static void cancelAlarmOnly(Context context) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;
        alarmManager.cancel(alarmPendingIntent(context));
    }

    public static boolean showNotification(Context context, int notificationId, String title, String body) {
        ensureChannel(context);
        if (!hasNotificationPermission(context)) {
            return false;
        }

        String safeTitle = (title == null || title.trim().isEmpty()) ? DEFAULT_TITLE : title.trim();
        String safeBody = (body == null || body.trim().isEmpty()) ? DEFAULT_BODY : body.trim();

        Intent launchIntent = new Intent(context.getApplicationContext(), MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        launchIntent.putExtra("source", "daily_reminder");

        PendingIntent contentIntent = PendingIntent.getActivity(
            context.getApplicationContext(),
            notificationId,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_reminder)
            .setColor(Color.parseColor("#A855F7"))
            .setContentTitle(safeTitle)
            .setContentText(safeBody)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(safeBody))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setContentIntent(contentIntent);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        try {
            NotificationManagerCompat.from(context).notify(notificationId, builder.build());
            return true;
        } catch (SecurityException ignored) {
            return false;
        }
    }
}
