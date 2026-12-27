/** Shared policy copy for the React page and build-time HTML. */
export const PRIVACY_EFFECTIVE_DATE = '20 November 2026'
export const PRIVACY_INTRO =
  'This policy covers finpal.site and the Finpal Android and iOS apps. Calculations and financial records are processed on your device.'
export const PRIVACY_CONTACT_URL = 'https://github.com/atulya9/finpal/issues'

export const PRIVACY_SECTIONS = [
  {
    title: 'Website',
    paragraphs: [
      'The calculators run in your browser. Calculator inputs are not uploaded to Finpal. Saved inputs, appearance preferences, and a short-lived handoff when you send numbers from one tool to another use localStorage in that browser on that device; the calculators also work when browser storage is unavailable.',
      'Cloudflare hosts the website and may keep standard server request logs when your browser requests pages and assets. These requests do not include your calculator inputs.',
      'The website may use cookieless Cloudflare Web Analytics to measure aggregate page views, referrers, countries, and device or browser categories without cookies, cross-site identifiers, or personal profiling. It never reads or sends calculator inputs, results, or imported app files.',
      'Import from app reads a .finpal-handoff file that you export from the Finpal app. The file is read inside your browser and is never uploaded. It is not encrypted, so anyone with a copy can read it; delete it from wherever you sent or saved it after importing. If you confirm the import, the data (tax totals, your tax profile, and any transactions you chose to include) is stored in IndexedDB in this browser on this device only. It stays there until you use “Delete imported data” on the import page or clear this site’s data in your browser.',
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
      'Finpal has no backend for financial data, no accounts of its own, no ads, and no cross-site trackers. The website uses only cookieless Cloudflare Web Analytics for aggregate traffic counts; the mobile app has no analytics. The website and app do not sync financial data with each other; the only link is a file you export from the app and import on the website yourself, described above. The app sends messages or ledger data over the network only if you use Google Drive backup, described below. That backup is optional and stays off until you connect it, and scheduled backups upload only if you turn “Backup frequency” on for Google Drive. An error report is sent only if you turn on the debug log in a build that includes a Sentry destination, described below.',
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
      'In the app, Settings → “Backup & restore” keeps your whole ledger — transactions, accounts, categories, labels, budgets, saved bank texts, SMS rules, and app preferences — in one .finpal backup, using the backup location you choose there. That location is the hidden app-data folder of your own Google Drive, or, on Android only, a “This phone” folder you pick once with the system folder picker; Finpal writes .finpal backups there, keeps the newest five Finpal backups, and never touches other files in that folder. The system folder picker can also offer folders that another app syncs, such as a cloud-storage app; if you pick one, that app may upload the file under its own terms. Finpal itself does not send it anywhere. On iPhone only Google Drive is offered.',
      'By default a backup is not encrypted: a SHA-256 checksum detects a damaged file, and anyone who gets the file can read your ledger and saved bank texts — on Drive, Google can read that copy. “Encrypt backups” is one switch for every backup, manual and scheduled, in either location; when it is on, every backup is encrypted on your device (scrypt and AES-256-GCM) and you set one passphrase, stored only in your device’s secure storage (iOS Keychain, this device only, not synced to iCloud Keychain; Android secure storage backed by the Android Keystore, outside Android Auto Backup and device transfer). Finpal never uploads it, never puts it in a backup or in app settings, and the developer cannot read it. If you lose the passphrase, the backup cannot be opened. Turning encryption off deletes the saved passphrase, and backups made after that are not encrypted. “Change passphrase” replaces it.',
      '“Backup frequency” is Off (default), Daily, or Weekly for whichever location is chosen. Scheduled backups run on your device in the background — on Android through WorkManager and on iOS through BGTaskScheduler, which are best-effort and can be delayed by the system — and also when you open the app and a backup is overdue. A scheduled backup is encrypted only when “Encrypt backups” is on.',
      'Restoring replaces all data on the phone after you pick a .finpal backup from your Drive list or with “Choose a backup file…”, enter its passphrase if the file is encrypted, and confirm from a preview. A backup created by a newer app version is refused. Restoring turns scheduled backups off; your encryption setting and passphrase are kept.',
      'Your phone backup (Google backup on Android, iCloud on iOS) may also copy Finpal data, including saved bank texts, to your cloud account, depending on your device and backup settings. Those backups are managed by Google or Apple under your account, not by Finpal.',
    ],
  },
  {
    title: 'Google Drive backup',
    paragraphs: [
      'Google Drive backup is optional. It stays off until you tap “Connect Google Drive” and sign in with Google; choosing Google Drive as your backup location, tapping “Back up now” while Drive is selected, or turning on a backup frequency for Drive starts that sign-in. Sign-in uses the Google Sign-In SDK and asks only for the Drive app-data scope, https://www.googleapis.com/auth/drive.appdata, so Finpal cannot see your other Drive files. Google Sign-In also returns the basic profile name and email of the account you choose, used only to show which account is connected and kept on the device by the SDK. Sign-in tokens stay with that SDK. Finpal does not store them.',
      'After you connect, network requests go only to Google: sign-in handled by the SDK, and the Drive API at www.googleapis.com. They upload a backup you asked for or one under a schedule you turn on (scheduled Drive uploads never show the sign-in screen), list your Finpal backups (to show the latest one and to restore), download the one you choose to restore, delete older Finpal backups so the newest five are kept, and revoke Finpal’s access when you tap “Disconnect”.',
      'A Drive backup is the same .finpal backup as described above. It lands in the hidden app-data folder of your own Google Drive, under your Google account, according to Google’s terms and privacy policy. It is not sent to the developer. Finpal still has no server, and the developer cannot access the file.',
      'Disconnect signs Finpal out of Google on this phone, revokes Finpal’s access, and turns scheduled backups off; your encryption setting and passphrase are kept. If your phone is offline, Finpal tells you it could not revoke access; you can remove Finpal under your Google Account’s third-party connections. Copies already in Drive stay until you delete them. On the Google Drive website, open Settings → Manage apps → Finpal → Delete hidden app data, or delete them from your Google account. Uninstalling the app does not remove them.',
      'Finpal’s use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements. Data stored with the Drive app-data scope is used only to store and restore your own backups. It is not transferred to anyone else, not used for ads, and not read by humans.',
    ],
  },
  {
    title: 'Deleting your data',
    paragraphs: [
      'On the website, use Settings to clear saved calculator inputs, and “Delete imported data” on the import page to remove data imported from the app. To remove all website storage, including appearance preferences, clear this site’s data in your browser.',
      'In the mobile app, you can delete transactions from Activity. Deleting a transaction does not erase its saved source bank text, which can be used again when you reload texts. There is no in-app clear-all control. To remove the app’s local data, uninstall the app, or clear its storage in Android settings. This does not delete messages in your phone’s Messages app. Any operating-system backup copies must be managed separately through your device’s backup settings. A Google Drive backup is not removed by uninstalling or by disconnecting; delete hidden app data as described under “Google Drive backup”.',
    ],
  },
  {
    title: 'Debug log',
    paragraphs: [
      'In the mobile app, Customize → Privacy leaves the debug log off unless you turn it on. While it is on, each new error is sent automatically in a build that includes a Sentry destination. Finpal keeps a short list of recent errors in the app’s files on that phone. The list is not part of a .finpal backup.',
      'Finpal tries to remove bank-message wording, amounts, account-like numbers, and payment addresses before an entry is saved or sent, but it can miss some. In a build that includes a Sentry destination, turning the log on sends each new error to Sentry (sentry.io) so it can be fixed. With the error text and stack, Sentry receives the app version and details about the phone: operating system and version, device model, locale, timezone, screen, memory, storage, battery, whether the app is in the foreground, the React Native runtime, and similar technical details. On Android the report can also include which app permissions are granted, and whether the phone is on Wi-Fi or mobile data. Sentry’s servers can record the IP address of the connection, which can place the phone near a city, unless that project is set not to store IP addresses. The phone’s name is not sent. Screenshots are not attached. A crash in the phone’s system may be missing, or may include more than that, such as recent taps. Turning the log off stops sending and deletes the list from the app. Your phone’s own backup may still have copied the file with the app’s other files.',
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
