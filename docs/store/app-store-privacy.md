# App Store Connect — App Privacy ("nutrition labels") answers

- [ ] **BLOCKING:** https://finpal.site/privacy must be **deployed and live before submitting**, with accurate SMS retention, deletion, backup-location, Google Drive, and debug log disclosures (policy effective 21 October 2026). If the store build sets `EXPO_PUBLIC_SENTRY_DSN`, the policy's Sentry paragraph has to match that build.
- [ ] Re-verify against current Apple definitions before submitting. Do **not** paste "Data Not Collected" until the collection decision below is made.
- [ ] Decide whether a user-initiated upload of the `.finpal` file to the user's own Google Drive app-data folder is **"collected"** under Apple's definition (Key definition). Record the decision and which draft below you will paste. This draft does not make that decision.
- [ ] Re-confirm that decision now that scheduled backups (**Backup frequency**) can upload in the background: after the user turns them on, uploads happen on a frequency (plus at app open when overdue), not with a fresh tap each time — and a scheduled backup may be unencrypted if the user leaves **Encrypt backups** off. Optional-disclosure "each time" reasoning has to be revisited with this in mind.
- [ ] If that upload is collected, confirm which types to declare — Financial Info, Emails or Text Messages, and Contact Info (name/email from Google Sign-In) are the ones in doubt — and whether each is linked to the user's identity. Do not guess these from this file.
- [ ] Check the Google Sign-In SDK's own data collection against Google's published disclosures (Google Play services / Google Sign-In for iOS privacy manifest & Play SDK Index) before submitting. The label has to include what that SDK collects, not only what Finpal's own code sends.
- [ ] Confirm the merged Android manifest's INTERNET permission is expected now. This is an Android release check, not an App Store question; do not ship a build that strips INTERNET while Drive backup is in the app.
- [ ] OAuth brand verification / Testing-mode limits before public release. See `apps/mobile/GOOGLE_DRIVE.md`.

Draft answers for App Store Connect **App Privacy**. The maintainer pastes these
by hand into the console; nothing here is generated or fetched.

**Privacy policy URL (required field in App Store Connect regardless of the
label):** https://finpal.site/privacy

Checked against `apps/mobile/` on 2026-10-20. Ledger, SMS storage, and the Sign-In
dependency below were read in this tree. Drive backup behavior is the feature
the disclosures have to match; re-read `apps/mobile/src/backup/googleAuth.ts` before
pasting, in case the request list changed.

- `@react-native-google-signin/google-signin` is a dependency
  (`apps/mobile/package.json`). `apps/mobile/app.json` registers its config plugin with
  `iosUrlScheme`. Client IDs: `apps/mobile/GOOGLE_DRIVE.md`, in code at
  `apps/mobile/src/backup/googleAuth.ts`.
- `@sentry/react-native` is a dependency. It does not initialize, and it
  sends nothing, unless the user turns Customize → Privacy on and the
  build was bundled with `EXPO_PUBLIC_SENTRY_DSN`. There is no DSN in the
  repo. The Android release workflow sets it from the `release` environment,
  so GitHub Release APKs and AABs do send when the debug log is on. Do not
  declare Diagnostics for a build without that variable. For those release
  binaries, declare Diagnostics, off by default, purpose
  App Functionality, and disclose Sentry. The report is the error text and
  stack plus phone details: OS and version, model, locale, timezone, screen,
  memory, storage, battery, foreground state, the React Native runtime, and
  similar technical details.
  Sentry's servers can store the connection IP, which can place the phone
  near a city, unless the project is set not to. Confirm whether that stored
  IP is also Coarse Location. The phone's name is not sent. Finpal tries to
  remove bank-message text, amounts, account numbers, and payment addresses
  before sending, but it can miss some, and a system crash can include more
  than the scrubbed text, such as recent taps. Screenshots are not attached.
  This is not a claim
  about what the Sign-In SDK collects; use the checklist above.
- Ledger is on-device SQLite (`finpal.db`); settings are in AsyncStorage.
  Sign-in tokens are held by the Google Sign-In SDK, not stored by Finpal.
- Full SMS text is stored in `sms_events.body`, `sms_messages.body`, and
  `transactions.sms_body` (`apps/mobile/src/db/schema.ts`), not just parsed fields.
  Deleting a transaction does not delete its `sms_events` text. There is no Trash
  feature.
- On iOS the app never touches the Messages inbox: bank texts arrive through an
  Apple **Shortcuts** App Intent in a user-configured automation
  (`apps/mobile/modules/finpal-sms/ios-app/LogBankMessageIntent.swift`) or through
  manual paste. The native pending queue also stores message text locally
  (`apps/mobile/modules/finpal-sms/ios/ShortcutSmsQueue.swift`).
