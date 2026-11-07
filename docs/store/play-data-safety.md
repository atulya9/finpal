# Google Play — Data safety answers

- [ ] **BLOCKING:** https://finpal.site/privacy must be **deployed and live before submitting**, with accurate SMS retention, deletion, backup-location, Google Drive, and debug log disclosures (policy effective 21 October 2026). If the store build sets `EXPO_PUBLIC_SENTRY_DSN`, the policy's Sentry paragraph has to match that build.
- [ ] Re-verify against current Play definitions before submitting. Do **not** paste "No user data collected or shared" until the checklist below is done.
- [ ] Decide whether the `.finpal` upload to the user's own Google Drive app-data folder is **"collected"**, and separately whether it is **"shared"**, for both the manual upload and the scheduled background upload under "Backup frequency" (user-enabled; a scheduled backup may be unencrypted if the user leaves encryption off). Cite checked: [Data safety form help](https://support.google.com/googleplay/android-developer/answer/10787469). This draft's reading is not the console answer.
- [ ] If you declare any type collected or shared, decide **encryption in transit**. Traffic described for this feature is HTTPS to Google (Sign-In SDK / accounts sign-in, and `www.googleapis.com`). Play's question is whether data collected or shared is encrypted in transit, not whether the file is passphrase-encrypted at rest. Confirm the live form and that the SDK does not also send user data outside TLS before answering Yes. If you declare nothing collected or shared, the question should not appear — do not invent a Yes.
- [ ] If you declare collection, confirm which types Play requires. In doubt: Financial info (purchase history and/or other financial info, and whether user payment info is pulled in by bank SMS text), Messages → SMS or MMS, Personal info → name and email from Google Sign-In, and Files and docs for the `.finpal` file itself. Do not tick a type just to be safe, and do not omit one because this draft left it open.
- [ ] Check the Google Sign-In SDK's own data collection against Google's published disclosures (Google Play services / Google Sign-In for iOS privacy manifest & Play SDK Index) before submitting. SDK collection has to be included even when Finpal's server list is empty.
- [ ] Confirm the merged Android manifest's INTERNET permission is expected now.
- [ ] OAuth brand verification / Testing-mode limits before public release. See `apps/mobile/GOOGLE_DRIVE.md`.

Draft answers for the Play Console **Data safety** form and the separate
**SMS and Call Log permissions declaration**, plus foreground-service checks.
The maintainer pastes these by hand into the console.

**Privacy policy URL:** https://finpal.site/privacy

Checked against `apps/mobile/` on 2026-10-20. Ledger, SMS storage, permissions, and
the Sign-In dependency below were read in this tree. Drive backup behavior is
the feature the disclosures have to match; re-read
`apps/mobile/src/backup/googleAuth.ts` before pasting, in case the request list
changed.

- `@react-native-google-signin/google-signin` is a dependency
  (`apps/mobile/package.json`). `apps/mobile/app.json` registers its config plugin.
  Setup and client IDs: `apps/mobile/GOOGLE_DRIVE.md`. IDs in code:
  `apps/mobile/src/backup/googleAuth.ts`.
- `@sentry/react-native` is a dependency. It does not initialize, and it
  sends nothing, unless the user turns Customize → Privacy on and the
  build was bundled with `EXPO_PUBLIC_SENTRY_DSN`. There is no DSN in the
  repo. The Android release workflow sets it from the `release` environment,
  so GitHub Release APKs and AABs do send when the debug log is on. Do not
  declare crash logs as collected for a build without that variable. For
  those release binaries, declare App info and
  performance → crash logs as collected, optional, off by default, purpose
  App functionality, and name Sentry as the recipient. The report is the
  error text and stack plus phone details: OS and version, model, locale,
  timezone, screen, memory, storage, battery, foreground state, and the
  React Native runtime, and similar technical details. On Android it can include granted permissions and
  Wi-Fi or mobile data. Sentry's servers can store the connection IP, which
  can place the phone near a city, unless the project is set not to. That
  may also be a Device or other IDs question, and approximate location if
  Play treats the stored IP as location. The phone's name is not sent.
  Screenshots and view hierarchy are off. Finpal tries to remove
  bank-message text, amounts, account numbers, and payment addresses before
  sending, but it can miss some, and a system crash can include more than
  the scrubbed text, such as recent taps. No
  analytics or advertising SDK was found. The Sign-In SDK is separate. Use
  the checklist.
