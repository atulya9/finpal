# Google Play — Data safety answers

- [ ] **BLOCKING:** https://finpal.site/privacy must be **deployed and live before submitting**, with accurate SMS retention, deletion, and backup disclosures.
- [ ] Re-verify against current Apple/Google definitions before submitting.

Draft answers for the Play Console **Data safety** form and the separate
**SMS and Call Log permissions declaration**, plus foreground-service checks.
The maintainer pastes these by hand into the console.

**Privacy policy URL:** https://finpal.site/privacy

Everything below was checked against the code on 2026-10-19:

- No user-data network calls found in `mobile/src` or `mobile/modules`, including
  searches for `fetch`, `XMLHttpRequest`, analytics SDKs, and native networking.
- No analytics, crash-reporting, advertising, or telemetry SDK in
  `mobile/package.json`.
- Ledger is on-device SQLite (`finpal.db`); settings in AsyncStorage. All parsing
  runs on the device.
- Full SMS text is stored in `sms_events.body`, `sms_messages.body`, and
  `transactions.sms_body` (`mobile/src/db/schema.ts`), and in the native pending
  queue (`mobile/modules/finpal-sms/android/src/main/java/site/finpal/sms/SmsQueue.kt`).
  Deleting a transaction does not delete its `sms_events` text. There is no Trash
  feature.
- Settings → "Backup & restore" lets the user export the whole ledger
  (transactions, accounts, categories, labels, budgets, retained bank-message
  text, SMS rules) plus app preferences into one `.finpal` file. By default the
  file is not encrypted: anyone who gets the file can read the ledger and saved
  bank texts. The user can turn on "Encrypt with a passphrase"; then the file
  is encrypted on the device with that passphrase (scrypt key derivation,
  AES-256-GCM), Finpal never stores the passphrase, and a lost passphrase means
  the backup cannot be opened. The file is handed to the OS share sheet and the
  user chooses where it goes (Files, Google Drive, email, etc.). Finpal makes
  no network request and has no server; nothing is uploaded by Finpal and the
  file is never sent to the developer. Pasting text and iOS Shortcuts are still
  local inputs.
  Opening `finpal.site` in the browser attaches no ledger or SMS data;
  merchant-source URLs in the code are static reference metadata, not uploads.
- **Backup caveat:** Finpal never sends data off the device; the user's own OS
  backup may copy it to their account. Android Auto Backup is not disabled
  (`android.allowBackup` is not set to `false` in `mobile/app.json`). Backups may
  include the database and bank texts in the user's own Google account; iCloud
  backups may do the same in their Apple account on iOS. Finpal has no access to
  those accounts or backups. Confirm the release backup configuration below.

## Key definition

Google's own rule: a user data type is **"collected"** only when it is
**transmitted off the user's device**. Data that is read with a permission but
then processed entirely on the device is **not** collected and must **not** be
declared on this form. Finpal reads and stores SMS text locally without uploading
it, so the expected collection/sharing answers are **No**. The user-initiated
export is not a Finpal upload either: the file leaves the device only through
the OS share sheet to a destination the user picks, and is never sent to the
developer. The user's own OS
backup is separate from a Finpal upload; do not promise that no copy can ever
leave the phone.

---

## Form 1 — Data safety

Path: Play Console → App content → Data safety → "Does your app collect or share
user data?"

### Does your app collect or share any of the required user data types?

**Answer: No — the app does not collect or share any of these data types.**

Reasoning for the reviewer-facing free text (if the form offers one):

> Finpal processes and stores the expense ledger, full SMS text, and settings
> locally. Finpal makes no upload: data leaves the device only when the user
> exports a `.finpal` backup — by default unencrypted, or optionally encrypted
> on the device with a passphrase the user chooses — handed to the OS share
> sheet so the user chooses where it goes, or when their own OS backup copies
> data to their account. The export file is never sent to the developer.
> Finpal has no server holding user data, makes no network request, and has no
> access to those backups or to the user's chosen export destination. On-device
> processing and a user-initiated export to the user's own destination are not
> "collection" or "sharing" by the developer under Google's Data safety
> definition.

After this answer the console marks the app "No user data collected or shared"
and skips the detailed questions. The per-type answers below are for the case
where a reviewer question or a later code change forces the detailed flow; they
must stay consistent with the "No" above (do **not** declare any type as
collected just because a permission exists).

### Data types, one by one

