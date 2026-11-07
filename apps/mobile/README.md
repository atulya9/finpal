# Finpal mobile

A **tracker-first**, fully **on-device** expense tracker for Android and iOS, built as an Expo (React Native) app. It is a native app, not a WebView of finpal.site. **No financial data leaves the device** — parsing, the ledger, and every other calculation run locally.

## What's in the app

- **SQLite ledger** (`src/db/`, `expo-sqlite`, `finpal.db`); every amount is stored as an **integer paise** value.
- **Tabs: Add · Activity · Settings** (horizontally scrollable bottom tabs in `App.tsx`; screens under `src/screens/`):
  - **Add** — one free-form entry field (`500 travel` / `shopping 12.50`), category chips, date-time, Expense | Income.
  - **Activity** — searchable, filterable list by Type (Expense / Income / Transfer); the transactions list shows accounts, labels, and categories, and long-pressing a row lets you edit or delete it.
  - **Settings** — app preferences plus **Customize**, where you manage categories, labels, accounts, and budgets, and can turn on an optional biometric lock when the app opens.
- Transactions have a **purpose** (`kind`: spend, income, transfer) plus debit/credit amounts. Transfers need from/to accounts and never count toward spend, income, or budgets.

## Bank message capture (on device)

- **Android:** the local Expo module in `apps/mobile/modules/finpal-sms` receives bank SMS and bank notification texts and hands them to the on-device parser under `src/sms/`.
- **iOS:** bank text messages can be shared from Apple **Shortcuts** into the app (an App Intent in `modules/finpal-sms/ios-app/LogBankMessageIntent.swift`); setup is in Settings.
- Recognised bank wordings live in `apps/mobile/src/sms/templates.ts` — see ["Adding a bank SMS template"](../../CONTRIBUTING.md#adding-a-bank-sms-template) to extend them.

## Prerequisites

- **iOS:** Xcode + Simulator (`xcode-select -s /Applications/Xcode.app/Contents/Developer`)
- **Android:** Android Studio, SDK, an AVD, and **JDK 21** (Gradle 8.x does not like Android Studio's JBR 25)

```bash
export JAVA_HOME=$(/usr/libexec/java_home -v 21)
export ANDROID_HOME=$HOME/Library/Android/sdk
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
```

## First run (builds native app → installs on simulator)

```bash
# once, from the repo root (installs every workspace)
npm install
cd apps/mobile

# iOS Simulator (boots a sim, compiles, installs Finpal)
npm run ios

# Android emulator (start an AVD first, or let Expo start one)
npm run android
```

First build is slow (native compile). Later rebuilds are faster unless you change native deps.

Generated folders `apps/mobile/ios/` and `apps/mobile/android/` are local build output (gitignored). Recreate anytime with:

```bash
npx expo prebuild --clean
```

See [RELEASING.md](RELEASING.md) for signed Android releases and signing-key setup.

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

## Tests

Tests use Vitest from the repo-root devDependencies (config: `vitest.config.ts` in this folder). This is what CI runs:

```bash
npm run test        # from apps/mobile/
npm run typecheck   # tsc --noEmit
# or from the repo root:
npm run test:mobile
npm run typecheck:mobile
```

## Workspace

The app is the `apps/mobile` npm workspace. There is one `package-lock.json`, at the repo root; run `npm install` there. The app's dependencies are installed under `apps/mobile/node_modules` (kept separate from the website's React and TypeScript versions). Shared pure TypeScript (tax concepts, tax-year utilities) comes from `@finpal/shared` in `packages/shared`; Expo's default Metro config detects the workspace root and watches it, so no Metro changes are needed.

Bundle id / application id: `site.finpal.app`.
