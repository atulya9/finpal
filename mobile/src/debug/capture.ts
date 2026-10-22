import { deleteDebugLogFile, readDebugLogFile, writeDebugLogFile } from './file'
import { wrapErrorUtils, wrapHandleException, type ExceptionsManagerLike } from './hooks'
import { createDebugLog, type DebugLog } from './session'
import type { DebugLevel, DebugLogFile, DebugWhere } from './log'
import {
  captureDebugEntry,
  debugReportsConfigured,
  stopDebugReports,
  syncDebugReporting,
} from './report'

/**
 * Debug log for issue 110. Off until Customize → Privacy turns it on.
 * While it is on and EXPO_PUBLIC_SENTRY_DSN is set, each new entry is sent.
 * Turning it off stops sending. System crashes before that opt-in are not recorded.
 */

export { debugReportsConfigured }

type RejectionOptions = {
  allRejections?: boolean
  onUnhandled?: (id: number, error: unknown) => void
  onHandled?: (id: number) => void
}

type RejectionTracker = (options: RejectionOptions) => void

function installExceptionsManager(
  onException: (error: unknown, isFatal: boolean) => void,
): (() => void) | null {
  try {
    const manager = (
      require('react-native/Libraries/Core/ExceptionsManager') as {
        default?: ExceptionsManagerLike
      }
    ).default
    if (!manager?.handleException) return null
    return wrapHandleException(manager, onException)
  } catch {
    return null
  }
}

function installErrorUtils(
  onException: (error: unknown, isFatal: boolean) => void,
): () => void {
  const utils = (globalThis as { ErrorUtils?: Parameters<typeof wrapErrorUtils>[0] }).ErrorUtils
  if (!utils?.getGlobalHandler || !utils.setGlobalHandler) return () => {}
  return wrapErrorUtils(utils, onException)
}

function devRejectionOptions(): RejectionOptions | null {
  if (typeof __DEV__ === 'undefined' || !__DEV__) return null
  try {
    const mod = require('react-native/Libraries/promiseRejectionTrackingOptions') as {
      default?: RejectionOptions
    }
    return mod.default ?? null
  } catch {
    return null
  }
}

function hermesTracker(): RejectionTracker | null {
  const hermes = (
    globalThis as { HermesInternal?: { enablePromiseRejectionTracker?: RejectionTracker } }
  ).HermesInternal
  return hermes?.enablePromiseRejectionTracker ?? null
}

function installRejectionCapture(onUnhandled: (error: unknown) => void): () => void {
  const forward = devRejectionOptions()
  const options: RejectionOptions = {
    allRejections: true,
    onUnhandled: (id, error) => {
      // In dev, forwarding reaches ExceptionsManager and the log records once there.
      if (!forward) onUnhandled(error)
      forward?.onUnhandled?.(id, error)
    },
    onHandled: (id) => {
      forward?.onHandled?.(id)
    },
  }
  const tracker = hermesTracker()
  if (tracker) {
    try {
      tracker(options)
    } catch {
      return () => {}
    }
    return () => {
      if (forward) tracker(forward)
      else tracker({ allRejections: true, onUnhandled: () => {} })
    }
  }
  try {
    const tracking = require('promise/setimmediate/rejection-tracking') as {
      enable: RejectionTracker
      disable: () => void
    }
    tracking.enable(options)
    return () => {
      if (forward) tracking.enable(forward)
      else tracking.disable()
    }
  } catch {
    return () => {}
  }
}

function installExceptionCapture(
  onException: (error: unknown, isFatal: boolean) => void,
): () => void {
  return installExceptionsManager(onException) ?? installErrorUtils(onException)
}

const log: DebugLog = createDebugLog({
  read: readDebugLogFile,
  write: writeDebugLogFile,
  remove: deleteDebugLogFile,
  now: () => new Date(),
  installHandler: installExceptionCapture,
  installRejections: installRejectionCapture,
  onRecord: (entry, source) => captureDebugEntry(entry, (saved) => log.acknowledge(saved), source),
  onStop: () => {
    stopDebugReports()
  },
})

export function bootDebugLog(): void {
  log.boot()
  syncDebugReporting(log.snapshot().enabled)
}

export function setDebugLogEnabled(enabled: boolean): void {
  log.setEnabled(enabled)
  syncDebugReporting(enabled)
}

export function recordDebugError(
  error: unknown,
  where: DebugWhere,
  level: DebugLevel = 'error',
): void {
  log.recordError(error, where, level)
}

export function debugLogSnapshot(): DebugLogFile {
  return log.snapshot()
}
