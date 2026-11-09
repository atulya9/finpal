package site.finpal.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class NotifyActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent == null) return
    val app = context.applicationContext
    val notificationId = intent.getIntExtra(NotifyContract.EXTRA_NOTIFICATION_ID, 0)
    when (intent.action) {
      NotifyContract.ACTION_OPEN -> {
        NotifyStore.setOpen(
          app,
          intent.getStringExtra(NotifyContract.EXTRA_OPEN_KIND) ?: "",
          intent.getStringExtra(NotifyContract.EXTRA_TXN) ?: "",
          intent.getStringExtra(NotifyContract.EXTRA_FROM) ?: "",
          intent.getStringExtra(NotifyContract.EXTRA_TO) ?: "",
        )
        FinpalSmsModule.shared?.emitOpen()
        val launch = app.packageManager.getLaunchIntentForPackage(app.packageName) ?: return
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        app.startActivity(launch)
      }
      NotifyContract.ACTION_BUTTON -> {
        when (intent.getStringExtra(NotifyContract.EXTRA_ACTION)) {
          "ignore" -> LedgerWriter.ignoreTransaction(app, intent.getStringExtra(NotifyContract.EXTRA_TXN) ?: "")
          "confirm" -> LedgerWriter.confirmTransaction(app, intent.getStringExtra(NotifyContract.EXTRA_TXN) ?: "")
          "ignore-all" -> LedgerWriter.ignoreSmsWindow(
            app,
            intent.getStringExtra(NotifyContract.EXTRA_FROM) ?: "",
            intent.getStringExtra(NotifyContract.EXTRA_TO) ?: "",
          )
          // Bill reminders: transactionId is the series id and from its due day.
          // Queued for JavaScript, which writes it through the app's own database connection.
          "bill-paid" -> NotifyStore.queueBillPaid(
            app,
            intent.getStringExtra(NotifyContract.EXTRA_TXN) ?: "",
            intent.getStringExtra(NotifyContract.EXTRA_FROM) ?: "",
          )
          "bill-snooze" -> {
            val minutes = NotifyStore.snoozeBill(
              app,
              intent.getStringExtra(NotifyContract.EXTRA_TXN) ?: "",
              intent.getStringExtra(NotifyContract.EXTRA_FROM) ?: "",
            )
            val at = java.time.LocalDate.now().plusDays(1)
              .atStartOfDay(java.time.ZoneId.systemDefault())
              .plusMinutes(minutes.toLong())
              .toInstant()
              .toEpochMilli()
            NotifyScheduler.armBillsBy(app, at)
          }
        }
        NotifyPoster.cancel(app, notificationId)
        FinpalSmsModule.shared?.emitLedger()
      }
    }
  }
}
