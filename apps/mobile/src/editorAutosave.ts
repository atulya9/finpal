/** Saving state shown by the editor header. */
export type AutosaveState = { saving: boolean; saved: boolean; error: boolean }

export type AutosaveDeps<Row> = {
  /** Latest draft as a row, given the last saved row (for fallbacks); null when it cannot be written. */
  getCurrent: (lastSaved: Row) => Row | null
  hasChanges: (saved: Row, current: Row) => boolean
  save: (row: Row) => Promise<void>
  onState?: (state: AutosaveState) => void
}

/**
 * One writer, one latest draft. Writes never overlap; requests made while a write is
 * in flight coalesce into one more pass over the newest draft.
 */
export function createAutosaver<Row>(base: Row, deps: AutosaveDeps<Row>) {
  let lastSaved = base
  let hasSaved = false
  let dirty = false
  let requested = false
  let worker: Promise<boolean> | null = null
  let state: AutosaveState = { saving: false, saved: false, error: false }

  function emit(patch: Partial<AutosaveState>) {
    state = { ...state, ...patch }
    deps.onState?.(state)
  }

  function markSaved(row: Row) {
    lastSaved = row
    hasSaved = true
    const current = deps.getCurrent(row)
    if (!current || !deps.hasChanges(row, current)) dirty = false
    emit({ saved: true, error: false })
  }

  async function run(): Promise<boolean> {
    let ok = true
    try {
      while (requested) {
        requested = false
        if (!dirty) continue
        const row = deps.getCurrent(lastSaved)
        if (!row) {
          ok = false
          continue
        }
        if (!deps.hasChanges(lastSaved, row)) {
          dirty = false
          ok = true
          continue
        }
        emit({ saving: true })
        try {
          await deps.save(row)
          markSaved(row)
          ok = true
        } catch {
          // No retry loop: the next edit (or explicit flush) retries the latest draft.
          emit({ error: true })
          ok = false
        }
      }
      return ok && !dirty
    } finally {
      // Cleared synchronously at loop exit, so a later flush starts a new pass
      // instead of joining one that will never see its request.
      worker = null
      if (state.saving) emit({ saving: false })
    }
  }

  return {
    /** Resolves true when everything edited so far is on disk. */
    flush(): Promise<boolean> {
      requested = true
      if (worker) return worker
      // Start on a later tick: a pass with nothing to write finishes synchronously and
      // must not clear `worker` before it is assigned.
      const pass = Promise.resolve().then(run)
      worker = pass
      return pass
    },
    markDirty() {
      dirty = true
      if (state.saved) emit({ saved: false })
    },
    markSaved,
    /** Drop pending requests and wait for any write in flight. */
    async discard() {
      requested = false
      await worker
      dirty = false
    },
    reset(row: Row) {
      lastSaved = row
      hasSaved = false
      dirty = false
      emit({ saved: false, error: false })
    },
    setError(error: boolean) {
      emit({ error })
    },
    get hasSaved() {
      return hasSaved
    },
    get lastSaved() {
      return lastSaved
    },
  }
}

export type Autosaver<Row> = ReturnType<typeof createAutosaver<Row>>
