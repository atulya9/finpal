# App Store Connect — App Privacy ("nutrition labels") answers

- [ ] **BLOCKING:** https://finpal.site/privacy must be **deployed and live before submitting**, with accurate SMS retention, deletion, and backup disclosures.
- [ ] Re-verify against current Apple/Google definitions before submitting.

Draft answers for App Store Connect **App Privacy**. The maintainer pastes these
by hand into the console; nothing here is generated or fetched.

**Privacy policy URL (required field in App Store Connect regardless of the
label):** https://finpal.site/privacy

Checked against the code on 2026-10-19:

- No user-data network calls found in `mobile/src` or `mobile/modules`, including
  searches for `fetch`, `XMLHttpRequest`, analytics SDKs, and native networking.
- No analytics, crash-reporting, advertising, or telemetry SDK in
  `mobile/package.json`.
- Ledger is on-device SQLite (`finpal.db`); settings are in AsyncStorage.
- Full SMS text is stored in `sms_events.body`, `sms_messages.body`, and
  `transactions.sms_body` (`mobile/src/db/schema.ts`), not just parsed fields.
  Deleting a transaction does not delete its `sms_events` text. There is no Trash
  feature.
- On iOS the app never touches the Messages inbox: bank texts arrive through an
  Apple **Shortcuts** App Intent in a user-configured automation
  (`mobile/modules/finpal-sms/ios-app/LogBankMessageIntent.swift`) or through
  manual paste. The native pending queue also stores message text locally
  (`mobile/modules/finpal-sms/ios/ShortcutSmsQueue.swift`).
- Settings → "Backup & restore" lets the user export the whole ledger
  (transactions, accounts, categories, labels, budgets, retained bank-message
  text, SMS rules) plus app preferences into one `.finpal` file. By default the
  file is not encrypted: anyone who gets the file can read the ledger and saved
  bank texts. The user can turn on "Encrypt with a passphrase"; then the file
  is encrypted on the device with that passphrase (scrypt key derivation,
  AES-256-GCM), Finpal never stores the passphrase, and a lost passphrase means
  the backup cannot be opened. The file is handed to the OS share sheet and the
  user chooses where it goes (Files, iCloud Drive, email, etc.). Finpal makes
  no network request
  and has no server; nothing is uploaded by Finpal and the file is never sent
  to the developer. Opening `finpal.site` in the browser attaches no ledger or
  SMS data; merchant-source URLs are static reference metadata, not uploads.
- **Backup caveat:** Finpal never sends data off the device; the user's own OS
  backup may copy it to their account. iCloud backups may include the database
  and bank texts in the user's own Apple account; Android Auto Backup is also
  not disabled in `mobile/app.json` and may copy them to their Google account.
  Finpal has no access to these accounts or backups. Confirm the release backup
  configuration below.

## Key definition

Apple's rule: data is **"collected"** when it is **transmitted off the device**
and kept longer than needed to service the request in real time. Processing
data on the device is not collection. No user-data upload is implemented in
Finpal. The user-initiated `.finpal` export is not a Finpal upload either: the
file leaves the device only through the OS share sheet to a destination the
user picks, and is never sent to the developer. The user's own OS backup is
separate from collection by
Finpal; do not promise that no copy can ever leave the phone.

---

## Expected label

**"Data Not Collected."**

## Question-by-question

Path: App Store Connect → your app → **App Privacy** → *Get Started*.

### "Is data collected from this app?"

**Answer: No, data is not collected from this app.**

The console then finishes the section and shows the "Data Not Collected" label.
Do not select data types merely because SMS text and transactions are stored
locally. The backup export does not change this answer: the transfer is
user-initiated through the OS share sheet to a destination the user chooses,
and it is never sent to the developer. If a future feature or SDK transmits
data, reassess the
answers rather than treating the answers below as permission to keep the same
label.

### Follow-up App Privacy questions

- **"Is this data linked to the user's identity?" — Answer: Not applicable.**
  No data type is declared as collected. Finpal has no login or server-side user
  profile; local ledger accounts are not app login accounts.
- **"Is this data used for tracking?"** (linking data with third-party data for
  advertising across apps/websites) — **Answer: No.** No tracking integration or
  advertising identifier use was found. The App Tracking Transparency prompt
  is not used. Data-type follow-ups are not applicable with no data collected.
