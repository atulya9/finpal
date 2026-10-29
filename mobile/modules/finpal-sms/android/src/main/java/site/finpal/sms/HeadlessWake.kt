package site.finpal.sms

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.facebook.react.ReactApplication
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.internal.featureflags.ReactNativeNewArchitectureFeatureFlags
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.facebook.react.jstasks.HeadlessJsTaskEventListener

/**
 * Runs the `FinpalNotify` task in this process, without a service. An inexact alarm
 * may not start a foreground or a background service, but its receiver may hold the
 * broadcast open with goAsync while the task books texts and posts a summary.
 */
internal object HeadlessWake {
  private const val TAG = "FinpalNotify"
  private const val TASK = "FinpalNotify"

  /** Inside the 60 s a background receiver may hold the broadcast. */
  const val RECEIVER_TIMEOUT_MS = 45_000L

  fun config(cadence: String, windowAt: Long, timeout: Long = 60_000L): HeadlessJsTaskConfig {
    val data = Arguments.createMap().apply {
      putString("cadence", cadence)
      putDouble("windowAt", windowAt.toDouble())
    }
    return HeadlessJsTaskConfig(TASK, data, timeout, true)
  }

  /** Calls [done] once, on the main thread, when the task ends or times out. */
  fun run(context: Context, cadence: String, windowAt: Long, done: () -> Unit) {
    val main = Handler(Looper.getMainLooper())
    var finished = false
    val finish = {
      if (!finished) {
        finished = true
        done()
      }
    }
    // A JS task that never settles must not hold the broadcast past its limit.
    main.postDelayed({ finish() }, RECEIVER_TIMEOUT_MS + 5_000L)
    main.post {
      try {
        withReactContext(context.applicationContext) { react ->
          val tasks = HeadlessJsTaskContext.getInstance(react)
          var taskId = -1
          tasks.addTaskEventListener(object : HeadlessJsTaskEventListener {
            override fun onHeadlessJsTaskStart(taskId: Int) = Unit
            override fun onHeadlessJsTaskFinish(id: Int) {
              if (id != taskId) return
              tasks.removeTaskEventListener(this)
              main.post { finish() }
            }
          })
          UiThreadUtil.runOnUiThread {
            taskId = tasks.startTask(config(cadence, windowAt, RECEIVER_TIMEOUT_MS))
          }
        }
      } catch (error: Exception) {
        Log.w(TAG, "In-process wake failed: ${error.message}")
        finish()
      }
    }
  }

  @Suppress("DEPRECATION")
  private fun withReactContext(context: Context, use: (ReactContext) -> Unit) {
    val app = context as ReactApplication
    if (ReactNativeNewArchitectureFeatureFlags.enableBridgelessArchitecture()) {
      val host = checkNotNull(app.reactHost) { "ReactHost is not initialized" }
      host.currentReactContext?.let { return use(it) }
      host.addReactInstanceEventListener(object : ReactInstanceEventListener {
        override fun onReactContextInitialized(context: ReactContext) {
          host.removeReactInstanceEventListener(this)
          use(context)
        }
      })
      host.start()
    } else {
      val manager = app.reactNativeHost.reactInstanceManager
      manager.currentReactContext?.let { return use(it) }
      manager.addReactInstanceEventListener(object : ReactInstanceEventListener {
        override fun onReactContextInitialized(context: ReactContext) {
          manager.removeReactInstanceEventListener(this)
          use(context)
        }
      })
      manager.createReactContextInBackground()
    }
  }
}
