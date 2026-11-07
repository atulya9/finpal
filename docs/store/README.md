# Store console answers

Hand-copy these into the store consoles (store forms are manual; nothing is
generated from the codebase).

| File                                             | For                                                                                                     | Expected outcome                                                                                                                                                                          |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`play-data-safety.md`](./play-data-safety.md)   | Google Play — **Data safety**, **SMS and Call Log permissions**, and **Foreground service permissions** | Do not paste "No user data collected or shared" until that file's Google Drive checklist is confirmed. Still request the "SMS-based money management" exception (approval is up to Play). |
| [`app-store-privacy.md`](./app-store-privacy.md) | App Store Connect — **App Privacy** questionnaire                                                       | Do not paste "Data Not Collected" until that file's Google Drive checklist is confirmed.                                                                                                  |

Shared premise (checked against `apps/mobile/` on 2026-10-21): no analytics or
ad SDK. Customize → Privacy is where the debug log lives. It is optional and off by default. While it is
on, a build bundled with
`EXPO_PUBLIC_SENTRY_DSN` sends each new error to Sentry automatically. Finpal also keeps a short error list on the phone. With the
error text and stack, that report includes the app version, operating system
and version, device model, locale, timezone, screen, memory, storage,
battery, whether the app is in the foreground, the React Native runtime,
and similar technical details.
On Android it can include which app permissions are granted, and whether the
phone is on Wi-Fi or mobile data. Sentry's servers can record the connection
IP, which can place the phone near a city, unless the project is set not to
store IP addresses. The phone's name is not sent. Screenshots are off. A
system crash can include more, such as recent taps. There is
no DSN in the repo. The Android release workflow injects
`EXPO_PUBLIC_SENTRY_DSN` from the `release` environment and uploads source
maps with `SENTRY_AUTH_TOKEN`, so those APKs and AABs do send when the debug
log is on. A build without that variable does not send. The
`@sentry/react-native/expo` plugin is in `apps/mobile/app.json` (organization
`finpal`, project `finpal`). Debug builds do not upload maps. A release
build without `SENTRY_AUTH_TOKEN` fails the upload step.
Finpal tries to remove bank-message text, amounts, account numbers, and
payment addresses before saving or sending, but it can miss some. Finpal
still has no server and no accounts of its own. Optional
**Settings → Backup & restore** keeps the backup on the phone when its
**Backup location** is "This phone" (an Android-only folder the user picks
once). Choosing **Google Drive** does send data to Google after the user
connects, including scheduled upload runs once the user turns **Backup
frequency** on with Drive selected. Local processing alone is not "collection"
under either platform's definition. Whether this upload counts as collected
or shared is **not** decided in these drafts — confirm it against the cited
rules.

Dependency `@react-native-google-signin/google-signin` is in
`apps/mobile/package.json`. The config plugin, including `iosUrlScheme`, is in
`apps/mobile/app.json`. Owner setup: [`apps/mobile/GOOGLE_DRIVE.md`](../../apps/mobile/GOOGLE_DRIVE.md).

Facts the forms have to match:

- Drive backup is off until the user taps "Connect Google Drive" and signs in
  (native Google Sign-In on Android / Google Sign-In for iOS). Choosing
  Google Drive as the backup location, tapping "Back up now" with Drive
  selected, or turning on a schedule for Drive starts that sign-in. A backup
  in the "This phone" location (Android only) needs no account.
- Scope requested: only `https://www.googleapis.com/auth/drive.appdata`, plus
  the basic profile and email Google Sign-In always returns. Those identify
  the connected account and stay on the device with the SDK. Finpal cannot see
  the user's other Drive files.
- After connect, requests go only to Google (SDK sign-in, and
  `www.googleapis.com`): upload when the user taps "Back up now", upload on a
  schedule once **Backup frequency** is on (scheduled Drive uploads never show
  sign-in UI), list Finpal backups (to show the latest one and to restore),
  download one to restore, delete older Finpal backups
  (newest 5 kept), and revoke access on "Disconnect".
- **Backup frequency** (Settings → Backup & restore, after "Backup location"
  and "Encrypt backups"): Off (default) / Daily / Weekly, for whichever
  location is chosen. Scheduled backups run in the background — Android via
  WorkManager, iOS via BGTaskScheduler (best-effort) — and also when the app
  is opened and a backup is overdue. Same scope and newest-5 retention as
  manual Drive backups. Turning frequency off stops future uploads; existing
  files remain until the user deletes them (same as manual backups).
- The file is the same `.finpal` backup for every location ("Google Drive" or
  "This phone"): full ledger (transactions, accounts, categories, budgets,
  labels, stored bank SMS text) and app settings. "This phone" (Android only)
  writes `.finpal` files into a folder the user picks once with the system
  folder picker and keeps the newest 5 Finpal backups there, never touching
  other files in that folder; on iPhone only Google Drive is offered.
  Unencrypted (SHA-256 checksum only) unless the user turns on "Encrypt
  backups" (scrypt + AES-256-GCM) — one switch for every backup, manual and
  scheduled, Drive and phone folder, off by default. When it is on, the user
  sets one passphrase; it is stored only in the device's secure storage (iOS
  Keychain, this-device-only, not synced to iCloud Keychain; Android
  Keystore-backed SecureStore, excluded from Android Auto Backup and device
  transfer) — never uploaded, never put in a backup or in app settings, never
  sent, and the developer cannot read it. Scheduled backups are encrypted only
  when encryption is on; if it is off they are unencrypted, and anyone with
  the file can read the ledger and saved bank texts (on Drive, Google can read
  it). Turning encryption off deletes the saved passphrase, and new backups
  are then not encrypted; "Change passphrase" replaces it. Disconnecting
  Google Drive and restoring a backup turn scheduled backups off but keep
  encryption and its passphrase.
- A Drive backup is stored in the user's own Drive hidden app-data folder. It
  is not sent to the developer, and the developer cannot access it. Google
  holds it under the user's Google account, under Google's terms and privacy
  policy. A "This phone" backup stays in the picked folder on the phone.
- Disconnect signs out locally, revokes access, and turns scheduled backups
  off (if offline, the app says revoking failed and points to Google Account
  → third-party connections). Encryption and its passphrase are kept. Files
  stay until the user deletes hidden app data
  (Google Drive on the web → Settings → Manage apps → Finpal → Delete hidden
  app data) or removes them via their Google account.
- Restore is unchanged: from the Drive list or "Choose a backup file…"
  (document picker), passphrase if the backup is encrypted, preview, confirm.
  A restore turns scheduled backups off; encryption and its passphrase are
  kept.
- Tokens are held by the Google Sign-In SDK, not by Finpal.
- "This phone" backups, and the phone's own OS backup, are separate from the
  Drive path.
- Full SMS text is still retained locally, including after a transaction is
  deleted.

**Before submission:** https://finpal.site/privacy must be deployed and live
(policy effective 21 October 2026, including Google Drive and the debug
log). Resolve each file's
checklist and **Open questions for the maintainer**. These docs do not
implement those changes.
