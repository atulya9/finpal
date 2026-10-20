# App Store Connect — App Privacy ("nutrition labels") answers

- [ ] **BLOCKING:** https://finpal.site/privacy must be **deployed and live before submitting**, with accurate SMS retention, deletion, share-sheet backup, and Google Drive disclosures (policy effective 20 October 2026).
- [ ] Re-verify against current Apple definitions before submitting. Do **not** paste "Data Not Collected" until the collection decision below is made.
- [ ] Decide whether a user-initiated upload of the `.finpal` file to the user's own Google Drive app-data folder is **"collected"** under Apple's definition (Key definition). Record the decision and which draft below you will paste. This draft does not make that decision.
- [ ] If that upload is collected, confirm which types to declare — Financial Info, Emails or Text Messages, and Contact Info (name/email from Google Sign-In) are the ones in doubt — and whether each is linked to the user's identity. Do not guess these from this file.
- [ ] Check the Google Sign-In SDK's own data collection against Google's published disclosures (Google Play services / Google Sign-In for iOS privacy manifest & Play SDK Index) before submitting. The label has to include what that SDK collects, not only what Finpal's own code sends.
- [ ] Confirm the merged Android manifest's INTERNET permission is expected now. This is an Android release check, not an App Store question; do not ship a build that strips INTERNET while Drive backup is in the app.
- [ ] OAuth brand verification / Testing-mode limits before public release. See `mobile/GOOGLE_DRIVE.md`.

Draft answers for App Store Connect **App Privacy**. The maintainer pastes these
by hand into the console; nothing here is generated or fetched.

**Privacy policy URL (required field in App Store Connect regardless of the
label):** https://finpal.site/privacy

Checked against `mobile/` on 2026-10-20. Ledger, SMS storage, and the Sign-In
dependency below were read in this tree. Drive backup behavior is the feature
the disclosures have to match; re-read `mobile/src/backup/googleAuth.ts` before
pasting, in case the request list changed.

- `@react-native-google-signin/google-signin` is a dependency
  (`mobile/package.json`). `mobile/app.json` registers its config plugin with
  `iosUrlScheme`. Client IDs: `mobile/GOOGLE_DRIVE.md`, in code at
  `mobile/src/backup/googleAuth.ts`.
- No analytics, crash-reporting, advertising, or telemetry SDK was found in
  `mobile/package.json`. That is not a claim about what the Sign-In SDK
  collects; use the checklist above.
- Ledger is on-device SQLite (`finpal.db`); settings are in AsyncStorage.
  Sign-in tokens are held by the Google Sign-In SDK, not stored by Finpal.
- Full SMS text is stored in `sms_events.body`, `sms_messages.body`, and
  `transactions.sms_body` (`mobile/src/db/schema.ts`), not just parsed fields.
  Deleting a transaction does not delete its `sms_events` text. There is no Trash
  feature.
- On iOS the app never touches the Messages inbox: bank texts arrive through an
  Apple **Shortcuts** App Intent in a user-configured automation
  (`mobile/modules/finpal-sms/ios-app/LogBankMessageIntent.swift`) or through
  manual paste. The native pending queue also stores message text locally
  (`mobile/modules/finpal-sms/ios/ShortcutSmsQueue.swift`).
- Settings → "Backup & restore" can export the whole ledger (transactions,
  accounts, categories, labels, budgets, retained bank-message text, SMS rules)
  plus app preferences into one `.finpal` file. By default the file is not
  encrypted: anyone who gets the file can read the ledger and saved bank texts.
  The user can turn on "Encrypt with a passphrase"; then the file is encrypted
  on the device (scrypt, AES-256-GCM). Finpal never stores the passphrase, and
  a lost passphrase means the backup cannot be opened. Share-sheet export hands
  the file to the OS; the user picks the destination (Files, iCloud Drive,
  email, and so on). That path is not sent to the developer. Finpal has no
  server.
- The same screen can upload that same `.finpal` file to the user's own Google
  Drive. It is off until they tap "Connect Google Drive" and sign in. Scope is
  only `https://www.googleapis.com/auth/drive.appdata`, plus the basic profile
  and email Google Sign-In always returns (shown as the connected account, kept
  on device by the SDK). Finpal cannot see other Drive files. After connect,
  requests go only to Google (SDK sign-in, and `www.googleapis.com`): upload on
  "Back up to Google Drive", list/download for restore, delete older Finpal
  backups (newest 5 kept), and revoke on "Disconnect". No scheduled uploads.
  The default file is unencrypted (SHA-256 checksum only). Passphrase
  encryption is optional and the passphrase is never sent. The file sits in the
  user's hidden Drive app-data folder. The developer cannot access it. Google
  stores it under the user's Google account. Disconnect does not delete files
  already there.
- Opening `finpal.site` in the browser attaches no ledger or SMS data;
  merchant-source URLs are static reference metadata, not uploads.
