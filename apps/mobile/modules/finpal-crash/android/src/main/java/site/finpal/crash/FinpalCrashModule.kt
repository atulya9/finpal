package site.finpal.crash

import android.content.Context
import android.os.Build
import com.facebook.react.common.JavascriptException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import io.sentry.SentryLevel
import io.sentry.android.core.SentryAndroid

/**
 * Starts the native Sentry SDK for the debug log (issue 110) instead of letting
 * @sentry/react-native do it, so every native event passes [CrashScrub] in beforeSend.
 * The JS side passes `autoInitializeNativeSdk: false` on Android and calls [start] first.
 * Crashes Android reports later (ANR, tombstones) also go through beforeSend.
 */
class FinpalCrashModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FinpalCrash")

    Function("start") { dsn: String, release: String, environment: String ->
      val context = appContext.reactContext?.applicationContext
        ?: throw IllegalStateException("No React context")
      start(context, dsn, release, environment)
    }
  }

  private fun start(context: Context, dsn: String, release: String, environment: String) {
    val dist = versionCode(context)
    SentryAndroid.init(context) { options ->
      options.dsn = dsn
      options.release = release
      options.environment = environment
      if (dist != null) options.dist = dist
      options.isSendDefaultPii = false
      options.maxBreadcrumbs = 0
      options.isEnableAutoSessionTracking = false
      options.isSendClientReports = false
      options.isAttachScreenshot = false
      options.isAttachViewHierarchy = false
      options.isAttachThreads = false
      options.isEnableActivityLifecycleBreadcrumbs = false
      options.isEnableAppComponentBreadcrumbs = false
      options.isEnableSystemEventBreadcrumbs = false
      options.isEnableNetworkEventBreadcrumbs = false
      options.isEnableUserInteractionBreadcrumbs = false
      options.isEnableAppLifecycleBreadcrumbs = false
      options.sessionReplay.sessionSampleRate = null
      options.sessionReplay.onErrorSampleRate = null
      // React Native rethrows JS errors as JavascriptException. The JS SDK reports those.
      options.addIgnoredExceptionForType(JavascriptException::class.java)
      options.setBeforeBreadcrumb { _, _ -> null }
      options.setBeforeSend { event, _ -> CrashScrub.event(event) }
      options.setDiagnosticLevel(SentryLevel.ERROR)
    }
  }

  private fun versionCode(context: Context): String? =
    try {
      val info = context.packageManager.getPackageInfo(context.packageName, 0)
      val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode else {
        @Suppress("DEPRECATION")
        info.versionCode.toLong()
      }
      code.toString()
    } catch (_: Exception) {
      null
    }
}