- Settings → "Backup & restore" can back up the whole ledger (transactions,
  accounts, categories, labels, budgets, retained bank-message text, SMS rules)
  plus app preferences into one `.finpal` file, in the location the user picks
  on that screen. **Backup location** is the user's own Google Drive app-data
  folder or, on Android only, a "This phone" folder picked once with the
  system folder picker (Finpal keeps the newest 5 Finpal backups in that
  folder and never touches other files; on iPhone only Google Drive is
  offered). By default the file is not encrypted (SHA-256 checksum only):
  anyone who gets the file can read the ledger and saved bank texts (on
  Drive, Google can read that copy). "Encrypt backups" is one switch for
  every backup — manual and scheduled, in either location — and encrypts
  files on the device (scrypt, AES-256-GCM); when it is on, the user sets one
  passphrase, stored only in the device's secure storage, never uploaded, and
  never put in a backup or in app settings. The developer cannot read it, and
  a lost passphrase means the backup cannot be opened. Finpal has no server.
- **Backup location → Google Drive** needs "Connect Google Drive" first. It
  is off until the user taps that and signs in; choosing Google Drive as the
  location, tapping "Back up now" with Drive selected, or turning on a
  schedule for Drive starts the sign-in. Scope is
  only `https://www.googleapis.com/auth/drive.appdata`, plus the basic profile
  and email Google Sign-In always returns (shown as the connected account, kept
  on device by the SDK). Finpal cannot see other Drive files. After connect,
  requests go only to Google (SDK sign-in, and `www.googleapis.com`): upload on
  "Back up now", upload on a schedule once **Backup frequency** is on
  (scheduled Drive uploads never show sign-in UI), list/download for restore,
  delete older Finpal backups (newest 5 kept), and revoke on "Disconnect".
  Manual uploads are user-initiated. The default file is unencrypted (SHA-256
  checksum only); "Encrypt backups" is optional and off by default, and its
  passphrase is never uploaded or put in a backup. The file sits in the
  user's hidden Drive app-data folder. The developer cannot access it. Google
  stores it under the user's Google account.
- After connect, the same screen offers **"Backup frequency"**: Off (default),
  Daily, or Weekly, for whichever location is chosen. When the user turns it
  on, Finpal writes a `.finpal` backup in the background — Android via
  WorkManager, iOS via BGTaskScheduler (best-effort) — and also when the app
  is opened and a backup is overdue. Same scope and newest-5 retention as
  manual Drive backups; a "This phone" schedule writes into the picked
  folder.
- Scheduled backups are encrypted only when "Encrypt backups" is on — they
  may be unencrypted if the user leaves it off. When encryption is on, that
  one passphrase is stored only in the device's secure storage: iOS Keychain,
  this-device-only (not synced to iCloud Keychain), and Android
  Keystore-backed SecureStore, excluded from Android Auto Backup and device
  transfer. It is never uploaded and never put in a backup or in app
  settings, and it is deleted only when the user turns encryption off — not
  when scheduled backups are turned off, when Google Drive is disconnected,
  or after a restore. Finpal (the developer) still cannot access the files or
  the passphrase. Disconnecting Google Drive turns scheduled backups off and
  revokes access; encryption and its passphrase are kept. Restoring a backup
  also turns scheduled backups off; encryption and its passphrase are kept.
  Turning frequency off stops future uploads; files already in Drive remain
  until the user deletes them (same as manual backups). Disconnect does not
  delete files already there.
- Opening `finpal.site` in the browser attaches no ledger or SMS data;
  merchant-source URLs are static reference metadata, not uploads.
- **OS backup caveat:** the user's own OS backup may copy the database and bank
  texts to their Apple or Google account. iCloud backup may include them.
  Android Auto Backup now ships with explicit rules
  (`apps/mobile/app.json` via `apps/mobile/plugins/withSecureStoreBackupRules.js`) that
  keep the default "back up everything" and exclude only SecureStore, so the
  database and bank texts are still in scope. Finpal has no access to those OS
  backups. This is separate from the Drive backup feature. Confirm the release
  backup configuration below. The system picker can also offer folders that another app syncs (for example a cloud-storage app); if the user picks one, that app may upload the file under its own terms — Finpal itself sends nothing.

## Key definition

Apple's rule ([App privacy details](https://developer.apple.com/app-store/app-privacy-details/)):
data is **"collected"** when it is **transmitted off the device** in a way that
allows you and/or your **third-party partners** to access it for longer than
needed to service the request in real time. "Third-party partners" means
analytics tools, advertising networks, third-party SDKs, or other external
vendors whose code you added. Processing on the device is not collection.
Optional disclosure (you may omit the type) applies only when **all** of
Apple's criteria are met: not used for tracking; not used for third-party
advertising, your advertising or marketing, or "other purposes"; collection is
infrequent, not part of primary functionality, and optional; and the user
provides the data in the UI with their name or account name prominently
displayed beside the data elements and affirmatively chooses **each time**.
Data collected on an ongoing basis after an initial permission must be
disclosed. Read the current page before deciding — do not treat the summary
above as a substitute.

