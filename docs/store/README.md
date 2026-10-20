# Store console answers

Hand-copy these into the store consoles (store forms are manual; nothing is
generated from the codebase).

| File | For | Expected outcome |
| --- | --- | --- |
| [`play-data-safety.md`](./play-data-safety.md) | Google Play — **Data safety**, **SMS and Call Log permissions**, and **Foreground service permissions** | Do not paste "No user data collected or shared" until that file's Google Drive checklist is confirmed. Still request the "SMS-based money management" exception (approval is up to Play). |
| [`app-store-privacy.md`](./app-store-privacy.md) | App Store Connect — **App Privacy** questionnaire | Do not paste "Data Not Collected" until that file's Google Drive checklist is confirmed. |

Shared premise (checked against `mobile/` on 2026-10-20): no analytics, crash,
or ad SDK, and Finpal still has no server and no accounts of its own. Optional
**Settings → Backup & restore → Google Drive** does send data to Google after
the user connects. Local processing alone is not "collection" under either
platform's definition. Whether this upload counts as collected or shared is
**not** decided in these drafts — confirm it against the cited rules.

Dependency `@react-native-google-signin/google-signin` is in
`mobile/package.json`. The config plugin, including `iosUrlScheme`, is in
`mobile/app.json`. Owner setup: [`mobile/GOOGLE_DRIVE.md`](../../mobile/GOOGLE_DRIVE.md).

Facts the forms have to match:

- Off until the user taps "Connect Google Drive" and signs in (native Google
  Sign-In on Android / Google Sign-In for iOS).
- Scope requested: only `https://www.googleapis.com/auth/drive.appdata`, plus
  the basic profile and email Google Sign-In always returns. Those identify
  the connected account and stay on the device with the SDK. Finpal cannot see
  the user's other Drive files.
- After connect, requests go only to Google (SDK sign-in, and
  `www.googleapis.com`): upload when the user taps "Back up to Google Drive",
  list Finpal backups (to show the latest one and to restore), download one to restore, delete older Finpal backups
  (newest 5 kept), and revoke access on "Disconnect". No scheduled uploads.
- The file is the same `.finpal` backup as file export: full ledger
  (transactions, accounts, categories, budgets, labels, stored bank SMS text)
  and app settings. Unencrypted (SHA-256 checksum only) unless the user turns
  on "Encrypt with a passphrase" (scrypt + AES-256-GCM). The passphrase is
  never stored or sent.
- It is stored in the user's own Drive hidden app-data folder. It is not sent
  to the developer, and the developer cannot access it. Google holds it under
  the user's Google account, under Google's terms and privacy policy.
- Disconnect signs out locally and revokes access (if offline, the app says
  revoking failed and points to Google Account → third-party connections). Files stay until the user deletes hidden app data
  (Google Drive on the web → Settings → Manage apps → Finpal → Delete hidden
  app data) or removes them via their Google account.
- Tokens are held by the Google Sign-In SDK, not by Finpal.
- Share-sheet export, and the phone's own OS backup, are separate paths.
- Full SMS text is still retained locally, including after a transaction is
  deleted.

**Before submission:** https://finpal.site/privacy must be deployed and live
(policy effective 20 October 2026, including Google Drive). Resolve each file's
checklist and **Open questions for the maintainer**. These docs do not
implement those changes.