| Data type | Collected? | Shared? | Why |
| --- | --- | --- | --- |
| Financial info (payment info, purchase history, other) | **No** | **No** | Transactions are typed in or parsed from bank texts, then saved to local SQLite. Finpal does not transmit them; see the OS-backup caveat above. |
| Messages — SMS | **No** | **No** | `RECEIVE_SMS` receives new texts; `READ_SMS` reads existing inbox texts for Settings → Reload messages. Full message text is stored locally, not uploaded by Finpal. Permissions are declared separately (Form 2). |
| Messages — other user messages, email | **No** | **No** | No email or chat integration; any user-pasted text is processed locally, not uploaded. |
| App activity (in-app actions, search history, installs) | **No** | **No** | No activity tracking is transmitted by Finpal. |
| App info & performance (crash logs, diagnostics) | **No** | **No** | No crash-reporting or analytics SDK exists in the app. |
| Device or other IDs (advertising ID, etc.) | **No** | **No** | No SDK requests any identifier; there is no advertising to attribute. |
| Location, Personal info, Health, Photos/videos, Audio, Files & documents, Contacts | **No** | **No** | No collection or sharing by Finpal. Texts or notes may contain personal details locally; there is no location, media, or contacts access feature. |

The user-initiated backup export does not change these answers: the
`.finpal` file goes to a destination the user picks through the OS share
sheet, never to the developer.

### Security / deletion questions

These only appear if a data type is declared as collected. With the "No" answer
above they should not show. Finpal holds no server-side copy; a user's OS backup
may still exist.

- **"Is data that is collected encrypted in transit?" — Answer: Not applicable.**
  Finpal does not transmit user data. Do not claim encryption for a nonexistent
  Finpal upload or make guarantees about OS-backup transport. If the console
  forces a Yes/No answer, confirm the live form's guidance rather than guessing.
- **"Can you provide a way for users to request that their data is deleted?"** —
  **Answer: Not applicable to developer-held data; Finpal has none.** In-app
  deletion permanently removes a transaction row, but not its retained
  `sms_events` text. There is no Trash feature. Uninstalling removes all Finpal
  local data, including its databases, queues, and settings, but not the original
  texts in Messages or copies in the user's OS backup. Users manage those
  backups through their Google account/device settings.
- **Account deletion URL** — Only asked for apps that allow account creation.
  Finpal has no accounts or server; answer "the app doesn't allow account
  creation."

Finpal does not sell user data, share it for advertising, or send it to third
parties; the backup export goes only where the user sends it. This is not a
claim that OS backups are disabled.

---

## Form 2 — SMS and Call Log permissions declaration

Required because the app declares `READ_SMS` and `RECEIVE_SMS`
(`mobile/app.json` and `mobile/modules/finpal-sms/android/src/main/AndroidManifest.xml`).
Path: Play Console → App content → "SMS and Call Log permissions" (Play may
block submissions until this is filled).

### Which permissions does your app request?

**Answer:** `READ_SMS` and `RECEIVE_SMS`.

- `RECEIVE_SMS` — receives **new incoming texts** to identify bank transactions
  locally (`mobile/modules/finpal-sms/android/src/main/java/site/finpal/sms/SmsReceiveReceiver.kt`).
- `READ_SMS` — reads **existing inbox texts** to identify bank transactions
  through **Settings → Reload messages** (`mobile/src/sms/reloadInbox.ts`), not
  merely by turning capture on. The permission is **not scoped to bank SMS**:
  the native inbox reader reads existing inbox texts, then the local parser
  identifies transactions (`FinpalSmsModule.kt`). New incoming texts also enter
  the native queue before local parsing; do not claim bank-only permission access.

No Call Log permission is requested. Other Android permissions are covered below.

### What is the core, main, or prominent functionality of the app that uses these permissions?

**Answer:**

> Finpal is a private, on-device expense tracker. Its core feature is automatic
> expense tracking from bank SMS: when a bank sends the user a debit/credit text,
> Finpal parses it locally and turns it into a candidate transaction (with amount,
> date, merchant, and account) in the user's personal ledger. This only works if
> the app can receive new texts (RECEIVE_SMS) and read existing inbox texts when
> the user taps Settings → Reload messages (READ_SMS). The parser identifies
> bank transactions locally. Message text is stored on the phone. Finpal does
> not upload data; it leaves the device only when the user exports a backup and
> chooses where to save it, or when their own OS backup copies it to their
> account.

### Permitted use case

**Answer: SMS-based money management.** This is the permitted-use exception for
apps that are **not the default SMS handler**. Finpal is an expense tracker, not
a messaging app, and is requesting this exception. Approval is up to Play; attach
the demo video described below.

### Why can't the alternatives be used?

- **Manual entry / paste:** supported, and neither requires `READ_SMS`. They
  require an action for each transaction, so they do not provide automatic
  capture or inbox rebuilding. They remain alternatives for users who decline
  SMS access, not replacements for the automatic feature.
- **Bank APIs:** bank SMS is the only universal machine-readable signal for
  Indian bank transactions available to this cross-bank tracker. No bank API is
  available on-device for Finpal to use instead.

### Prominent disclosure / consent

