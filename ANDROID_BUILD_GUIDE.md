# Android APK build guide — DW KHAN TOURNAMENT

This archive contains the web app and backend source. It does NOT contain a compiled APK or a generated native Android project.

## Required before APK build
1. Deploy the Node.js server and PostgreSQL database using the instructions in README.md.
2. Confirm the deployed HTTPS website works on a phone.
3. On a computer with Node.js 20+ and Android Studio installed, add a Capacitor shell:

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "DW KHAN TOURNAMENT" "com.dwkhan.tournament" --web-dir public
```

For a production app, configure the deployed HTTPS URL as the Capacitor server URL in `capacitor.config.ts` (do not use localhost), then run:

```bash
npx cap add android
npx cap sync android
npx cap open android
```

Build > Generate Signed Bundle / APK in Android Studio. Keep the signing keystore private and backed up.

A native Android build requires Android SDK/Gradle tooling and signing credentials; these are not included in this ZIP.
