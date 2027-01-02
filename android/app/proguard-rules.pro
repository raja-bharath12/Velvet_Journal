# Velvet Journal release ProGuard / R8 keep rules

# Keep Capacitor plugin classes, annotations, and JS-invoked methods for reflection
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod public *;
    @com.getcapacitor.annotation.PermissionCallback *;
    @com.getcapacitor.annotation.ActivityCallback *;
}

# Explicitly keep Velvet Journal native plugins and reminder receivers
-keep class com.velvetjournal.app.BiometricLockPlugin { *; }
-keep class com.velvetjournal.app.DailyReminderPlugin { *; }
-keep class com.velvetjournal.app.AppExitPlugin { *; }
-keep class com.velvetjournal.app.PdfExportPlugin { *; }
-keep class com.velvetjournal.app.DailyReminderReceiver { *; }
-keep class com.velvetjournal.app.DailyReminderBootReceiver { *; }
-keep class com.velvetjournal.app.ReminderScheduler { *; }

# Keep annotation metadata used by Capacitor plugin bridge
-keepattributes *Annotation*,Signature,SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
