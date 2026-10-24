# Finpal mobile (Expo)

Tracker-first React Native app. Root [`AGENTS.md`](../AGENTS.md) has product rules.

- Do not reintroduce Capacitor, Expo Go as the default workflow, or a WebView of the website.
- Prefer `npm run ios` / `npm run android` (`expo run:*`).
- UI: follow [`DESIGN.md`](DESIGN.md). Build with tokens from `src/theme.ts` and components from `src/ui/` (Button, BackButton, IconButton, Chip) rather than restyling per screen.
- Shell: scrollable bottom tabs in `App.tsx` (Add · Activity · Settings); screens under `src/screens/`.
- Ledger is **SQLite** (`src/db/`, `expo-sqlite`, `finpal.db`). Amounts are **integer paise**.
- Entry/Activity use **categories** (at most one per transaction; optional on Add). Labels (many per transaction) are picked on Add/edit and shown on Activity. **Accounts** (at most one) are picked on Add and Activity edit, shown on the list, and available in search/filters. Manage categories, labels, and accounts in Customize.
- A transaction has a **purpose** (`kind`: spend, income, transfer) plus debit/credit. Transfers need from and to accounts and never enter spend, income, net, or budgets — tag SIPs and the like with a category or label. **Ignored** rows stay in Activity (muted) and are excluded from every metric. Filter Type: Expense / Income / Transfer. Trash **permanently deletes** the row.
- Settings stay in AsyncStorage.
- Empty ledger: a welcome screen before the tabs (no tab bar, not a modal). A circular arrow opens the entry field. Then the entry legend (`500` / `coffee` / `.food`) until the first save, then Activity once with a month hint and a dismissible “Explore the tutorial” link. Customize keeps a top prompt until the tutorial is opened or “Don’t show again”, and a Tutorial row at the bottom. Each tutorial topic starts a spotlight tour on the real screen. Account and budget tours continue on the create form, then return to the list. An existing ledger skips the welcome screen, legend, and Activity intro.
- Android date/time: use imperative `DateTimePickerAndroid.open` (date then time).
- v20 is the baseline in `src/db/schema.ts`. Schema changes are appended as steps to the ordered `MIGRATIONS` list in `src/db/client.ts` (each step runs in a transaction and bumps `user_version` by one; bump `SCHEMA_VERSION` with it; foreign keys are off during steps and `foreign_key_check` must pass before each commits). Databases older than v20 are unsupported pre-release builds.
- Pending migrations first write a backup to `<documents>/pre-migration/` (newest 3 kept) and roll back to it if a step fails.
- Share pure TS engines from repo `src/` later; keep mobile UI native.
- Expo docs: https://docs.expo.dev/versions/v57.0.0/
