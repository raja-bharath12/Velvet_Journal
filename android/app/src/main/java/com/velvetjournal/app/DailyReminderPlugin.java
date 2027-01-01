package com.velvetjournal.app;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "DailyReminder",
    permissions = {
        @Permission(
            alias = "notifications",
            strings = {Manifest.permission.POST_NOTIFICATIONS}
        )
    }
)
public class DailyReminderPlugin extends Plugin {

    private String resolvePermissionString() {
        Context context = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) {
                PermissionState state = getPermissionState("notifications");
                if (state == PermissionState.PROMPT) {
                    return "default";
                }
                return "denied";
            }
            PermissionState state = getPermissionState("notifications");
            if (state == PermissionState.GRANTED) {
                return "granted";
            }
            if (state == PermissionState.DENIED) {
                return "denied";
            }
            return "default";
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled() ? "granted" : "denied";
    }

    private JSObject buildStatusObject() {
        Context context = getContext();
        SharedPreferences sp = ReminderScheduler.prefs(context);
        boolean enabled = sp.getBoolean(ReminderScheduler.KEY_ENABLED, false);
        String time = sp.getString(ReminderScheduler.KEY_TIME, ReminderScheduler.DEFAULT_TIME);
        long nextTriggerAt = sp.getLong(ReminderScheduler.KEY_NEXT_TRIGGER_AT, 0L);

        JSObject ret = new JSObject();
        ret.put("permission", resolvePermissionString());
        ret.put("exactAlarmAllowed", ReminderScheduler.canScheduleExactAlarms(context));
        ret.put("scheduled", enabled && nextTriggerAt > 0L);
        ret.put("time", time);
        ret.put("nextTriggerAt", nextTriggerAt);
        return ret;
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        ReminderScheduler.ensureChannel(getContext());
        call.resolve(buildStatusObject());
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        ReminderScheduler.ensureChannel(getContext());
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            JSObject ret = new JSObject();
            ret.put("permission", resolvePermissionString());
            call.resolve(ret);
            return;
        }

        if (getPermissionState("notifications") == PermissionState.GRANTED
            && NotificationManagerCompat.from(getContext()).areNotificationsEnabled()) {
            JSObject ret = new JSObject();
            ret.put("permission", "granted");
            call.resolve(ret);
            return;
        }

        requestPermissionForAlias("notifications", call, "notificationsPermissionCallback");
    }

    @PermissionCallback
    private void notificationsPermissionCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("permission", resolvePermissionString());
        call.resolve(ret);
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        String time = call.getString("time", ReminderScheduler.DEFAULT_TIME);
        String wroteTodayDate = call.getString("wroteTodayDate");

        long nextTriggerAt = ReminderScheduler.schedule(getContext(), enabled, time, wroteTodayDate);

        JSObject ret = buildStatusObject();
        ret.put("ok", true);
        ret.put("nextTriggerAt", nextTriggerAt);
        call.resolve(ret);
    }

    @PluginMethod
    public void markWroteToday(PluginCall call) {
        String date = call.getString("date", "");
        SharedPreferences.Editor editor = ReminderScheduler.prefs(getContext()).edit();
        if (date == null || date.trim().isEmpty()) {
            editor.remove(ReminderScheduler.KEY_LAST_WRITTEN_DATE);
        } else {
            editor.putString(ReminderScheduler.KEY_LAST_WRITTEN_DATE, date.trim());
        }
        editor.apply();

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void sendTestNotification(PluginCall call) {
        String title = call.getString("title", ReminderScheduler.DEFAULT_TITLE);
        String body = call.getString("body", "Daily reminder test — your streak stays alive when you write today!");
        boolean ok = ReminderScheduler.showNotification(
            getContext(),
            ReminderScheduler.TEST_NOTIFICATION_ID,
            title,
            body
        );
        JSObject ret = new JSObject();
        ret.put("ok", ok);
        call.resolve(ret);
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve(new JSObject().put("ok", false));
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
            intent.setData(Uri.parse("package:" + activity.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                activity.startActivity(intent);
                call.resolve(new JSObject().put("ok", true));
                return;
            } catch (Exception ignored) {
                // Fall back to app details settings below
            }
        }
        openNotificationSettings(call);
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve(new JSObject().put("ok", false));
            return;
        }
        Intent intent = new Intent();
        intent.setAction(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
        intent.putExtra(Settings.EXTRA_APP_PACKAGE, activity.getPackageName());
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            activity.startActivity(intent);
            call.resolve(new JSObject().put("ok", true));
        } catch (Exception e) {
            call.resolve(new JSObject().put("ok", false));
        }
    }
}