- **Data collection purposes / "Used for tracking" tag — Answer: Not applicable.**
  No collected data types are selected; do not select analytics or advertising.
- **Privacy Policy URL — Answer:** https://finpal.site/privacy (required even
  with "Data Not Collected").
- **Privacy Choices URL (optional) — Answer:** leave blank unless the maintainer
  supplies a working privacy-choices page; do not invent a deletion endpoint.

### Data types and why each is "not collected"

| Data type | Why not collected |
| --- | --- |
| Financial Info (payment info, purchase history, other financial info) | Transactions are saved locally; Finpal does not transmit them. The user's own OS backup may copy the ledger to their account. |
| Other User Content / sensitive SMS content | Full message text is retained locally, not transmitted by Finpal. On iOS the Messages inbox is never read directly — user-configured Shortcuts or manual paste pass texts into the app. OS backups may include them. |
| Usage Data / Diagnostics (crashes, performance) | No crash or analytics SDK in the app; the app transmits no diagnostics. (iOS-level device diagnostics sent directly to Apple by the operating system, when the user opts in, are Apple's flow — they are not app-collected data and do not change this label.) |
| Contact Info, Location, Identifiers, Search History, Purchases, Sensors | None is transmitted by Finpal. Purchase details or personal information may exist in local texts/notes, but there is no IDFA/advertising use, location access, or contacts access feature. |

The user-initiated backup export does not change these rows: the
`.finpal` file goes to a destination the user picks through the OS share
sheet, never to the developer.

### Deletion / account questions

- **Does the app allow account creation? — Answer: No.** No Finpal login or
  server account exists, so there is no app-account deletion flow.
- **How can users delete their data? — Answer:** deleting a transaction
  permanently removes that row, not its retained `sms_events` text. There is no
  Trash feature. Uninstalling removes all Finpal local data, including databases,
  queues, and settings. It does not delete original Messages texts or copies in
  the user's OS backup; the user manages iCloud backups in Apple/device settings.

### Cross-checks before submitting

- **Third-party SDKs:** no analytics, crash-reporting, or advertising SDK is
  listed in `mobile/package.json`, and no user-data upload was found in the
  reviewed app/module code. Verify the final release's bundled SDKs and privacy
  manifests; "Data Not Collected" does not waive those checks.
- **ATT (App Tracking Transparency):** not used; no advertising identifier.
- **Shortcuts/App Intents:** run entirely on-device; they pass the bank text from
  the Messages automation into the app's local queue.
- **Attribution/city data:** none — no attribution SDK, no install tracking.
- **Backup export:** user-initiated only; Finpal hands the `.finpal` file to
  the OS share sheet and transmits nothing itself.

If any of this ever changes (a network feature, an SDK that pings home, ad
support), reassess the label against what is actually transmitted.

## Open questions for the maintainer

1. **Backup decision.** Keep OS backup and disclose that the database, including
   full bank texts, may be copied to the user's Apple/Google account, or exclude
   it? Confirm iCloud handling and the Android decision (`android.allowBackup: false`
   / data-extraction rules, including device transfer). These docs do not
   disable backup. Policy and user-facing copy must match the shipped behavior.
2. **Keep the check green over time.** Reassess the "Data Not Collected" label
   for any future analytics, crash reporter, remote config, or sync feature,
   and whenever the backup export or restore flow changes; review the actual
   data flow before re-answering.
3. **Diagnostics nuance.** Users who opt into Apple's diagnostics sharing send
   system-level data directly to Apple (App Store Connect's "Crashes" section).
   This does **not** count as app-collected data under Apple's rules, but be
   aware it exists and is separate from the label.
4. **Privacy policy / copy.** Complete the blocking URL checklist above. The
   policy must explain retained full SMS text, the limits of transaction
   deletion, OS backups, and the user-initiated backup export, not
   claim that messages are discarded or that no copy ever leaves the phone.
5. **Privacy manifest.** Verify the final app and bundled SDK
   `PrivacyInfo.xcprivacy` files, including required-reason API declarations, and
   confirm no collected data types or tracking are declared. Do not assume the
   source-code search covers the generated release archive.
