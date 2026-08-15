# Finpal mobile (Expo)

Tracker-first React Native app. Root [`AGENTS.md`](../AGENTS.md) has product rules.

- Do not reintroduce Capacitor, Expo Go as the default workflow, or a WebView of the website.
- Prefer `npm run ios` / `npm run android` (`expo run:*`).
- Shell: scrollable bottom tabs in `App.tsx` (Add · Activity · Settings); screens under `src/screens/`.
- Ledger is **SQLite** (`src/db/`, `expo-sqlite`, `finpal.db`). Amounts are **integer paise**.
- Entry/Activity/Settings use **categories** (one per transaction). Do not surface labels in the UI.
- Settings stay in AsyncStorage. First launch one-shots the old `finpal.manual-transactions.v3` key into SQLite.
- Android date/time: use imperative `DateTimePickerAndroid.open` (date then time).
- Schema is still in flux; append migrations in `src/db/client.ts` rather than rewriting history later.
- Share pure TS engines from repo `src/` later; keep mobile UI native.
- Expo docs: https://docs.expo.dev/versions/v57.0.0/
