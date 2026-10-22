package site.finpal.sms

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * Notification taps must start an activity. A broadcast that then starts one
 * is blocked as a notification trampoline on Android 12+.
 */
class NotifyOpenActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val openKind = intent.getStringExtra(NotifyContract.EXTRA_OPEN_KIND) ?: ""
    val txn = intent.getStringExtra(NotifyContract.EXTRA_TXN) ?: ""
    val from = intent.getStringExtra(NotifyContract.EXTRA_FROM) ?: ""
    val to = intent.getStringExtra(NotifyContract.EXTRA_TO) ?: ""
    NotifyStore.setOpen(applicationContext, openKind, txn, from, to)
    FinpalSmsModule.shared?.emitOpen()
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    if (launch != null) {
      launch.addFlags(
        Intent.FLAG_ACTIVITY_NEW_TASK or
          Intent.FLAG_ACTIVITY_SINGLE_TOP or
          Intent.FLAG_ACTIVITY_CLEAR_TOP,
      )
      startActivity(launch)
    }
    finish()
    @Suppress("DEPRECATION")
    overridePendingTransition(0, 0)
  }
}