How that lands on Finpal, as reasoning rather than a console answer:

- On-device ledger, SMS parsing, and Shortcuts stay on the device. That part
  is not collection.
- A "This phone" backup (Android only) is written into the folder the user
  picked once with the system folder picker, on the device. Finpal does not
  transmit it to the developer.
- OS backup: the user's own Apple/Google backup, not access by Finpal.
- Google Drive backup: Finpal's code sends the `.finpal` file to Google —
  manually after an explicit tap ("Back up now"), or on a schedule under
  "Backup frequency" that the user turns on (plus at app open when overdue).
  Google keeps it (newest 5). The developer cannot read the file or the
  passphrase. A file is not end-to-end encrypted unless the user turns
  "Encrypt backups" on, so Google can read an unencrypted copy — and a
  scheduled backup may be unencrypted if the user leaves encryption off.
  Whether Google, reached through the Sign-In SDK and the Drive API, is a
  "third-party partner" who can access the data — and whether the in-app
  screen meets every optional-disclosure criterion now that uploads also
  happen in the background — is the open decision. Do not answer the form
  from this paragraph.

Not tracking either way: no linking with third-party data for advertising, no
data broker, no ATT prompt, no IDFA use found in app code.

---

## Expected label

**Not settled.** Pick Draft A or Draft B after the checklist. Do not paste
either until then.

### Draft A — "Data Not Collected"

Use only if you confirm the Drive upload is **not** collected (developer has no
access, and Google does not count as a third-party partner with access), and
the Sign-In SDK's privacy manifest declares nothing you must add.

**"Is data collected from this app?" — No.** The console then shows "Data Not
Collected". Do not select types merely because SMS and transactions are stored
locally, or because a "This phone" backup (Android) is written into a folder
on the device.

Follow-ups if Draft A holds:

- **"Is this data linked to the user's identity?" — Not applicable.** No type
  is declared. Finpal has no login and no server-side profile. A connected
  Google account is not a Finpal account.
- **"Is this data used for tracking?" — No.**
- **Purposes / "Used for tracking" — Not applicable.** Do not select analytics
  or advertising.
- **Privacy Policy URL:** https://finpal.site/privacy
- **Privacy Choices URL:** leave blank unless you supply a real page. Do not
  invent a deletion endpoint.

### Draft B — types are collected

Use if the Drive upload (or the Sign-In SDK) meets Apple's "collect"
definition. Then you cannot keep "Data Not Collected".

**"Is data collected from this app?" — Yes**, for the types you confirm.

For each confirmed type, draft purpose is **App Functionality** only. Draft
tracking answer is **No**. Linked-to-identity is **not** answered here: the
file is stored in the user's Google account, which may count as linked via
that account even though Finpal has no user profile. Confirm per type.

| Data type                                                | Why it is in doubt                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Do not paste until you confirm                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Financial Info → Other Financial Info                    | The `.finpal` file contains the ledger (transactions, accounts, budgets, and similar).                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Declare if the upload is collected. Confirm whether Purchase History or Payment Info also applies; bank texts can mention accounts and payments, and there is no separate card-number field.                                                                                                          |
| User Content → Emails or Text Messages                   | The file includes stored bank SMS text (sender and body), not only parsed fields.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Declare if the upload is collected.                                                                                                                                                                                                                                                                   |
| Contact Info → Name, Email Address                       | Google Sign-In returns basic profile and email so the app can show which account is connected. The SDK keeps them on the device. Finpal does not upload them to a Finpal server. The sign-in flow does contact Google.                                                                                                                                                                                                                                                                                                                                    | Declare only if that counts as collection by you or the SDK. Check the iOS privacy manifest.                                                                                                                                                                                                          |
| Usage Data / Diagnostics                                 | Optional debug log is off by default. A build without `EXPO_PUBLIC_SENTRY_DSN` does not upload it. A build with that variable sends the error text and stack plus phone details (OS and version, model, locale, timezone, screen, memory, storage, battery, foreground, React Native runtime, and similar technical details) to Sentry while the log is on. Sentry's servers can store the connection IP unless the project is set not to. `@sentry/react-native` does not start until the user opts in. The Sign-In SDK might still declare diagnostics. | Do not declare Diagnostics for a build with no DSN. If the store build sets the DSN, declare Diagnostics, confirm whether it is linked to identity, purpose App Functionality, and disclose Sentry. If the project stores IP, confirm Coarse Location. Follow the SDK disclosure for the Sign-In SDK. |
| Location, Identifiers, Contacts, Search History, Sensors | No location, contacts, or advertising-identifier use was found in Finpal's code.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Still re-check the SDK manifest.                                                                                                                                                                                                                                                                      |

