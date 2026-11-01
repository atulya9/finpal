import app from '../../app.json'
import { renderReportStack, scrubDebugText, type DebugEntry } from './log'

/**
 * Opt-in delivery for issue 110. Nothing is sent unless the user turns the
 * debug log on and this build was bundled with EXPO_PUBLIC_SENTRY_DSN.
 * There is no DSN, org, or project in the repo. Source maps are not uploaded.
 * The Sentry wizard is intentionally not part of setup.
 */

export type ReportSender = {
  init: (dsn: string) => void
  capture: (entry: DebugEntry, source?: unknown) => void
  close: () => Promise<void>
}

type ReportFrame = {
  filename?: string
  function?: string
  module?: string
  abs_path?: string
  lineno?: number
  colno?: number
}

type ReportException = {
  type?: string
  value?: string
  stacktrace?: { frames?: ReportFrame[] }
  mechanism?: { type?: string; handled?: boolean; data?: unknown }
}

export type ReportEvent = {
  message?: string
  breadcrumbs?: unknown
  user?: unknown
  request?: unknown
  extra?: unknown
  attachments?: unknown
  tags?: Record<string, unknown>
  logentry?: { message?: string; formatted?: string }
  exception?: { values?: ReportException[] }
}

let generation = 0
let session = 0
let senderPromise: Promise<ReportSender | null> | null = null
let readySender: ReportSender | null = null

export function debugReportDsn(): string | null {
  const value = process.env.EXPO_PUBLIC_SENTRY_DSN
  if (typeof value !== 'string') return null
  const dsn = value.trim()
  return dsn.length > 0 ? dsn : null
}

export function debugReportsConfigured(): boolean {
  return debugReportDsn() != null
}

function scrubFrameField(value: string | undefined): string | undefined {
  if (!value) return value
  const scrubbed = scrubDebugText(value)
  return scrubbed || undefined
}

/** Same scrubber as the on-device log. Drops breadcrumbs, user, request, and extra. */
export function scrubReportEvent<T extends ReportEvent>(event: T): T | null {
  try {
    const next: T = { ...event }
    delete next.breadcrumbs
    delete next.user
    delete next.request
    delete next.extra
    delete next.attachments
    if (typeof next.message === 'string') next.message = scrubDebugText(next.message)
    if (next.tags) {
      const tags: Record<string, string> = {}
      for (const [key, value] of Object.entries(next.tags)) {
        if (typeof value === 'string') tags[key] = scrubDebugText(value)
        else if (typeof value === 'number' || typeof value === 'boolean') tags[key] = String(value)
      }
      next.tags = tags
    }
    if (next.logentry) {
      next.logentry = {
        ...next.logentry,
        message:
          typeof next.logentry.message === 'string'
            ? scrubDebugText(next.logentry.message)
            : next.logentry.message,
        formatted:
          typeof next.logentry.formatted === 'string'
            ? scrubDebugText(next.logentry.formatted)
            : next.logentry.formatted,
      }
    }
    if (next.exception?.values) {
      next.exception = {
        ...next.exception,
        values: next.exception.values.map((value) => ({
          ...value,
          type: scrubFrameField(value.type),
          value: typeof value.value === 'string' ? scrubDebugText(value.value) : value.value,
          stacktrace: value.stacktrace?.frames
            ? {
                ...value.stacktrace,
                frames: value.stacktrace.frames.map((frame) => ({
                  ...frame,
                  // File, line, and column have to survive so the stack can be read.
                  function: scrubFrameField(frame.function),
                })),
              }
            : value.stacktrace,
          mechanism: value.mechanism
            ? { type: value.mechanism.type, handled: value.mechanism.handled }
            : value.mechanism,
        })),
      }
    }
    return next
  } catch {
    return null
  }
}

/** Test hook. Production uses the Sentry sender created on first opt-in. */
export function bindReportSender(next: ReportSender | null): void {
  generation += 1
  session += 1
  readySender = next
  senderPromise = Promise.resolve(next)
}

/**
 * Test hook. The sender stays unread until resolve, so a stop in between
 * must not capture.
 */
export function bindPendingReportSender(): { resolve: (sender: ReportSender) => void } {
  generation += 1
  session += 1
  readySender = null
  const opened = session
  let release!: (sender: ReportSender) => void
  const gate = new Promise<ReportSender>((resolve) => {
    release = resolve
  })
  let assigned!: Promise<ReportSender | null>
  assigned = gate.then((sender) => {
    if (senderPromise !== assigned || session !== opened) return null
    readySender = sender
    return sender
  })
  senderPromise = assigned
  return { resolve: release }
}

export function stopDebugReports(): void {
  const closing = session
  generation += 1
  readySender = null
  const pending = senderPromise
  senderPromise = null
  void pending
    ?.then((sender) => {
      if (!sender || closing !== session) return
      return sender.close()
    })
    .catch(() => {})
}

function openReports(): Promise<ReportSender | null> {
  if (senderPromise) return senderPromise
  const dsn = debugReportDsn()
  if (!dsn) {
    senderPromise = Promise.resolve(null)
    return senderPromise
  }
  session += 1
  const opened = session
  let assigned!: Promise<ReportSender | null>
  assigned = loadSentrySender()
    .then((sender) => {
      try {
        if (senderPromise !== assigned || session !== opened) return null
        sender.init(dsn)
        if (senderPromise !== assigned || session !== opened) {
          void sender.close().catch(() => {})
          return null
        }
        readySender = sender
        return sender
      } catch {
        return null
      }
    })
    .catch(() => null)
  senderPromise = assigned
  return assigned
}

