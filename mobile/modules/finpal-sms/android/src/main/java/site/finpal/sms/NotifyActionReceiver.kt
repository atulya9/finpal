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
        }
        NotifyPoster.cancel(app, notificationId)
        FinpalSmsModule.shared?.emitLedger()
      }
    }
  }
}
