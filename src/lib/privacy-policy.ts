/** Shared policy copy for the React page and build-time HTML. */
export const PRIVACY_EFFECTIVE_DATE = '20 October 2026'
export const PRIVACY_INTRO =
  'This policy covers finpal.site and the Finpal Android and iOS apps. Calculations and financial records are processed on your device.'
export const PRIVACY_CONTACT_URL = 'https://github.com/atulya9/finpal/issues'

export const PRIVACY_SECTIONS = [
  {
    title: 'Website',
    paragraphs: [
      'The calculators run in your browser. Calculator inputs are not uploaded to Finpal. Saved inputs, appearance preferences, and a short-lived handoff when you send numbers from one tool to another use localStorage in that browser on that device; the calculators also work when browser storage is unavailable.',
      'Cloudflare hosts the website and may keep standard server request logs when your browser requests pages and assets. These requests do not include your calculator inputs.',
    ],
  },
  {
    title: 'Mobile app and bank texts',
    paragraphs: [
      'The app stores transactions you enter, along with accounts, categories, labels, budgets, and rules you choose.',
      'On Android, optional RECEIVE_SMS and READ_SMS permissions let Finpal receive incoming SMS and read the SMS inbox to identify bank transactions. Reload texts can reread existing messages. Incoming texts are processed in the background even when the app is not open. Message text, sender, and timestamps are processed on your device. You can revoke SMS access in Android settings.',
      'Finpal also asks Android for permissions that support local features only: POST_NOTIFICATIONS for transaction alerts and summaries, SCHEDULE_EXACT_ALARM and RECEIVE_BOOT_COMPLETED to deliver scheduled summaries and reschedule them after a restart, and WAKE_LOCK and FOREGROUND_SERVICE for brief background processing of an incoming text. None of these permissions sends data off the device.',
      'On iOS, Finpal cannot read the Messages inbox. It processes bank texts you pass to it through Apple Shortcuts or paste into the app. You control the Shortcuts automations that pass texts to Finpal.',
    ],
  },
  {
    title: 'On-device storage and network use',
    paragraphs: [
      'The mobile ledger is stored in an on-device SQLite database. Saved bank texts include their original text, sender, timestamps, and extracted transaction details, such as amounts, merchants, account endings, balances, and payment references. Pending texts are also queued locally. App preferences use local storage, including AsyncStorage.',
      'Finpal has no backend for financial data, no accounts of its own, no analytics, and no ads. The website and app do not sync financial data with each other. The app sends messages or ledger data over the network only if you use Google Drive backup, described below. That backup is optional and stays off until you connect it.',
    ],
  },
  {
    title: 'Notifications',
    paragraphs: [
      'Android transaction alerts and scheduled summaries are local notifications generated from the on-device ledger, not remote push notifications. They can show amounts and merchants taken from the bank text, including on the lock screen depending on your Android notification settings. You can turn them off in the app or Android notification settings. The iOS app does not currently post these alerts.',
    ],
  },
  {
    title: 'Backups you create',
    paragraphs: [
      'In the app, Settings → “Backup & restore” can export your whole ledger — transactions, accounts, categories, labels, budgets, saved bank texts, SMS rules, and app preferences — into one .finpal file. By default the file is not encrypted: anyone who gets it can read your ledger and saved bank texts. You can turn on “Encrypt with a passphrase” before exporting, and then the file is encrypted on your device with that passphrase. Finpal never sees or stores the passphrase, and if you lose it, the backup cannot be opened. Store the backup somewhere private — it is not protected unless you chose passphrase encryption.',
      'You can hand that file to your device’s share sheet and choose where it goes — Files, Google Drive, iCloud Drive, email, or another place you control. Finpal has no server, and a share-sheet export is not sent to the developer. You can instead upload the same file to your own Google Drive from the app; see “Google Drive backup” below.',
      'Restoring replaces all data on the phone after you pick a .finpal file, enter its passphrase if the file is encrypted, and confirm from a preview. A backup created by a newer app version is refused.',
      'Your phone backup (Google backup on Android, iCloud on iOS) may also copy Finpal data, including saved bank texts, to your cloud account, depending on your device and backup settings. Those backups are managed by Google or Apple under your account, not by Finpal.',
    ],
  },
  {
    title: 'Google Drive backup',
    paragraphs: [
      'Google Drive backup is optional. It stays off until you tap “Connect Google Drive” and sign in with Google. There is no scheduled or automatic upload. A file is sent only when you tap “Back up to Google Drive”. Sign-in uses the Google Sign-In SDK and asks only for the Drive app-data scope, https://www.googleapis.com/auth/drive.appdata, so Finpal cannot see your other Drive files. Google Sign-In also returns the basic profile name and email of the account you choose, used only to show which account is connected and kept on the device by the SDK. Sign-in tokens stay with that SDK. Finpal does not store them.',
      'After you connect, network requests go only to Google: sign-in handled by the SDK, and the Drive API at www.googleapis.com. They upload a backup you asked for, list your Finpal backups (to show the latest one and to restore), download the one you choose to restore, delete older Finpal backups so the newest five are kept, and revoke Finpal’s access when you tap “Disconnect”.',
      'The uploaded file is the same .finpal backup as the export above. By default it is not encrypted. A SHA-256 checksum detects a damaged file and does not hide the ledger or saved bank texts. If you turn on “Encrypt with a passphrase”, the file is encrypted on your device before upload (scrypt and AES-256-GCM). Finpal never stores or sends the passphrase, and a lost passphrase means that backup cannot be opened. The file lands in the hidden app-data folder of your own Google Drive, under your Google account, according to Google’s terms and privacy policy. It is not sent to the developer. Finpal still has no server, and the developer cannot access the file.',
      'Disconnect signs Finpal out of Google on this phone and revokes Finpal’s access. If your phone is offline, Finpal tells you it could not revoke access; you can remove Finpal under your Google Account’s third-party connections. Copies already in Drive stay until you delete them. On the Google Drive website, open Settings → Manage apps → Finpal → Delete hidden app data, or delete them from your Google account. Uninstalling the app does not remove them.',
      'Finpal’s use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements. Data stored with the Drive app-data scope is used only to store and restore your own backups. It is not transferred to anyone else, not used for ads, and not read by humans.',
    ],
  },
  {
    title: 'Deleting your data',
    paragraphs: [
      'On the website, use Settings to clear saved calculator inputs. To remove all website storage, including appearance preferences, clear this site’s data in your browser.',
      'In the mobile app, you can delete transactions from Activity. Deleting a transaction does not erase its saved source bank text, which can be used again when you reload texts. There is no in-app clear-all control. To remove the app’s local data, uninstall the app, or clear its storage in Android settings. This does not delete messages in your phone’s Messages app. Any operating-system backup copies must be managed separately through your device’s backup settings. A Google Drive backup is not removed by uninstalling or by disconnecting; delete hidden app data as described under “Google Drive backup”.',
    ],
  },
  {
    title: 'Children’s privacy',
    paragraphs: [
      'Finpal is a finance tool for taxpayers and planners, not a service directed at children. We do not knowingly collect children’s personal information.',
    ],
  },
  {
    title: 'Changes to this policy',
    paragraphs: [
      'If Finpal’s data practices change, we will update this page and its effective date.',
    ],
  },
]
