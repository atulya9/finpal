# Finpal mobile

Expo (React Native) app — **tracker-first**, not a WebView of finpal.site.

Current shell (#85):

- Bottom tabs (**horizontally scrollable**): **Add** · **Activity** · **Settings**
- **Add:** one free-form field (`500 travel` / `shopping 12.50`); category chips; date-time; Expense | Income; iOS keyboard opens on numbers/punctuation (switch to letters); Android uses default
- Amounts as **integer paise**; Settings chooses default startup (Add vs Activity)
- Long-press a row in Activity to delete
- Tools calculators stay on the website for now (not in the app shell)

We **do not use Expo Go**. Build a real `site.finpal.app` binary onto simulators.

## Prerequisites

- **iOS:** Xcode + Simulator (`xcode-select -s /Applications/Xcode.app/Contents/Developer`)
- **Android:** Android Studio, SDK, an AVD, and **JDK 21** (Gradle 8.x does not like Android Studio’s JBR 25)

```bash
export JAVA_HOME=$(/usr/libexec/java_home -v 21)
export ANDROID_HOME=$HOME/Library/Android/sdk
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
```

## First run (builds native app → installs on simulator)

```bash
cd mobile
npm install

# iOS Simulator (boots a sim, compiles, installs Finpal)
npm run ios

# Android emulator (start an AVD first, or let Expo start one)
npm run android
```

First build is slow (native compile). Later rebuilds are faster unless you change native deps.

Generated folders `mobile/ios/` and `mobile/android/` are local build output (gitignored). Recreate anytime with:

```bash
npx expo prebuild --clean
```

## Day-to-day (after the app is already installed)

```bash
npm start          # Metro bundler only
# Then open the Finpal app on the simulator (not Expo Go)
```

Or rebuild/reinstall:

```bash
npm run ios
npm run android
```

Bundle id / application id: `site.finpal.app`.
