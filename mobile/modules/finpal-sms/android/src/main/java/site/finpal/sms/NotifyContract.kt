package site.finpal.sms

internal object NotifyContract {
  const val ACTION_OPEN = "site.finpal.sms.OPEN"
  const val ACTION_BUTTON = "site.finpal.sms.BUTTON"
  const val EXTRA_CADENCE = "cadence"
  const val EXTRA_WINDOW_AT = "windowAt"
  const val EXTRA_NOTIFICATION_ID = "notificationId"
  const val EXTRA_OPEN_KIND = "openKind"
  const val EXTRA_TXN = "transactionId"
  const val EXTRA_FROM = "from"
  const val EXTRA_TO = "to"
  const val EXTRA_ACTION = "action"
  const val UPKEEP_ID = 71000
}
