package com.velvetjournal.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/**
 * Receives scheduled daily reminder alarms from AlarmManager, posts the notification
 * if the user has not written today, and schedules the next day's alarm.
 */
public class DailyReminderReceiver extends BroadcastReceiver {

    public static final String ACTION_DAILY_REMINDER = "com.velvetjournal.app.ACTION_DAILY_REMINDER";

    @Override
    public void onReceive(Context context, Intent intent) {
        SharedPreferences sp = ReminderScheduler.prefs(context);
        if (!sp.getBoolean(ReminderScheduler.KEY_ENABLED, false)) {
            return;
        }

        String today = ReminderScheduler.todayKey();
        String lastWritten = sp.getString(ReminderScheduler.KEY_LAST_WRITTEN_DATE, "");
        String lastFired = sp.getString(ReminderScheduler.KEY_LAST_FIRED_DATE, "");

        if (!today.equals(lastWritten) && !today.equals(lastFired)) {
            boolean shown = ReminderScheduler.showNotification(
                context,
                ReminderScheduler.REMINDER_NOTIFICATION_ID,
                ReminderScheduler.DEFAULT_TITLE,
                ReminderScheduler.DEFAULT_BODY
            );
            if (shown) {
                sp.edit().putString(ReminderScheduler.KEY_LAST_FIRED_DATE, today).apply();
            }
        }

        ReminderScheduler.scheduleNextDay(context);
    }
}
