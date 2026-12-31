# Velvet Journal — Android APK Packaging (Standalone Offline + Optional PC Sync)

Velvet Journal includes `src/offlineStore.ts`, which automatically enables **100% standalone offline storage** inside an Android WebView/APK (no Node server needed!). Users can also optionally enter their PC URL under **Settings → Android & PC Apps → Optional PC Sync Server URL**.

## Build the Android APK using Capacitor (JDK 21 + Android SDK detected on this PC)
1. Install Capacitor packages:
   ```powershell
   npm install @capacitor/core @capacitor/android
   npm install -D @capacitor/cli
   ```
2. Build the production frontend:
   ```powershell
   npm run build
   ```
3. Add & sync the Android project:
   ```powershell
   npx cap add android
   npx cap sync android
   ```
4. Ensure microphone permission is added in `android/app/src/main/AndroidManifest.xml` (for Voice Notes):
   ```xml
   <uses-permission android:name="android.permission.RECORD_AUDIO" />
   <uses-permission android:name="android.permission.INTERNET" />
   ```
5. Build the debug APK with Gradle:
   ```powershell
   cd android
   .\gradlew.bat assembleDebug
   ```
   Output APK: `android\app\build\outputs\apk\debug\app-debug.apk`
6. Install on a connected phone via ADB:
   ```powershell
   adb install -r android\app\build\outputs\apk\debug\app-debug.apk
   ```

## Alternative: Instant Android Install (No Build Required)
Open Velvet Journal over your Wi-Fi URL in Chrome on Android and tap **Menu → Add to Home screen** / **Install app** — it runs full-screen with offline caching via `public/sw.js` and the Android bottom navigation bar!