Optional-disclosure is a poor fit to assume: backup is optional and not the
primary expense-tracking feature, but the user enables scheduled backups once
and the background uploads after that are not an affirmatively
chosen "each time" action. The "account name prominently displayed beside the
data elements, every time" criterion has not been checked against the shipping
backup screen either. If any criterion fails, a collected type must be
disclosed.

### Deletion / account questions

- **Does the app allow account creation? — Draft: No.** There is no Finpal
  login or server account. Google Sign-In authorizes Drive access for an
  existing Google account. Confirm Apple does not treat that as account
  creation before pasting "No".
- **How can users delete their data?** Deleting a transaction permanently
  removes that row, not its retained `sms_events` text. There is no Trash
  feature. Uninstalling removes Finpal's local data. It does not delete
  Messages, OS backups, or Drive app-data files. Disconnect revokes access and
  leaves Drive files in place. The user deletes those in Google Drive on the
  web (Settings → Manage apps → Finpal → Delete hidden app data) or via their
  Google account, and manages iCloud backups in Apple settings.

### Cross-checks before submitting

- **Third-party SDKs:** `@sentry/react-native` is listed in
  `apps/mobile/package.json`. It sends error reports only after the user turns
  the debug log on, and only in a build bundled with
  `EXPO_PUBLIC_SENTRY_DSN`. There is no DSN in the repo. No advertising SDK
  is listed. Google Sign-In **is** listed. Read its privacy manifest and
  Google's disclosures before submitting. "Data Not Collected" does not
  waive that, and it is the wrong label if the SDK, Sentry (when the DSN is
  set), or the Drive upload is collected.
- **ATT:** not used; no advertising identifier in app code.
- **Shortcuts/App Intents:** on-device; they pass bank text into the local queue.
- **Attribution/city data:** none found in app code.
- **Backups to the picked "This phone" folder (Android):** user-initiated the
  first time; Finpal writes the file on the device and does not transmit it
  to the developer.
- **Drive backup:** manual uploads are user-initiated; scheduled uploads run in
  the background on the frequency the user turns on. Either way Finpal's code
  transmits the file to Google. That is the collection question above.

If analytics or another network feature is added later, or the store build
starts setting `EXPO_PUBLIC_SENTRY_DSN`, reassess. This draft already covers
scheduled Drive backups and the optional debug log; re-read it against the
release. Do not reuse a pasted label without reading what the release sends.

## Open questions for the maintainer

1. **Collection decision (blocking).** Draft A or Draft B, after re-reading
   Apple's collect definition and optional-disclosure criteria. Includes
   whether Financial Info and Emails or Text Messages must be declared, and
   whether name/email from Google Sign-In must be declared.
2. **Sign-In SDK.** Privacy manifest and Play SDK Index, per the checklist at
   the top of this file.
3. **Backup decision.** Keep OS backup and disclose that the database,
   including full bank texts, may be copied to the user's Apple/Google account,
   or exclude it? Android now ships explicit backup rules
   (`apps/mobile/app.json` via `apps/mobile/plugins/withSecureStoreBackupRules.js`) that
   keep the default "back up everything" and exclude only SecureStore,
   including device transfer, so the caveat above still holds; confirm iCloud
   handling. These docs do not disable backup. Policy and in-app copy must
   match the shipped behavior. Drive backup is a separate feature; disabling
   OS backup would not turn it off.
4. **Keep the label current.** Reassess whenever backup, restore, or the
   Sign-In SDK changes, including changes to the backup location, scheduled
   backups' frequency, encryption, or where the passphrase is kept.
5. **Diagnostics nuance.** Users who opt into Apple's diagnostics sharing send
   system-level data directly to Apple. This does **not** by itself count as
   app-collected data, but it is separate from the label. SDK diagnostics are
   a different question.
6. **Privacy policy / copy.** Complete the blocking URL checklist above. The
   live policy must explain retained full SMS text, limits of transaction
   deletion, OS backups, backup locations (Google Drive, or the Android-only
   "This phone" folder), and Google Drive backup disclosure. It must
   not claim that messages are discarded or that the app never transmits a
   backup.
7. **Privacy manifest.** Verify the final app and bundled SDK
   `PrivacyInfo.xcprivacy` files, including Google Sign-In and required-reason
   APIs. Do not assume a source-code read covers the generated archive.
8. **OAuth and INTERNET.** Brand verification, Testing-mode limits, and the
   merged Android INTERNET permission — checklist items at the top. Details in
   `apps/mobile/GOOGLE_DRIVE.md`.
