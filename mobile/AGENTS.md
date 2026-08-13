# Finpal mobile (Expo)

Blank React Native app for the tracker-first product. Root [`AGENTS.md`](../AGENTS.md) has product rules.

- Do not reintroduce Capacitor, Expo Go as the default workflow, or a WebView of the website.
- Prefer `npm run ios` / `npm run android` (`expo run:*`) so the real app binary lands on simulators.
- Share pure TS engines from repo `src/` later; keep mobile UI native.
- Expo docs for this SDK: https://docs.expo.dev/versions/v57.0.0/