- Ledger is on-device SQLite (`finpal.db`); settings in AsyncStorage. Parsing
  runs on the device. Sign-in tokens are held by the SDK, not stored by Finpal.
- Full SMS text is stored in `sms_events.body`, `sms_messages.body`, and
  `transactions.sms_body` (`apps/mobile/src/db/schema.ts`), and in the native pending
  queue (`apps/mobile/modules/finpal-sms/android/src/main/java/site/finpal/sms/SmsQueue.kt`).
  Deleting a transaction does not delete its `sms_events` text. There is no Trash
  feature.
- Settings → "Backup & restore" can back up the whole ledger (transactions,
  accounts, categories, labels, budgets, retained bank-message text, SMS rules)
  plus app preferences into one `.finpal` file, in the location the user picks
  on that screen. **Backup location** is the user's own Google Drive app-data
  folder or, on Android only, a "This phone" folder the user picks once with
  the system folder picker (Finpal writes `.finpal` files there, keeps the
  newest 5 Finpal backups, and never touches other files in that folder). The system picker can also offer folders that another app syncs (for example a cloud-storage app); if the user picks one, that app may upload the file under its own terms — Finpal itself sends nothing.
  By default the file is not encrypted (SHA-256 checksum only): anyone who
  gets it can read the ledger and saved bank texts. "Encrypt backups" is one
  switch for every backup — manual and scheduled, in either location — and
  encrypts files on device (scrypt, AES-256-GCM); when it is on, the user
  sets one passphrase, stored only in the device's secure storage, never
  uploaded or sent, and never put in a backup or in app settings. The
  developer cannot read it. Finpal has no server. Pasting text and iOS
  Shortcuts are still local inputs.
- **Backup location → Google Drive** needs "Connect Google Drive" first. It
  is off until the user taps that and signs in; choosing Google Drive as the
  location, tapping "Back up now" with Drive selected, or turning on a
  schedule for Drive starts the sign-in. Scope only
  `https://www.googleapis.com/auth/drive.appdata`, plus basic profile/email
  kept on device by the SDK to show the connected account. Finpal cannot see
  other Drive files. After connect, requests go only to Google: upload on
  "Back up now", upload on a schedule once **Backup frequency** is on
  (scheduled Drive uploads never show sign-in UI), list/download for restore,
  delete older Finpal backups (newest 5 kept), revoke on "Disconnect". Manual
  uploads are user-initiated. The default file is unencrypted (SHA-256
  checksum only); "Encrypt backups" is optional and off by default. Storage
  is the user's hidden Drive app-data folder. The developer cannot access it.
  Disconnect does not delete existing files.
- After connect, the same screen offers **"Backup frequency"**: Off (default),
  Daily, or Weekly, for whichever location is chosen. When the user turns it
  on, Finpal writes a `.finpal` backup in the background — Android via
  WorkManager, iOS via BGTaskScheduler (best-effort) — and also when the app
  is opened and a backup is overdue. Same scope and newest-5 retention as
  manual Drive backups; a "This phone" schedule writes into the picked
  folder. Scheduled backups are encrypted only when "Encrypt backups" is on —
  they may be unencrypted if the user leaves it off. When encryption is on,
  that one passphrase is stored only in the device's secure storage (iOS
  Keychain, this-device-only; Android Keystore-backed SecureStore, excluded
  from Android Auto Backup and device transfer) — never uploaded, never put
  in a backup or in app settings, and deleted only when the user turns
  encryption off, not when scheduled backups are turned off, Google Drive is
  disconnected, or a restore replaces the ledger. Turning frequency off stops
  future uploads; existing files remain until the user deletes them. The
  developer cannot access the files or the passphrase.
- Opening `finpal.site` in the browser attaches no ledger or SMS data;
  merchant-source URLs are static reference metadata, not uploads.
- **OS backup caveat:** Android Auto Backup now ships with explicit rules
  (`apps/mobile/app.json` via `apps/mobile/plugins/withSecureStoreBackupRules.js`) that
  keep the default "back up everything" and exclude only SecureStore, so
  `android.allowBackup` stays effectively on, and the user's own Google/Apple
  backup may copy the database and bank texts. Finpal
  has no access to those OS backups. Separate from Drive backup.

## Key definition