The **Privacy** switch calls the runtime permission prompt directly
(`mobile/src/screens/PrivacyScreen.tsx`, around lines 66–68). **Settings → Reload
messages** can also request access if it is missing (`reloadInbox.ts`). The
current Privacy copy says "the message is not kept" and "only uses new texts";
both are incorrect. Play expects a prominent disclosure plus an explicit accept
tap **before** the runtime prompt. Fix the copy and consent flow; these docs do
not implement that change. Suggested disclosure for maintainer review:

> With your permission, Finpal reads new SMS texts, including in the background,
> to find bank transactions for your expense ledger. When you tap Settings →
> Reload messages, it also reads existing inbox texts. Message text and parsed
> transactions are stored on your phone. Finpal uploads nothing by itself; data
> leaves the phone only when you export a backup file and choose where to send
> it, or through your own OS backup, which may copy it to your Google account.
> You can revoke SMS access in Android settings through Privacy.
> Revoking access or deleting a transaction does not delete the saved source
> texts.

### Where does the SMS data go?

**Answer: local SQLite databases and the native pending queue.** Full SMS text
is retained, not just parsed fields. Deleting a transaction leaves its source
text in `sms_events`; uninstalling removes Finpal's local data. Finpal has no
server and no sync. Settings → "Backup & restore" can export the whole ledger,
including bank texts, into one `.finpal` file. By default the file is not
encrypted: anyone who gets it can read the ledger, while the user can turn on
"Encrypt with a passphrase" before exporting. The file is handed to the OS
share sheet and the user picks where it goes, and it is never sent to the
developer. The user's own OS backup
may copy the database, including bank texts, to their account and is not erased
by in-app transaction deletion or uninstalling.

---

## Form 3 — Foreground service permissions

Android 14+ Play Console has a separate **Foreground service permissions**
declaration. **Confirm in Console** whether it is required for this release's
`shortService`-only use; do not substitute a different service type.

- **Service type — Answer: `shortService` only.** The native manifest declares
  this for `FinpalNotifyService`; its Kotlin implementation uses
  `FOREGROUND_SERVICE_TYPE_SHORT_SERVICE` on Android 14+. It briefly runs local
  processing of queued texts and notification summaries, not data upload/sync.
- **Permission — Answer: `FOREGROUND_SERVICE`.** `shortService` needs only this
  foreground-service permission, not a type-specific one.
- **Manifest issue / open question:**
  `mobile/modules/finpal-sms/android/src/main/AndroidManifest.xml` also declares
  `FOREGROUND_SERVICE_SHORT_SERVICE`. This is **not a real Android permission**
  and can be removed. Will the maintainer remove it and verify the merged
  release manifest? No code is changed here.

### Other Android permissions (not part of the SMS declaration)

| Permission | Use / console answer |
| --- | --- |
| `POST_NOTIFICATIONS` | Local transaction alerts and summaries; runtime notification consent, not the SMS declaration. |
| `SCHEDULE_EXACT_ALARM` | Local scheduled summaries. No Play exact-alarm declaration is needed for this permission; only `USE_EXACT_ALARM` needs that declaration. Check the shipped manifest does not add the latter. |
| `RECEIVE_BOOT_COMPLETED` | Restores local notification scheduling after restart. |
| `WAKE_LOCK` | Keeps the device awake briefly for local background work. |

---

## Open questions for the maintainer

1. **`INTERNET` permission in the shipped manifest.** No user-data upload was
   found, but Expo's default prebuild template may still add
   `android.permission.INTERNET` to the merged manifest. Check
   `mobile/android/**/AndroidManifest.xml` after a release prebuild; consider
   removing it (`tools:node="remove"`) if compatible with the release build.
   Do not claim the installed app lacks network access without checking.
2. **Demo video for the SMS declaration.** Record and attach a video showing
   the **Privacy switch**, disclosure/accept flow and runtime prompt, capture of
   a new bank SMS, **Settings → Reload messages** reading existing inbox texts,
   and the resulting ledger. Use synthetic bank messages, not real finances.
3. **Backup decision.** Disable Android backup (`android.allowBackup: false` /
   data-extraction rules, including device-transfer behavior) or keep it and
   disclose it? Also confirm iOS/iCloud backup handling. Check the merged release
   configuration; under the current defaults, the user's Google/Apple account
   may hold a copy of the database and bank texts. Update policy and disclosure
   to match the decision before submitting.
4. **Disclosure and consent — release blocker.** How will the maintainer replace
   the false SMS-retention/new-texts-only copy and add a prominent disclosure
   plus an explicit accept tap before the runtime prompt? The Privacy switch
   currently calls it directly; check the Reload messages request path too.
5. **Foreground service.** Confirm the Console declaration for `shortService`
   and removal of the invalid `FOREGROUND_SERVICE_SHORT_SERVICE` manifest entry.
6. **Future changes.** Reassess both forms if a sync, crash-reporting, or other
   network feature is added, or if the backup export or restore flow changes;
   do not reuse these answers without reviewing what the release actually
   transmits.
