package site.finpal.sms

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.facebook.react.ReactApplication
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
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

  /** Calls [done] once, on the main thread, when the task ends, fails, or times out. */
  fun run(context: Context, cadence: String, windowAt: Long, done: () -> Unit) {
    Wake(context.applicationContext, cadence, windowAt, done).begin()
  }

  /** One run. Everything happens on the main thread, so the fields need no locking. */
  private class Wake(
    private val context: Context,
    private val cadence: String,
    private val windowAt: Long,
    private val done: () -> Unit,
  ) : HeadlessJsTaskEventListener {
    private val main = Handler(Looper.getMainLooper())
    private val timeout = Runnable { finish("timed out") }
    private var finished = false
    private var tasks: HeadlessJsTaskContext? = null
    private var taskId = -1
    private var cleanup: (() -> Unit)? = null

    fun begin() {
      // A JS task that never settles must not hold the broadcast past its limit.
      main.postDelayed(timeout, RECEIVER_TIMEOUT_MS + 5_000L)
      main.post { guard { withReactContext() } }
    }

    private fun startTask(react: ReactContext) {
      if (finished) return
      val context = HeadlessJsTaskContext.getInstance(react)
      tasks = context
      context.addTaskEventListener(this)
      taskId = context.startTask(config(cadence, windowAt, RECEIVER_TIMEOUT_MS))
    }

    override fun onHeadlessJsTaskStart(taskId: Int) = Unit

    override fun onHeadlessJsTaskFinish(taskId: Int) {
      if (taskId == this.taskId) main.post { finish(null) }
    }

    private fun guard(block: () -> Unit) {
      try {
        block()
      } catch (error: Throwable) {
        finish(error.message ?: error.javaClass.simpleName)
      }
    }

    private fun finish(failure: String?) {
      if (finished) return
      finished = true
      if (failure != null) Log.w(TAG, "In-process wake ended: $failure")
      main.removeCallbacks(timeout)
      tasks?.removeTaskEventListener(this)
      cleanup?.invoke()
      cleanup = null
      done()
    }

    @Suppress("DEPRECATION")
    private fun withReactContext() {
      val app = context as ReactApplication
      if (ReactNativeNewArchitectureFeatureFlags.enableBridgelessArchitecture()) {
        val host = checkNotNull(app.reactHost) { "ReactHost is not initialized" }
        host.currentReactContext?.let { return startTask(it) }
        val listener = object : ReactInstanceEventListener {
          override fun onReactContextInitialized(context: ReactContext) {
            host.removeReactInstanceEventListener(this)
            main.post { guard { startTask(context) } }
          }
        }
        cleanup = { host.removeReactInstanceEventListener(listener) }
        host.addReactInstanceEventListener(listener)
        host.start()
      } else {
        val manager = app.reactNativeHost.reactInstanceManager
        manager.currentReactContext?.let { return startTask(it) }
        val listener = object : ReactInstanceEventListener {
          override fun onReactContextInitialized(context: ReactContext) {
            manager.removeReactInstanceEventListener(this)
            main.post { guard { startTask(context) } }
          }
        }
        cleanup = { manager.removeReactInstanceEventListener(listener) }
        manager.addReactInstanceEventListener(listener)
        manager.createReactContextInBackground()
      }
    }
  }
}