export function syncDebugReporting(enabled: boolean): void {
  if (!enabled) {
    stopDebugReports()
    return
  }
  void openReports()
}

/**
 * Hands an entry to the sender. True means capture already happened (or the
 * entry was already sent) and the caller should persist `sent` itself.
 * False means delivery is still waiting; `onAccepted` runs later, once.
 * There is no per-event flush: a flush timeout used to leave the entry
 * unsent and the next launch sent it again.
 */
/**
 * The original error keeps the stack Sentry can parse. A replay from disk
 * has no original error, so the saved frames are rendered into a stack
 * Sentry can parse. The scrubbed stack text is not that stack.
 */
export function exceptionForReport(entry: DebugEntry, source: unknown): Error {
  if (source instanceof Error && source.stack) return source
  const error = new Error(entry.message || 'Unknown error')
  error.name = entry.name || 'Error'
  const rendered = renderReportStack(entry)
  if (rendered) error.stack = `${error.name}: ${error.message}\n${rendered}`
  return error
}

export function captureDebugEntry(
  entry: DebugEntry,
  onAccepted: (entry: DebugEntry) => void,
  source?: unknown,
): boolean {
  if (entry.sent === true) return true
  const gen = generation
  const sender = readySender
  if (sender) {
    try {
      if (gen !== generation) return false
      sender.capture(entry, source)
    } catch {
      return false
    }
    return gen === generation
  }
  void deliverLater(entry, onAccepted, gen, source)
  return false
}

async function deliverLater(
  entry: DebugEntry,
  onAccepted: (entry: DebugEntry) => void,
  gen: number,
  source?: unknown,
): Promise<void> {
  try {
    const loaded = await openReports()
    if (!loaded || gen !== generation || entry.sent === true) return
    loaded.capture(entry, source)
    if (gen !== generation) return
    onAccepted(entry)
  } catch {
    // Leave the entry unsent so the next launch can try again.
  }
}

const DROPPED_INTEGRATIONS = new Set(['Breadcrumbs', 'HttpContext', 'MobileReplay', 'Replay'])

export type FinpalCrashNative = {
  start: (dsn: string, release: string, environment: string) => void
}

/**
 * Android starts the native SDK in FinpalCrashModule, whose beforeSend scrubs native crashes
 * the way scrubReportEvent scrubs JS ones. Without that module (iOS), the JS SDK starts it.
 */
async function loadNativeCrash(): Promise<FinpalCrashNative | null> {
  const { Platform } = await import('react-native')
  if (Platform.OS !== 'android') return null
  const { requireOptionalNativeModule } = await import('expo')
  // A build without the module must not fall back to the unscrubbed native SDK.
  return (
    requireOptionalNativeModule<FinpalCrashNative>('FinpalCrash') ?? {
      start() {
        throw new Error('FinpalCrash is not in this build')
      },
    }
  )
}

/** 'js': the JS SDK starts the native one. 'module': already started. 'off': none. */
export function startNativeCrash(
  nativeCrash: FinpalCrashNative | null,
  dsn: string,
  release: string,
  environment: string,
): 'js' | 'module' | 'off' {
  if (!nativeCrash) return 'js'
  try {
    nativeCrash.start(dsn, release, environment)
    return 'module'
  } catch {
    return 'off'
  }
}

async function loadSentrySender(): Promise<ReportSender> {
  const sentry = await import('@sentry/react-native')
  const nativeCrash = await loadNativeCrash()
  return {
    init(dsn) {
      const release = `finpal@${app.expo.version}`
      const environment = typeof __DEV__ !== 'undefined' && __DEV__ ? 'development' : 'production'
      const native = startNativeCrash(nativeCrash, dsn, release, environment)
      const quiet = sentry.reactNativeErrorHandlersIntegration({
        onerror: false,
        onunhandledrejection: false,
        patchGlobalPromise: false,
      })
      const options: import('@sentry/react-native').ReactNativeOptions = {
        dsn,
        release,
        environment,
        // Android: FinpalCrashModule started the native SDK with its own scrubbing. If it could
        // not, native crashes stay off rather than going out unscrubbed.
        autoInitializeNativeSdk: native === 'js',
        enableNative: native !== 'off',
        sendDefaultPii: false,
        sendClientReports: false,
        attachScreenshot: false,
        attachViewHierarchy: false,
        attachThreads: false,
        enableCaptureFailedRequests: false,
        enableLogs: false,
        enableNativeNagger: false,
        enableAutoSessionTracking: false,
        enableAutoPerformanceTracing: false,
        enableAppStartTracking: false,
        enableNativeFramesTracking: false,
        enableStallTracking: false,
        enableAppHangTracking: false,
        enableWatchdogTerminationTracking: false,
        patchGlobalPromise: false,
        maxBreadcrumbs: 0,
        beforeBreadcrumb: () => null,
        beforeSend(event) {
          return scrubReportEvent(event)
        },
        integrations(existing) {
          return existing.flatMap((integration) => {
            if (integration.name === quiet.name) return [quiet]
            if (DROPPED_INTEGRATIONS.has(integration.name)) return []
            return [integration]
          })
        },
      }
      sentry.init(options)
    },
    capture(entry, source) {
      sentry.captureException(exceptionForReport(entry, source), {
        level: entry.level === 'fatal' ? 'fatal' : 'error',
        tags: { finpal_where: entry.where },
      })
    },
    async close() {
      await sentry.close()
    },
  }
}
