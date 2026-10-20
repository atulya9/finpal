/** Shared policy copy for the React page and build-time HTML. */
export const PRIVACY_EFFECTIVE_DATE = '19 October 2026'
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
      'Finpal also asks Android for permissions that support local features only: POST_NOTIFICATIONS for transaction alerts and summaries, SCHEDULE_EXACT_ALARM and RECEIVE_BOOT_COMPLETED to deliver scheduled summaries and reschedule them after a restart, and WAKE_LOCK and FOREGROUND_SERVICE for brief background processing of an incoming text. None of these send data off the device.',
      'On iOS, Finpal cannot read the Messages inbox. It processes bank texts you pass to it through Apple Shortcuts or paste into the app. You control the Shortcuts automations that pass texts to Finpal.',
    ],
  },
  {
    title: 'On-device storage and network use',
    paragraphs: [
      'The mobile ledger is stored in an on-device SQLite database. Saved bank texts include their original text, sender, timestamps, and extracted transaction details, such as amounts, merchants, account endings, balances, and payment references. Pending texts are also queued locally. App preferences use local storage, including AsyncStorage.',
      'The mobile app does not send your messages or financial records over the network. Finpal has no backend for financial data, no user accounts, no analytics, and no ads. The website and app do not sync financial data with each other.',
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
      'Finpal does not upload that backup anywhere. The app hands the file to your device’s share sheet, and you choose where it goes — Files, Google Drive, iCloud Drive, email, or another place you control. Finpal itself makes no network request and has no server.',
      'Restoring replaces all data on the phone after you pick a .finpal file, enter its passphrase if the file is encrypted, and confirm from a preview. A backup created by a newer app version is refused.',
      'Your phone backup (Google backup on Android, iCloud on iOS) may also copy Finpal data, including saved bank texts, to your cloud account, depending on your device and backup settings. Those backups are managed by Google or Apple under your account, not by Finpal.',
    ],
  },
  {
    title: 'Deleting your data',
    paragraphs: [
      'On the website, use Settings to clear saved calculator inputs. To remove all website storage, including appearance preferences, clear this site’s data in your browser.',
      'In the mobile app, you can delete transactions from Activity. Deleting a transaction does not erase its saved source bank text, which can be used again when you reload texts. There is no in-app clear-all control. To remove the app’s local data, uninstall the app, or clear its storage in Android settings. This does not delete messages in your phone’s Messages app. Any operating-system backup copies must be managed separately through your device’s backup settings.',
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
