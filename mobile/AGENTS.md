# Finpal mobile (Expo)

Tracker-first React Native app. Root [`AGENTS.md`](../AGENTS.md) has product rules.

- Do not reintroduce Capacitor, Expo Go as the default workflow, or a WebView of the website.
- Prefer `npm run ios` / `npm run android` (`expo run:*`).
- Shell: scrollable bottom tabs in `App.tsx` (Add · Activity · Settings); screens under `src/screens/`.
- Manual ledger for now (`src/storage.ts` + AsyncStorage). Amounts are **integer paise**; display as rupees.paise.
- Android date/time: use imperative `DateTimePickerAndroid.open` (date then time).
- Shared types/parser/SQLite later (#76–#78).
- Share pure TS engines from repo `src/` later; keep mobile UI native.
- Expo docs: https://docs.expo.dev/versions/v57.0.0/
