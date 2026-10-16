package site.finpal.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * Fires a summary, or a short wake that books texts received while the app was closed.
 * An exact alarm may start the headless task. A plain SMS broadcast may not, so texts
 * schedule this alarm instead of starting the task themselves.
 */
class NotifyAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val cadence = intent?.getStringExtra(NotifyContract.EXTRA_CADENCE) ?: return
    val windowAt = intent.getLongExtra(NotifyContract.EXTRA_WINDOW_AT, 0L)
    val app = context.applicationContext
    if (cadence == "drain") NotifyStore.setDrainPending(app, false)
    if (FinpalSmsModule.uiReady && FinpalSmsModule.shared != null) {
      FinpalSmsModule.shared?.emitSummary(cadence, windowAt.toDouble())
      return
    }
    val service = Intent(app, FinpalNotifyService::class.java).apply {
      putExtra(NotifyContract.EXTRA_CADENCE, cadence)
      putExtra(NotifyContract.EXTRA_WINDOW_AT, windowAt)
    }
    try {
      if (Build.VERSION.SDK_INT >= 26) app.startForegroundService(service) else app.startService(service)
    } catch (_: Exception) {
      // Android blocked a background start. The next open catches the summary up.
    }
  }
}