Google's rule ([Provide information for Google Play's Data safety section](https://support.google.com/googleplay/android-developer/answer/10787469)):
a user data type is **"collected"** when it is **transmitted off the user's
device**, including by libraries or SDKs, whether it goes to you or to a third
party. On-device processing is not collection. End-to-end encryption is not
collection only when the data is unreadable by you **and** by any intermediary,
and only the sender and recipient have the keys. Ephemeral handling (memory
only, not kept after the request) is still reported in the form but is not
shown as collection on the store listing; keeping a file is not ephemeral.

**"Sharing"** is transferring collected data to a third party. Play lists
exceptions that are not sharing, including a **service provider** processing
data on the developer's instructions, and a **specific user-initiated action**
where the user reasonably expects the data to be shared (or a prominent
disclosure and consent under the User Data policy).

Draft reading — confirm on the live page before pasting:

- The Drive upload transmits the `.finpal` file off the device, and Google
  stores it (newest 5 kept). A file is not end-to-end encrypted unless the
  user turns "Encrypt backups" on, so the E2E exception does not cover the
  Drive paths — a scheduled backup may be unencrypted if the user leaves
  encryption off. Background scheduled uploads make
  transmission possible without a fresh user action, and scheduled uploads are
  more frequent than a one-off backup. Ephemeral processing does not
  apply. Under the written "transmit off device" test, this looks like
  **collection**. That is a reading, not a checked answer.
- Sharing: Google is not Finpal's service provider (Finpal cannot read the
  file and does not instruct Google to process it for Finpal). The manual
  upload is a specific tap, "Back up now", and the user can
  reasonably expect the file to go to their own Drive. Scheduled backups are
  enabled once by the user and then upload on a frequency, a weaker fit for the
  user-initiated exception. That **may** still fall under the exception, so
  sharing might be **No** even if collection is **Yes**. Confirm.
  Do not paste either combination from this paragraph alone.
- On-device SMS and the ledger, with no upload, are still not collection.
  A "This phone" backup (Android) is written into the folder the user picked
  once, on the device; Finpal does not transmit it to Google. OS backup is the
  user's account backup, not a Finpal transfer.

---

## Form 1 — Data safety

Path: Play Console → App content → Data safety.

### Does your app collect or share any of the required user data types?

**Not settled.** After the checklist, paste one of these:

- **Draft A — No**, only if you confirm the Drive upload is neither collected
  nor shared **and** the Sign-In SDK collects none of the required types. The
  console then shows "No user data collected or shared" and skips the per-type
  questions.
- **Draft B — Yes**, if the upload or the SDK meets Play's definition. You
  then answer encryption in transit, deletion, and each type.

Reviewer-facing text if the form offers a free box. Adjust the first sentence
so it matches the decision you actually paste; do not leave both claims in:

> Finpal stores the expense ledger, full SMS text, and settings on the device.
> Optional Google Drive backup, off until the user connects and taps
> "Back up now" or turns on a schedule, uploads a `.finpal` file to the user's
> own Drive app-data folder (Drive scope `drive.appdata` only). By default
> that file is not encrypted (SHA-256 checksum only); the user can turn on one
> "Encrypt backups" switch that encrypts every backup on device (scrypt,
> AES-256-GCM) with a passphrase Finpal never receives and that is kept only
> in the device's secure storage. "Backup frequency" — off by default — adds
> scheduled uploads of a `.finpal` backup to the chosen location (Drive, or on
> Android a "This phone" folder the user picks once) on a Daily or Weekly
> schedule in the background; a scheduled backup is encrypted only when
> "Encrypt backups" is on. On Android the user can instead pick a folder on
> the phone once and Finpal writes `.finpal` backups there, keeping the
> newest 5 and never touching other files. Finpal has no server, does not
> receive the file, and cannot read the user's Drive. The phone's own OS
> backup may copy data to the user's Google or Apple account; Finpal cannot
> access that. There is no analytics or advertising SDK in the app. The
> optional debug log can send an error report to Sentry (error text, stack,
> OS, locale, timezone, and other phone details; Sentry can store the
> connection IP), and only when the user turns it on in a build bundled with
> `EXPO_PUBLIC_SENTRY_DSN`. Declare
> collection, sharing, and SDK data per the Data safety definitions after
> checking the Sign-In SDK's disclosures and whether that variable is set.

### Data types, one by one

Fill this in only under Draft B (or if a reviewer opens the detailed flow).
"Collected?" is blank on purpose.

