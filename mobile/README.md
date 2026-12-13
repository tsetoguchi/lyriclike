# LyricLike mobile apps

The iOS and Android apps are the website bundled with [Capacitor](https://capacitorjs.com).
The site has no build step and keeps none: `copy-web.mjs` copies its static
files into `www/`, and Capacitor puts that folder in the apps. The code that
only runs inside an app is `native-shell.js` and `native-socket.js` at the
site root. On the website they do nothing.

## Android

You need Android Studio and JDK 21. Capacitor 8 pins Gradle 8.14, which can't
read the newer Java that Android Studio bundles (25 at the time of writing), so
install a separate JDK 21 (`winget install EclipseAdoptium.Temurin.21.JDK`) and
pick it under Settings > Build, Execution, Deployment > Build Tools > Gradle >
Gradle JDK.

```
cd mobile
npm install
npm run android      # copies the site, syncs, opens Android Studio
```

To build the debug APK without Android Studio, point `JAVA_HOME` at the JDK 21
and `ANDROID_HOME` at the SDK, then run `./gradlew assembleDebug` in
`mobile/android`. The APK lands in `app/build/outputs/apk/debug/`.

Or run it from Android Studio on an emulator or a phone. The API calls go to
https://lyriclike.com, so sign-in and saving use the real site.

`npm install` also applies `patches/` to the installed packages
(patch-package). The one patch keeps @capacitor/haptics' iOS generators
prepared, so a buzz plays without the Taptic Engine's wake-up delay, and adds
the `prepareImpact` and `prepareNotification` calls haptics.js readies them
with. Updating @capacitor/haptics means remaking the patch for the new version.

Run `npm run sync` after any change to the site's files. `www/` and
`android/app/src/main/assets/public` are rebuilt each time and are not
tracked.

### Release build for Google Play

Play takes a signed `.aab`. You sign it with your own upload key, and Google
re-signs it for phones (Play App Signing).

1. Make the upload key once, with the `keytool` in your JDK 21 `bin` folder
   (for example
   `C:\Program Files\Eclipse Adoptium\jdk-21.0.13.9-hotspot\bin\keytool.exe`):

   ```
   keytool -genkeypair -v -keystore lyriclike-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```

   It asks for a password and a name. Keep the `.jks` file and the password
   outside the repo and outside Dropbox, with a backup copy somewhere safe
   (a password manager is fine). If you lose it, you have to ask Google to
   reset the upload key, which takes days.

2. Tell Gradle where the key is. Add these four lines to
   `C:\Users\<you>\.gradle\gradle.properties` (not the one in this repo), or
   set them as environment variables with the same names. The key password
   is the same as the store password unless you chose a different one.

   ```
   LYRICLIKE_UPLOAD_STORE_FILE=C:/keys/lyriclike-upload.jks
   LYRICLIKE_UPLOAD_STORE_PASSWORD=...
   LYRICLIKE_UPLOAD_KEY_ALIAS=upload
   LYRICLIKE_UPLOAD_KEY_PASSWORD=...
   ```

   Without them, debug builds work as before and a release build stops
   with a message naming the missing values.

3. Build, with `JAVA_HOME` set to the JDK 21 (Gradle can't run on Android
   Studio's bundled JDK 25). `npm run sync` copies the site and syncs it
   into the app.

   ```
   cd mobile
   npm run sync
   cd android
   gradlew.bat bundleRelease
   ```

   On a Mac or Linux it is `./gradlew`. The file lands in
   `android/app/build/outputs/bundle/release/app-release.aab`.

   Use `gradlew bundleRelease`, not `npx cap build android`. `cap build`
   expects Gradle to make an unsigned bundle and signs it afterwards with a
   key passed on the command line, so it doesn't fit this setup.

4. The first upload can leave out the version flags (it gets code 1, name
   1.0). Each later upload needs the code one higher than the last, or Play
   rejects it:

   ```
   gradlew.bat bundleRelease -PLYRICLIKE_VERSION_CODE=2 -PLYRICLIKE_VERSION_NAME=1.1
   ```

   The version name is what people see in the store. Environment variables
   with the same names work too.

In Play Console, accept Play App Signing when you upload the first `.aab`.
A new personal developer account must run a closed test with at least 12
testers for 14 days in a row before it can publish to everyone.

What was set up by hand in `android/`:
- `AndroidManifest.xml`: the `lyriclike://auth` filter that Google sign-in
  returns through, and `allowBackup="false"` so the session token is not
  copied to Google's backups.
- Launcher icons, from `assets/icon-only.png` with `@capacitor/assets`.
- A plain `#0a0d13` launch screen in place of Capacitor's default splash.

## iOS

iOS apps only build on a Mac, so the builds run on a GitHub macOS runner
(`.github/workflows/ios.yml`, started by hand from the Actions tab). The project
in `ios/` was made with `npx cap add ios` and then set up by hand, without
Xcode:
- `Info.plist`: the `lyriclike` URL scheme that Google sign-in returns through,
  `ITSAppUsesNonExemptEncryption` off (the app only talks HTTPS), `arm64`, and a
  dark interface, since the site is dark only.
- iPhone only (`TARGETED_DEVICE_FAMILY = 1`), iOS 15 and up.
- `App.entitlements`: the Sign in with Apple capability.
- A plain `#0a0d13` launch screen, and the 1024 px App Store icon (the 512 px
  site icon with every pixel doubled, and no transparency, which the App Store
  rejects).

To build: run the workflow without "upload" to check the app compiles (no
secrets needed). To send a build to TestFlight, run it from `main` with
"upload" ticked, after adding the repo secrets listed at the top of the
workflow file. The app's bundle ID, `com.lyriclike.app`, has to exist in the
Apple developer account with the Sign in with Apple capability turned on.

After changing the site's files, run `npm run sync` here so `ios/App/App/public`
is rebuilt. It isn't tracked.

## Checks before each release

- Sign in with email and with Google, save a page, reload.
- Open a shared page on two devices and type in both (live editing).
- Put the app in the background and bring it back; the live session should
  reconnect.
- Airplane mode: rhymes and syllable counts still work.
- Sign out, then check that the token is gone (the next launch is signed out).

`npm audit` reports moderate issues in `rimraf` and `glob`, which the
Capacitor CLI uses at build time. They are not in the apps.