- **OS backup caveat:** the user's own OS backup may copy the database and bank
  texts to their Apple or Google account. iCloud backup may include them.
  Android Auto Backup is not disabled in `mobile/app.json`. Finpal has no
  access to those OS backups. This is separate from the Drive backup feature.
  Confirm the release backup configuration below.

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
- Share-sheet export: Finpal does not transmit the file. The user picks the
  destination. That path is not a Finpal upload to the developer.
- OS backup: the user's own Apple/Google backup, not access by Finpal.
- Google Drive backup: Finpal's code sends the `.finpal` file to Google after
  an explicit tap, and Google keeps it. The developer cannot read it. The
  default file is not end-to-end encrypted, so Google can read that copy.
  Passphrase encryption is optional. Whether Google, reached through the
  Sign-In SDK and the Drive API, is a "third-party partner" who can access the
  data — and whether the in-app screen meets every optional-disclosure
  criterion — is the open decision. Do not answer the form from this paragraph.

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
locally, or because the user can export through the share sheet.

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

| Data type | Why it is in doubt | Do not paste until you confirm |
| --- | --- | --- |
| Financial Info → Other Financial Info | The `.finpal` file contains the ledger (transactions, accounts, budgets, and similar). | Declare if the upload is collected. Confirm whether Purchase History or Payment Info also applies; bank texts can mention accounts and payments, and there is no separate card-number field. |
| User Content → Emails or Text Messages | The file includes stored bank SMS text (sender and body), not only parsed fields. | Declare if the upload is collected. |
| Contact Info → Name, Email Address | Google Sign-In returns basic profile and email so the app can show which account is connected. The SDK keeps them on the device. Finpal does not upload them to a Finpal server. The sign-in flow does contact Google. | Declare only if that counts as collection by you or the SDK. Check the iOS privacy manifest. |
| Usage Data / Diagnostics | No crash or analytics SDK in Finpal's own dependencies. The Sign-In SDK might still declare diagnostics. | Follow the SDK disclosure, not this row. |
| Location, Identifiers, Contacts, Search History, Sensors | No location, contacts, or advertising-identifier use was found in Finpal's code. | Still re-check the SDK manifest. |

Optional-disclosure is a poor fit to assume: backup is optional and manual, and
it is not the primary expense-tracking feature, but the "account name
prominently displayed beside the data elements, every time" criterion has not
been checked against the shipping backup screen. If any criterion fails, a
collected type must be disclosed.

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

- **Third-party SDKs:** no analytics, crash-reporting, or advertising SDK is
  listed in `mobile/package.json`. Google Sign-In **is** listed. Read its
  privacy manifest and Google's disclosures before submitting. "Data Not
  Collected" does not waive that, and it is the wrong label if the SDK or the
  Drive upload is collected.
- **ATT:** not used; no advertising identifier in app code.
- **Shortcuts/App Intents:** on-device; they pass bank text into the local queue.
- **Attribution/city data:** none found in app code.
- **Share-sheet export:** user-initiated; Finpal does not transmit that file.
- **Drive backup:** user-initiated and manual, but Finpal's code does transmit
  the file to Google. That is the collection question above.

If automatic sync, analytics, or another network feature is added later,
reassess. Do not reuse a pasted label without reading what the release sends.

## Open questions for the maintainer

1. **Collection decision (blocking).** Draft A or Draft B, after re-reading
   Apple's collect definition and optional-disclosure criteria. Includes
   whether Financial Info and Emails or Text Messages must be declared, and
   whether name/email from Google Sign-In must be declared.
2. **Sign-In SDK.** Privacy manifest and Play SDK Index, per the checklist at
   the top of this file.
3. **Backup decision.** Keep OS backup and disclose that the database,
   including full bank texts, may be copied to the user's Apple/Google account,
   or exclude it? Confirm iCloud handling and the Android decision
   (`android.allowBackup: false` / data-extraction rules, including device
   transfer). These docs do not disable backup. Policy and in-app copy must
   match the shipped behavior. Drive backup is a separate feature; disabling
   OS backup would not turn it off.
4. **Keep the label current.** Reassess whenever backup, restore, or the
   Sign-In SDK changes, including if uploads stop being manual.
5. **Diagnostics nuance.** Users who opt into Apple's diagnostics sharing send
   system-level data directly to Apple. This does **not** by itself count as
   app-collected data, but it is separate from the label. SDK diagnostics are
   a different question.
6. **Privacy policy / copy.** Complete the blocking URL checklist above. The
   live policy must explain retained full SMS text, limits of transaction
   deletion, OS backups, share-sheet export, and Google Drive backup. It must
   not claim that messages are discarded or that the app never transmits a
   backup.
7. **Privacy manifest.** Verify the final app and bundled SDK
   `PrivacyInfo.xcprivacy` files, including Google Sign-In and required-reason
   APIs. Do not assume a source-code read covers the generated archive.
8. **OAuth and INTERNET.** Brand verification, Testing-mode limits, and the
   merged Android INTERNET permission — checklist items at the top. Details in
   `mobile/GOOGLE_DRIVE.md`.