| Data type                                                                  | Collected?                  | Shared?         | Reasoning to confirm                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------- | --------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Financial info (user payment info, purchase history, other financial info) | Confirm                     | Confirm         | The file contains the ledger. "Other financial info" is the closest fit. Confirm purchase history, and whether SMS bodies force "user payment info". Not collected if you are on Draft A.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Messages — SMS or MMS                                                      | Confirm                     | Confirm         | Full bank SMS text is inside the backup and in local storage. Local storage alone is not collection. If the upload is collected, this type is the one to check first. Permissions are still Form 2.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Messages — email, other in-app messages                                    | Draft: No                   | Draft: No       | No email or chat product. Pasted text is local unless it is inside a backup you have already declared.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Personal info — name, email address                                        | Confirm                     | Confirm         | Sign-In returns them to show the connected account; the SDK keeps them on device. Finpal does not upload them to a Finpal server. Include them if the SDK or the sign-in flow counts as collection. Otherwise omit.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Files and docs                                                             | Confirm                     | Confirm         | The `.finpal` file is a document whose contents are the types above. Declare separately only if Play's definitions require it beyond those types.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| App activity, App info and performance, Device or other IDs                | Confirm via SDK             | Confirm via SDK | Crash logs plus phone details (OS and version, model, locale, timezone, screen, memory, storage, battery, foreground, React Native runtime, and similar technical details; on Android, granted permissions and Wi-Fi or mobile data) are sent only when the user turns the debug log on in a build bundled with `EXPO_PUBLIC_SENTRY_DSN` (`@sentry/react-native`). Sentry's servers can store the connection IP unless the project is set not to; confirm whether that is Device or other IDs or approximate location. A store build without that variable does not send them. The Sign-In SDK might send other app-activity data. Follow Google's disclosure for that SDK. |
| Location, Health, Photos/videos, Audio, Contacts, Web browsing             | Draft: No for Finpal's code | Draft: No       | No such feature in app code. Re-check the SDK. Calendar and contacts are not used.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

If a type is declared, draft handling (confirm each):

- **Optional, not required.** The app works without connecting Drive. Users
  choose whether this upload happens. Do not mark it required.
- **Purpose: App functionality** (backup and restore). Not analytics,
  advertising, or personalization. "Account management" is doubtful: there is
  no Finpal account. Confirm you do not need that purpose solely because
  Google Sign-In is on the screen.
- **Ephemeral: No** for the backup file (Google keeps it).

Backups written to the picked "This phone" folder (Android) do not, by
themselves, flip these to Yes.

### Security / deletion questions

Shown when a type is collected or shared. Hidden on a confirmed Draft A.

- **"Is all of the user data collected by your app encrypted in transit?"**
  Rule to check: the Data safety help section on encryption in transit (device
  to server, industry-standard protection of data in transit). Draft leaning
  **if the question is shown:** Yes, because the requests this feature makes
  are HTTPS to Google, including scheduled uploads. Confirm the
  Sign-In SDK and Drive client add no cleartext user-data call. "Encrypt
  backups" is at rest and is not this question; when it is on, every backup is
  encrypted at rest and the passphrase is kept only in device secure storage;
  when it is off, backups are unencrypted at rest (SHA-256 checksum only).
  OS-backup transport is not Finpal's answer to give. If Draft A
  stands, do not answer the question.
- **"Do you provide a way for users to request that their data is deleted?"**
  Finpal holds no server copy. Disconnect revokes Drive access and does not
  delete files. The user deletes hidden app data themselves (Google Drive on
  the web → Settings → Manage apps → Finpal → Delete hidden app data), the
  backup files in their picked "This phone" folder, or via their Google
  account. In-app deletion removes a transaction row, not retained
  `sms_events` text. There is no Trash. Uninstall removes local Finpal data,
  not Messages, OS backups, or Drive files. Whether that user-managed Google
  deletion counts as a "way to request deletion" for this form is **not**
  decided here. Confirm the live choices (including the 90-day automatic
  deletion option, which does **not** match this feature). Do not invent a
  deletion URL.
- **Account creation.** Draft: the app does not allow Finpal account creation,
  so the account-deletion URL should not apply. Google Sign-In does not create
  a Finpal account. Confirm Play's account-deletion policy is not triggered by
  this Sign-In before pasting that.

Finpal does not sell user data or share it for advertising. That sentence is
not a Data safety "shared = No" answer.

