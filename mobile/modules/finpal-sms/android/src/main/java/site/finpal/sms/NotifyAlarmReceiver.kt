package site.finpal.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Fires a summary, or the retry wake that books texts received while the app was closed.
 * An exact alarm may start the foreground service; an inexact one may not start any
 * service, so the task then runs in this process under goAsync.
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
    // An exact alarm may start the foreground service while the app is closed.
    if (FinpalNotifyService.start(app, cadence, windowAt)) return
    // An inexact alarm may not start any service. Run the task here instead, holding
    // the broadcast (and the alarm's wake lock) open until it ends. Without this, a summary waited for the next open.
    val pending = goAsync()
    HeadlessWake.run(app, cadence, windowAt) { pending.finish() }
  }
}
