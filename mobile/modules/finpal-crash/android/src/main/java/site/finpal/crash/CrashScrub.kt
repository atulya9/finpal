package site.finpal.crash

import io.sentry.SentryEvent
import io.sentry.protocol.App
import io.sentry.protocol.Contexts
import io.sentry.protocol.Device
import io.sentry.protocol.OperatingSystem

/**
 * Native counterpart of scrubReportEvent in src/debug/report.ts. Keeps what a crash needs for
 * triage (stack, release, app version, device model, OS) and drops anything that identifies
 * the phone or its owner: the install id, permissions, memory, storage, battery, locale,
 * time zone, network state, breadcrumbs, request, and extras.
 */
object CrashScrub {
  fun event(event: SentryEvent): SentryEvent {
    event.user = null
    event.serverName = null
    event.request = null
    event.breadcrumbs = null
    event.extras = null
    event.message?.let { message ->
      message.formatted = message.formatted?.let(::text)
      message.message = message.message?.let(::text)
      message.params = null
    }
    event.exceptions?.forEach { exception -> exception.value = exception.value?.let(::text) }
    event.contexts.let { contexts ->
      val app = contexts.app
      val device = contexts.device
      val os = contexts.operatingSystem
      val trace = contexts.trace
      for (key in contexts.keys().toList()) contexts.remove(key)
      app?.let { contexts.setApp(app(it)) }
      device?.let { contexts.setDevice(device(it)) }
      os?.let { contexts.setOperatingSystem(os(it)) }
      trace?.let { contexts.setTrace(it) }
    }
    return event
  }

  private fun app(source: App) = App().apply {
    appIdentifier = source.appIdentifier
    appName = source.appName
    appVersion = source.appVersion
    appBuild = source.appBuild
    inForeground = source.inForeground
  }

  private fun device(source: Device) = Device().apply {
    family = source.family
    model = source.model
    modelId = source.modelId
    brand = source.brand
    manufacturer = source.manufacturer
    archs = source.archs
    isSimulator = source.isSimulator
    orientation = source.orientation
    isLowMemory = source.isLowMemory
  }

  private fun os(source: OperatingSystem) = OperatingSystem().apply {
    name = source.name
    version = source.version
    build = source.build
    isRooted = source.isRooted
  }

  private val URL = Regex("""https?://\S+""", RegexOption.IGNORE_CASE)
  private val PATH = Regex("""(?:file://)?(?:[/\\][\w.+@~-]+){2,}""")
  private val EMAIL = Regex("""\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b""")
  private val VPA = Regex("""\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\b""")
  private val AMOUNT = Regex("""(?:₹|Rs\.?|INR)\s*-?\d[\d,]*(?:\.\d+)?""", RegexOption.IGNORE_CASE)
  private val DECIMAL = Regex("""\b\d+\.\d+\b""")
  private val QUOTED_DOUBLE = Regex(""""[^"]*"""")
  private val QUOTED_SINGLE = Regex("""'[^']*'""")
  private val DIGITS = Regex("""\d{3,}""")

  /** A smaller version of scrubDebugText: native messages have no bank text or app frames. */
  fun text(raw: String): String =
    raw.take(2000)
      .replace(URL, "[url]")
      .replace(PATH, "[path]")
      .replace(EMAIL, "[email]")
      .replace(VPA, "[vpa]")
      .replace(AMOUNT, "[amount]")
      .replace(DECIMAL, "[amount]")
      .replace(QUOTED_DOUBLE, "\"[text]\"")
      .replace(QUOTED_SINGLE, "'[text]'")
      .replace(DIGITS, "[n]")
}