---

## Form 2 — SMS and Call Log permissions declaration

Required because the app declares `READ_SMS` and `RECEIVE_SMS`
(`apps/mobile/app.json` and `apps/mobile/modules/finpal-sms/android/src/main/AndroidManifest.xml`).
Path: Play Console → App content → "SMS and Call Log permissions".

### Which permissions does your app request?

**Answer:** `READ_SMS` and `RECEIVE_SMS`.

- `RECEIVE_SMS` — receives **new incoming texts** to identify bank transactions
  locally (`apps/mobile/modules/finpal-sms/android/src/main/java/site/finpal/sms/SmsReceiveReceiver.kt`).
- `READ_SMS` — reads **existing inbox texts** when the user uses
  **Settings → Reload messages** (`apps/mobile/src/sms/reloadInbox.ts`), not merely
  by turning capture on. The permission is **not scoped to bank SMS**: the
  native inbox reader reads existing inbox texts, then the local parser
  identifies transactions (`FinpalSmsModule.kt`). New incoming texts also enter
  the native queue before local parsing; do not claim bank-only permission
  access.

No Call Log permission is requested. Other Android permissions are covered below.

### What is the core functionality that uses these permissions?

**Answer:**

> Finpal is a private, on-device expense tracker. Its core feature is automatic
> expense tracking from bank SMS: when a bank sends a debit/credit text, Finpal
> parses it locally into a candidate transaction (amount, date, merchant, and
> account) in the user's ledger. That needs RECEIVE_SMS for new texts and
> READ_SMS when the user taps Settings → Reload messages. Message text is stored
> on the phone. It leaves the phone only if the user connects Google Drive and
> backs up there, turns on scheduled Drive backups (optional, off by default;
> a scheduled backup is encrypted only when the user turns on "Encrypt
> backups"), or their own OS backup copies it to their account.
> Finpal has no server that receives the texts.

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
(`apps/mobile/src/screens/PrivacyScreen.tsx`, around lines 66–68). **Settings → Reload
messages** can also request access if it is missing (`reloadInbox.ts`). As of
2026-10-20 the Privacy screen says the original text is saved on the device, and
that data leaves the phone in a Google Drive backup the user makes or
schedules, or the phone's own backup. It
does **not** yet show a separate
prominent disclosure with an explicit accept tap **before** the runtime prompt.
Play expects that disclosure and tap. Fix the consent flow; these docs do not
implement it. Suggested disclosure for maintainer review:

> With your permission, Finpal reads new SMS texts, including in the background,
> to find bank transactions for your expense ledger. When you tap Settings →
> Reload messages, it also reads existing inbox texts. Message text and parsed
> transactions are stored on your phone. Finpal sends that data off the phone
> only if you connect Google Drive backup and back up to your own Google Drive,
> or if you turn on scheduled Drive backups that upload to that Drive on the
> frequency you choose (a scheduled backup is encrypted only when you turn on
> "Encrypt backups"). On Android you can also pick a folder on the phone once
> and Finpal writes backups there, keeping the newest 5; that stays on the
> phone. Your own OS backup may
> also copy it to your Google account. You can revoke SMS access in Android
> settings through Privacy. Revoking access or deleting a transaction does not
> delete the saved source texts. Disconnecting Google Drive does not delete
> backups already stored there.

### Where does the SMS data go?

**Answer: local SQLite databases and the native pending queue, unless the user
backs up to their own Google Drive.** Full SMS text is retained, not just parsed
fields. Deleting a transaction leaves its source text in `sms_events`.
Uninstalling removes Finpal's local data, not Drive copies and not OS backups.
Finpal has no server. Settings → "Backup & restore" writes the ledger,
including bank texts, to a `.finpal` backup in the chosen location — the
user's own Drive app-data folder, or on Android a "This phone" folder the user
picked once (it stays on the phone; Finpal keeps the newest 5). A backup is
unencrypted (SHA-256 checksum only) unless the user turns on "Encrypt
backups", which encrypts every backup on device. Optional Google Drive backup
uploads the same file to the user's own Drive app-data folder when they tap
"Back up now", and scheduled backups write one there on the frequency the
user turns on. It is not sent to the developer.

---

## Form 3 — Foreground service permissions

Android 14+ Play Console has a separate **Foreground service permissions**
declaration. **Confirm in Console** whether it is required for this release's
`shortService`-only use; do not substitute a different service type.

- **Service type — Answer: `shortService` only.** The native manifest declares
  this for `FinpalNotifyService`; its Kotlin implementation uses
  `FOREGROUND_SERVICE_TYPE_SHORT_SERVICE` on Android 14+. It briefly runs local
  processing of queued texts and notification summaries. It is not the Google
  Drive backup and it does not upload.
- **Permission — Answer: `FOREGROUND_SERVICE`.** `shortService` needs only this
  foreground-service permission, not a type-specific one.
- **Manifest issue / open question:**
  `apps/mobile/modules/finpal-sms/android/src/main/AndroidManifest.xml` also declares
  `FOREGROUND_SERVICE_SHORT_SERVICE`. This is **not a real Android permission**
  and can be removed. Will the maintainer remove it and verify the merged
  release manifest? No code is changed here.

### Other Android permissions (not part of the SMS declaration)

| Permission               | Use / console answer                                                                                                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INTERNET`               | Expected for optional Google Drive backup (Google Sign-In and Drive API). Confirm the merged manifest. Do not remove it. Not an SMS-declaration permission.                                  |
| `POST_NOTIFICATIONS`     | Local transaction alerts and summaries; runtime notification consent, not the SMS declaration.                                                                                               |
| `SCHEDULE_EXACT_ALARM`   | Local scheduled summaries. No Play exact-alarm declaration is needed for this permission; only `USE_EXACT_ALARM` needs that declaration. Check the shipped manifest does not add the latter. |
| `RECEIVE_BOOT_COMPLETED` | Restores local notification scheduling after restart.                                                                                                                                        |
| `WAKE_LOCK`              | Keeps the device awake briefly for local background work.                                                                                                                                    |

---

## Open questions for the maintainer

1. **Collection and sharing (blocking).** Paste Draft A or Draft B only after
   re-reading Play's collect and sharing definitions, including the
   user-initiated sharing exception and the end-to-end encryption exception.
   Then lock encryption-in-transit, deletion, and the data-type rows.
2. **`INTERNET` in the shipped manifest.** It is expected now. After a release
   prebuild, confirm `android.permission.INTERNET` is in the merged
   `apps/mobile/android/**/AndroidManifest.xml` and that nothing strips it with
   `tools:node="remove"`. Do not claim the installed app has no network access.
3. **Sign-In SDK disclosures.** Play SDK Index and the iOS privacy manifest,
   per the checklist at the top. Include whatever Google says the SDK collects.
4. **OAuth brand verification / Testing mode.** Test users only, and 7-day
   token expiry, until the Google Auth Platform app is in production. Brand
   verification (name, logo, https://finpal.site, https://finpal.site/privacy,
   domain `finpal.site`) before public release. `drive.appdata` is a
   non-sensitive scope; confirm in the console that no restricted-scope
   assessment is required. See `apps/mobile/GOOGLE_DRIVE.md`.
5. **Demo video for the SMS declaration.** Record the **Privacy switch**,
   disclosure/accept flow and runtime prompt, capture of a new bank SMS,
   **Settings → Reload messages**, and the resulting ledger. Use synthetic bank
   messages, not real finances. Drive backup is not part of this video unless
   you want it as extra context; do not show a real ledger.
6. **OS backup decision.** Disable Android backup (`android.allowBackup: false`
   / data-extraction rules, including device transfer) or keep it and disclose
   it? Also confirm iOS/iCloud. Under current defaults the user's Google/Apple
   account may hold a copy. Drive backup stays available either way. Match
   policy and disclosure to the decision.
7. **Disclosure and consent — release blocker.** Add a prominent SMS disclosure
   and an explicit accept tap before the runtime prompt. The Privacy switch
   calls the prompt directly; check the Reload messages path too.
8. **Foreground service.** Confirm the Console declaration for `shortService`
   and removal of the invalid `FOREGROUND_SERVICE_SHORT_SERVICE` manifest entry.
9. **Account deletion policy.** Confirm Google Sign-In for Drive does not count
   as in-app account creation. There is no Finpal account to delete.
10. **Later changes.** This draft already covers scheduled uploads and the
    optional Sentry debug log. Reassess when scheduled backups or the backup
    location change (frequency, encryption, passphrase storage, or folder),
    or if the store build starts setting `EXPO_PUBLIC_SENTRY_DSN`.
