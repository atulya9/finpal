import {
  appendDebugEntry,
  debugEntryFromError,
  emptyDebugLog,
  type DebugEntry,
  type DebugLevel,
  type DebugLogFile,
  type DebugWhere,
} from './log'

export type DebugLogDeps = {
  read: () => DebugLogFile
  write: (file: DebugLogFile) => void
  remove: () => void
  now: () => Date
  /** Returns an uninstall function. Must call through to the previous reporter. */
  installHandler: (onException: (error: unknown, isFatal: boolean) => void) => () => void
  /** Production-only rejections. Dev rejections already reach installHandler. */
  installRejections: (onUnhandled: (error: unknown) => void) => () => void
  /**
   * Called for a new entry and for each unsent entry loaded at boot.
   * Return true when the sender already accepted it, so the caller can
   * persist `sent` in the same write. Must not throw.
   */
  onRecord?: (entry: DebugEntry, source?: unknown) => boolean | void
  /** Called when the log is turned off, before the file is deleted. */
  onStop?: () => void
}

export type DebugLog = {
  boot: () => void
  setEnabled: (enabled: boolean) => void
  recordError: (error: unknown, where: DebugWhere, level?: DebugLevel) => void
  snapshot: () => DebugLogFile
  /** Marks one entry as delivered and writes the file. Ignores entries no longer in the log. */
  acknowledge: (entry: DebugEntry) => void
}

export function createDebugLog(deps: DebugLogDeps): DebugLog {
  let state: DebugLogFile = emptyDebugLog()
  let uninstallHandler: (() => void) | null = null
  let uninstallRejections: (() => void) | null = null
  let writing = false
  let ackQueued = false

  function persist() {
    deps.write(state)
  }

  /** True when the sender accepted the entry before this returned. */
  function handed(entry: DebugEntry, source?: unknown): boolean {
    try {
      return deps.onRecord?.(entry, source) === true
    } catch {
      // A failed report stays unsent. The local entry remains.
      return false
    }
  }

  function record(error: unknown, level: DebugLevel, where: DebugWhere) {
    if (!state.enabled || writing) return
    writing = true
    let entry: DebugEntry | null = null
    try {
      const next = debugEntryFromError(error, level, where, deps.now())
      state = appendDebugEntry(state, next)
      entry = next
    } catch {
      entry = null
    } finally {
      writing = false
    }
    if (!entry) return
    // Mark before the only write. A later "sent" write, and a flush that
    // times out, were sending the same error twice.
    if (handed(entry, error)) entry.sent = true
    try {
      persist()
    } catch {
      // The in-memory entry remains when only the write failed.
    }
  }

  function ensureHooks() {
    if (uninstallHandler) return
    try {
      uninstallHandler = deps.installHandler((error, isFatal) => {
        record(error, isFatal ? 'fatal' : 'error', 'js')
      })
    } catch {
      uninstallHandler = null
    }
    try {
      uninstallRejections = deps.installRejections((error) => {
        record(error, 'error', 'rejection')
      })
    } catch {
      uninstallRejections = null
    }
  }

  function dropHooks() {
    uninstallHandler?.()
    uninstallRejections?.()
    uninstallHandler = null
    uninstallRejections = null
  }

  return {
    boot() {
      try {
        state = deps.read()
      } catch {
        state = emptyDebugLog()
      }
      if (!state.enabled) return
      ensureHooks()
      let accepted = false
      for (const entry of state.entries) {
        if (entry.sent === true) continue
        if (!handed(entry)) continue
        entry.sent = true
        accepted = true
      }
      if (!accepted) return
      try {
        persist()
      } catch {
        // Already accepted. Leave `sent` set so the next save does not
        // look unsent and get delivered again.
      }
    },
    setEnabled(enabled) {
      if (!enabled) {
        try {
          deps.onStop?.()
        } catch {
          // Turning the log off still clears it when the reporter fails.
        }
        state = emptyDebugLog()
        dropHooks()
        try {
          deps.remove()
        } catch {
          try {
            persist()
          } catch {
            // Already off in memory.
          }
        }
        return
      }
      state = state.enabled ? { ...state, enabled: true } : { enabled: true, entries: [] }
      try {
        persist()
      } catch {
        // Stay on in memory so this session can still record.
      }
      ensureHooks()
    },
    recordError(error, where, level = 'error') {
      record(error, level, where)
    },
    snapshot() {
      return { enabled: state.enabled, entries: [...state.entries] }
    },
    acknowledge(entry) {
      if (!state.enabled || entry.sent === true || !state.entries.includes(entry)) return
      entry.sent = true
      if (ackQueued) return
      ackQueued = true
      queueMicrotask(() => {
        ackQueued = false
        // Opt-out already deleted the file. Writing here would create it again.
        if (!state.enabled) return
        try {
          persist()
        } catch {
          // Already accepted. Keep `sent` so a later save is not replayed.
        }
      })
    },
  }
}
