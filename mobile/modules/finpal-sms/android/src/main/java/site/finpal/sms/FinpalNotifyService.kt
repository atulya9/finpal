package site.finpal.sms

import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.util.Log
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/** Runs the JS bundle long enough to book queued texts and post one summary. */
class FinpalNotifyService : HeadlessJsTaskService() {
  companion object {
    /** Start the headless wake as a foreground service. False when Android refuses it. */
    fun start(context: Context, cadence: String, windowAt: Long): Boolean {
      val intent = Intent(context, FinpalNotifyService::class.java).apply {
        putExtra(NotifyContract.EXTRA_CADENCE, cadence)
        putExtra(NotifyContract.EXTRA_WINDOW_AT, windowAt)
      }
      return try {
        if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent)
        else context.startService(intent)
        // Only after a start: the lock is released in onDestroy, which a refused start never reaches.
        HeadlessJsTaskService.acquireWakeLockNow(context)
        true
      } catch (error: Exception) {
        Log.w(TAG, "Foreground wake refused: ${error.message}")
        false
      }
    }

    private const val TAG = "FinpalNotify"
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
    return HeadlessWake.config(cadence, windowAt)
  }
}
