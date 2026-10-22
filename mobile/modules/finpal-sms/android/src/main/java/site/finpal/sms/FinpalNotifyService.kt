package site.finpal.sms

import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/** Runs the JS bundle long enough to book queued texts and post one summary. */
class FinpalNotifyService : HeadlessJsTaskService() {
  companion object {
    /** Start the headless wake. False when Android refuses a background start. */
    fun start(context: Context, cadence: String, windowAt: Long): Boolean {
      val intent = Intent(context, FinpalNotifyService::class.java).apply {
        putExtra(NotifyContract.EXTRA_CADENCE, cadence)
        putExtra(NotifyContract.EXTRA_WINDOW_AT, windowAt)
      }
      return try {
        HeadlessJsTaskService.acquireWakeLockNow(context)
        if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent)
        else context.startService(intent)
        true
      } catch (_: Exception) {
        false
      }
    }
  }
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    try {
      val notification = NotifyPoster.upkeep(this)
      if (Build.VERSION.SDK_INT >= 34) {
        startForeground(
          NotifyContract.UPKEEP_ID,
          notification,
          ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE,
        )
      } else {
        startForeground(NotifyContract.UPKEEP_ID, notification)
      }
    } catch (_: Exception) {
      stopSelf()
      return START_NOT_STICKY
    }
    return super.onStartCommand(intent, flags, startId)
  }

  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig? {
    val cadence = intent?.getStringExtra(NotifyContract.EXTRA_CADENCE) ?: return null
    val windowAt = intent.getLongExtra(NotifyContract.EXTRA_WINDOW_AT, 0L)
    val data = Arguments.createMap().apply {
      putString("cadence", cadence)
      putDouble("windowAt", windowAt.toDouble())
    }
    return HeadlessJsTaskConfig("FinpalNotify", data, 60_000L, true)
  }
}
