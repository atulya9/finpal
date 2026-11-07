import { describe, expect, it, vi } from 'vitest'
import {
  autoBackupErrorCode,
  autoBackupErrorMessage,
  autoBackupIntervalMs,
  backgroundMinimumIntervalMinutes,
  BackupFolderError,
  createBackupLock,
  DEFAULT_AUTO_BACKUP_STATE,
  isAutoBackupDue,
  MissingPassphraseError,
  parseAutoBackupState,
  runAutoBackup,
  shouldAttempt,
  type AutoBackupDeps,
  type AutoBackupState,
} from './autoBackup'
import { DriveError, type DriveErrorCode } from './drive'

const now = new Date('2026-10-20T12:00:00.000Z')
const DAY_MS = 86_400_000
const before = (ms: number) => new Date(now.getTime() - ms).toISOString()
const state = (patch: Partial<AutoBackupState> = {}): AutoBackupState => ({
  ...DEFAULT_AUTO_BACKUP_STATE,
  frequency: 'daily',
  encrypt: true,
  ...patch,
})

function setup(patch: Partial<AutoBackupDeps> = {}) {
  const deps: AutoBackupDeps = {
    loadState: vi.fn(async () => state()),
    saveState: vi.fn(async () => {}),
    readPassphrase: vi.fn(async () => 'a private backup passphrase'),
    isRestoring: vi.fn(() => false),
    isMigrating: vi.fn(() => false),
    trackDbWork: vi.fn(async (fn) => fn()),
    backup: vi.fn(
      async (
        _passphrase: string | undefined,
        _state: AutoBackupState,
        track: <T>(fn: () => Promise<T>) => Promise<T>,
      ) => {
        await track(async () => {})
      },
    ),
    lock: createBackupLock(),
    now: () => now,
    ...patch,
  }
  return deps
}

describe('parseAutoBackupState', () => {
  it('uses defaults for missing or invalid fields without retaining unknown keys', () => {
    for (const raw of [
      undefined,
      null,
      [],
      'daily',
      42,
      {},
      {
        frequency: 'hourly',
        lastSuccessAt: 'yesterday',
        lastAttemptAt: 1,
        lastError: 'unknown',
        turnedOffByRestore: 'true',
        passphrase: 'not state',
      },
    ])
      expect(parseAutoBackupState(raw)).toEqual(DEFAULT_AUTO_BACKUP_STATE)
  })

  it('keeps valid fields independently of invalid fields', () => {
    expect(
      parseAutoBackupState({
        encrypt: true,
        frequency: 'weekly',
        lastSuccessAt: now.toISOString(),
        lastAttemptAt: 'bad',
        lastError: 'offline',
        turnedOffByRestore: true,
        unknown: 1,
      }),
    ).toEqual(
      state({
        frequency: 'weekly',
        lastSuccessAt: now.toISOString(),
        lastError: 'offline',
        turnedOffByRestore: true,
      }),
    )
    for (const frequency of ['off', 'daily', 'weekly'] as const) {
      expect(parseAutoBackupState(state({ frequency }))).toEqual(state({ frequency }))
    }
    for (const lastError of [
      'sign-in',
      'offline',
      'storage-full',
      'no-passphrase',
      'folder',
      'failed',
    ] as const) {
      expect(parseAutoBackupState({ lastError }).lastError).toBe(lastError)
    }
  })

  it('keeps location, folder and encryption, rejecting malformed folders', () => {
    const folder = {
      uri: 'content://com.android.externalstorage.documents/tree/primary%3ADownload',
      name: 'Download',
    }
    expect(
      parseAutoBackupState({ location: 'local', localFolder: folder, encrypt: true }),
    ).toMatchObject({
      location: 'local',
      localFolder: folder,
      encrypt: true,
    })
    for (const localFolder of [
      null,
      'content://x',
      { uri: '', name: 'a' },
      { uri: 'x'.repeat(2049), name: 'a' },
      { uri: 'content://x' },
    ]) {
      expect(parseAutoBackupState({ localFolder }).localFolder).toBeNull()
    }
    expect(parseAutoBackupState({ location: 'cloud', encrypt: 'yes' })).toMatchObject({
      location: 'drive',
      encrypt: false,
    })
  })

  it('treats an older record with a schedule on as encrypted', () => {
    expect(parseAutoBackupState({ frequency: 'daily' }).encrypt).toBe(true)
    expect(parseAutoBackupState({ frequency: 'off' }).encrypt).toBe(false)
    expect(parseAutoBackupState({ frequency: 'weekly', encrypt: false }).encrypt).toBe(false)
  })

  it('rejects non-ISO dates, invalid calendar days and wrong field types', () => {
    for (const at of [
      '',
      '2026-10-20',
      '10/20/2026',
      '2026-02-30T12:00:00.000Z',
      '2026-13-20T12:00:00.000Z',
      '2026-10-20T24:00:00Z',
      {},
      true,
    ]) {
      expect(
        parseAutoBackupState({ lastSuccessAt: at, lastAttemptAt: at }).lastSuccessAt,
      ).toBeNull()
      expect(
        parseAutoBackupState({ lastSuccessAt: at, lastAttemptAt: at }).lastAttemptAt,
      ).toBeNull()
    }
    for (const at of [now.toISOString(), '2026-10-20T12:00:00Z', '2026-10-20T17:30:00+05:30']) {
      expect(parseAutoBackupState({ lastSuccessAt: at }).lastSuccessAt).toBe(at)
    }
  })

  it('never throws on inaccessible properties', () => {
    const raw = Object.defineProperty({}, 'frequency', {
      get() {
        throw new Error('unreadable')
      },
    })
    expect(parseAutoBackupState(raw)).toEqual(DEFAULT_AUTO_BACKUP_STATE)
  })
})

describe('automatic backup timing', () => {
  it('provides daily/weekly intervals and no off interval', () => {
    expect(autoBackupIntervalMs('off')).toBe(Infinity)
    expect(autoBackupIntervalMs('daily')).toBe(DAY_MS)
    expect(autoBackupIntervalMs('weekly')).toBe(7 * DAY_MS)
    expect(backgroundMinimumIntervalMinutes('off')).toBeNull()
    expect(backgroundMinimumIntervalMinutes('daily')).toBe(1440)
    expect(backgroundMinimumIntervalMinutes('weekly')).toBe(10080)
  })

  it('is never due when off and immediately due without a success', () => {
    expect(isAutoBackupDue(state({ frequency: 'off' }), now)).toBe(false)
    expect(isAutoBackupDue(state(), now)).toBe(true)
  })

  it('includes one twelfth slack and treats a future success as due', () => {
    for (const frequency of ['daily', 'weekly'] as const) {
      const dueAt = (autoBackupIntervalMs(frequency) * 11) / 12
      expect(isAutoBackupDue(state({ frequency, lastSuccessAt: before(dueAt - 1) }), now)).toBe(
        false,
      )
      expect(isAutoBackupDue(state({ frequency, lastSuccessAt: before(dueAt) }), now)).toBe(true)
      expect(isAutoBackupDue(state({ frequency, lastSuccessAt: before(-1) }), now)).toBe(true)
    }
  })

  it('throttles only a failed attempt newer than the success for 30 minutes', () => {
    for (const trigger of ['foreground', 'background'] as const) {
      const failed = state({
        lastError: 'offline',
        lastAttemptAt: before(1),
        lastSuccessAt: before(2 * DAY_MS),
      })
      expect(shouldAttempt(failed, now, trigger)).toBe(false)
      expect(
        shouldAttempt({ ...failed, lastAttemptAt: before(30 * 60_000 - 1) }, now, trigger),
      ).toBe(false)
      expect(shouldAttempt({ ...failed, lastAttemptAt: before(30 * 60_000) }, now, trigger)).toBe(
        true,
      )
      expect(shouldAttempt({ ...failed, lastSuccessAt: null }, now, trigger)).toBe(false)
      expect(shouldAttempt({ ...failed, lastAttemptAt: before(3 * DAY_MS) }, now, trigger)).toBe(
        true,
      )
      expect(shouldAttempt({ ...failed, lastError: null }, now, trigger)).toBe(true)
    }
  })

  it('manual bypasses due, throttling and the schedule being off', () => {
    expect(shouldAttempt(state({ lastSuccessAt: now.toISOString() }), now, 'manual')).toBe(true)
    expect(
      shouldAttempt(
        state({ lastError: 'offline', lastAttemptAt: now.toISOString() }),
        now,
        'manual',
      ),
    ).toBe(true)
    expect(shouldAttempt(state({ frequency: 'off' }), now, 'manual')).toBe(true)
    expect(shouldAttempt(state({ frequency: 'off' }), now, 'foreground')).toBe(false)
  })
})

describe('automatic backup errors', () => {
  it.each<[DriveErrorCode, string]>([
    ['auth-required', 'sign-in'],
    ['insufficient-scope', 'sign-in'],
    ['play-services', 'sign-in'],
    ['offline', 'offline'],
    ['storage-full', 'storage-full'],
    ['rate-limited', 'failed'],
    ['not-found', 'failed'],
    ['too-large', 'failed'],
    ['server', 'failed'],
  ])('maps DriveError %s to %s', (code, expected) => {
    expect(autoBackupErrorCode(new DriveError(code, 'not returned'))).toBe(expected)
  })

  it('maps missing passphrases and unknown failures without exposing error details', () => {
    expect(autoBackupErrorCode(new MissingPassphraseError())).toBe('no-passphrase')
    expect(autoBackupErrorCode(new BackupFolderError())).toBe('folder')
    expect(autoBackupErrorMessage('folder')).toBe(
      "Couldn't back up: choose your backup folder again",
    )
    for (const error of [
      new Error('private details'),
      null,
      'offline',
      { code: 'auth-required' },
    ]) {
      expect(autoBackupErrorCode(error)).toBe('failed')
    }
    expect(autoBackupErrorMessage('sign-in')).toBe(
      "Couldn't back up: sign in to Google Drive again",
    )
    expect(autoBackupErrorMessage('offline')).toBe("Couldn't back up: no internet")
    expect(autoBackupErrorMessage('storage-full')).toBe("Couldn't back up: Drive is full")
    expect(autoBackupErrorMessage('no-passphrase')).toBe(
      "Couldn't back up: set your backup passphrase again",
    )
    expect(autoBackupErrorMessage('failed')).toBe("Couldn't back up. Finpal will try again.")
  })
})

describe('runAutoBackup', () => {
  it.each(['off', 'restoring', 'migrating', 'not-due'] as const)(
    'skips %s without writing state or backing up',
    async (reason) => {
      const deps = setup({
        loadState: async () =>
          state({
            frequency: reason === 'off' ? 'off' : 'daily',
            lastSuccessAt: reason === 'not-due' ? now.toISOString() : null,
          }),
        isRestoring: () => reason === 'restoring',
        isMigrating: () => reason === 'migrating',
      })
      expect(await runAutoBackup(deps, { trigger: 'background', now })).toEqual({
        outcome: 'skipped',
        reason: reason === 'restoring' || reason === 'migrating' ? 'busy' : reason,
      })
      expect(deps.saveState).not.toHaveBeenCalled()
      expect(deps.backup).not.toHaveBeenCalled()
      expect(deps.readPassphrase).not.toHaveBeenCalled()
    },
  )

  it('passes the passphrase only to backup and saves success at completion', async () => {
    const completed = new Date(now.getTime() + 60_000)
    const deps = setup({ now: () => completed })
    const result = await runAutoBackup(deps, { trigger: 'background', now })
    expect(result).toEqual({ outcome: 'success', at: completed.toISOString() })
    expect(deps.backup).toHaveBeenCalledWith(
      'a private backup passphrase',
      state(),
      expect.any(Function),
    )
    expect(deps.trackDbWork).toHaveBeenCalledOnce()
    expect(deps.saveState).toHaveBeenNthCalledWith(1, { lastAttemptAt: now.toISOString() })
    expect(deps.saveState).toHaveBeenNthCalledWith(2, {
      lastSuccessAt: completed.toISOString(),
      lastError: null,
    })
    expect(JSON.stringify([result, vi.mocked(deps.saveState).mock.calls])).not.toContain(
      'a private backup passphrase',
    )
  })

  it('uses the injected clock and allows a manual run that is not due', async () => {
    const deps = setup({ loadState: async () => state({ lastSuccessAt: now.toISOString() }) })
    expect(await runAutoBackup(deps, { trigger: 'manual' })).toEqual({
      outcome: 'success',
      at: now.toISOString(),
    })
  })

  it('backs up unencrypted without reading secure storage when encryption is off', async () => {
    const deps = setup({ loadState: async () => state({ encrypt: false, location: 'local' }) })
    expect(await runAutoBackup(deps, { trigger: 'background', now })).toEqual({
      outcome: 'success',
      at: now.toISOString(),
    })
    expect(deps.readPassphrase).not.toHaveBeenCalled()
    expect(deps.backup).toHaveBeenCalledWith(
      undefined,
      state({ encrypt: false, location: 'local' }),
      expect.any(Function),
    )
  })

  it('runs Back up now while the schedule is off', async () => {
    const deps = setup({ loadState: async () => state({ frequency: 'off' }) })
    expect(await runAutoBackup(deps, { trigger: 'manual', now })).toEqual({
      outcome: 'success',
      at: now.toISOString(),
    })
    expect(deps.backup).toHaveBeenCalledOnce()
  })

  it('reports a Back up now failure without leaving a lasting error', async () => {
    const deps = setup({
      backup: async () => {
        throw new DriveError('offline', 'network')
      },
    })
    expect(await runAutoBackup(deps, { trigger: 'manual', now })).toEqual({
      outcome: 'failed',
      code: 'offline',
    })
    expect(deps.saveState).not.toHaveBeenCalledWith(
      expect.objectContaining({ lastError: expect.anything() }),
    )
  })

  it('records a folder error', async () => {
    const deps = setup({
      backup: async () => {
        throw new BackupFolderError()
      },
    })
    expect(await runAutoBackup(deps, { trigger: 'background', now })).toEqual({
      outcome: 'failed',
      code: 'folder',
    })
    expect(deps.saveState).toHaveBeenLastCalledWith({ lastError: 'folder' })
  })

  it('does not write state or retry during the failure throttle', async () => {
    const deps = setup({
      loadState: async () => state({ lastError: 'offline', lastAttemptAt: before(1) }),
    })
    expect(await runAutoBackup(deps, { trigger: 'foreground' })).toEqual({
      outcome: 'skipped',
      reason: 'not-due',
    })
    expect(deps.saveState).not.toHaveBeenCalled()
    expect(deps.backup).not.toHaveBeenCalled()
  })

  it.each([null, ''])('records missing passphrase %s', async (passphrase) => {
    const deps = setup({ readPassphrase: async () => passphrase })
    expect(await runAutoBackup(deps, { trigger: 'foreground' })).toEqual({
      outcome: 'failed',
      code: 'no-passphrase',
    })
    expect(deps.backup).not.toHaveBeenCalled()
    expect(deps.saveState).toHaveBeenLastCalledWith({ lastError: 'no-passphrase' })
  })

  it.each([false, true])(
    'prevents concurrent jobs and releases the lock after failure=%s',
    async (fail) => {
      const pending = Promise.withResolvers<void>()
      const started = Promise.withResolvers<void>()
      const deps = setup({
        backup: vi.fn(() => {
          started.resolve()
          return pending.promise
        }),
      })
      const first = runAutoBackup(deps, { trigger: 'background' })
      await started.promise
      expect(deps.lock.isHeld()).toBe(true)
      expect(await runAutoBackup(deps, { trigger: 'manual' })).toEqual({
        outcome: 'skipped',
        reason: 'locked',
      })
      if (fail) pending.reject(new DriveError('offline', 'network'))
      else pending.resolve()
      expect(await first).toEqual(
        fail
          ? { outcome: 'failed', code: 'offline' }
          : { outcome: 'success', at: now.toISOString() },
      )
      expect(deps.lock.isHeld()).toBe(false)
      expect(deps.backup).toHaveBeenCalledOnce()
      expect(await deps.lock.run(async () => 42)).toEqual({ ran: true, value: 42 })
    },
  )

  it('shares the lock with manual Drive backups and releases it after throws', async () => {
    const deps = setup()
    await expect(
      deps.lock.run(async () => {
        expect(await runAutoBackup(deps, { trigger: 'background' })).toEqual({
          outcome: 'skipped',
          reason: 'locked',
        })
        throw new Error('manual failure')
      }),
    ).rejects.toThrow('manual failure')
    expect(deps.lock.isHeld()).toBe(false)
    expect(deps.saveState).not.toHaveBeenCalled()
  })

  it.each(['restore', 'migration'] as const)(
    'rechecks %s inside the lock before any state writes',
    async (busy) => {
      const check = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
      const deps = setup(busy === 'restore' ? { isRestoring: check } : { isMigrating: check })
      expect(await runAutoBackup(deps, { trigger: 'background' })).toEqual({
        outcome: 'skipped',
        reason: 'busy',
      })
      expect(deps.saveState).not.toHaveBeenCalled()
      expect(deps.backup).not.toHaveBeenCalled()
    },
  )

  it.each([false, true])(
    'does not record an error or success when restore begins during backup (failure=%s)',
    async (fail) => {
      let restoring = false
      const deps = setup({
        isRestoring: () => restoring,
        backup: async () => {
          restoring = true
          if (fail) throw new Error('restoring')
        },
      })
      expect(await runAutoBackup(deps, { trigger: 'background' })).toEqual({
        outcome: 'skipped',
        reason: 'busy',
      })
      expect(deps.saveState).toHaveBeenCalledExactlyOnceWith({ lastAttemptAt: now.toISOString() })
    },
  )

  it('does not start backup if restore begins while reading the passphrase', async () => {
    let restoring = false
    const deps = setup({
      isRestoring: () => restoring,
      readPassphrase: async () => {
        restoring = true
        return 'a private backup passphrase'
      },
    })
    expect(await runAutoBackup(deps, { trigger: 'background' })).toEqual({
      outcome: 'skipped',
      reason: 'busy',
    })
    expect(deps.backup).not.toHaveBeenCalled()
  })

  it('swallows failing state writes on both success and failure', async () => {
    const deps = setup({
      saveState: async () => {
        throw new Error('storage')
      },
    })
    expect(await runAutoBackup(deps, { trigger: 'foreground' })).toEqual({
      outcome: 'success',
      at: now.toISOString(),
    })
    deps.backup = async () => {
      throw new Error('private details')
    }
    expect(await runAutoBackup(deps, { trigger: 'foreground' })).toEqual({
      outcome: 'failed',
      code: 'failed',
    })
    expect(deps.lock.isHeld()).toBe(false)
  })

  it('does not throw when loading state or reading secure storage fails', async () => {
    for (const patch of [
      {
        loadState: async () => {
          throw new Error('storage')
        },
      },
      {
        readPassphrase: async () => {
          throw new Error('secure storage')
        },
      },
    ]) {
      const deps = setup(patch)
      expect(await runAutoBackup(deps, { trigger: 'foreground' })).toEqual({
        outcome: 'failed',
        code: 'failed',
      })
      expect(deps.backup).not.toHaveBeenCalled()
      expect(deps.lock.isHeld()).toBe(false)
    }
  })
})

describe('runAutoBackup when turned off before taking the lock', () => {
  it('does not back up on a schedule that was turned off while waiting', async () => {
    let calls = 0
    const deps = setup({
      loadState: vi.fn(async () => (calls++ === 0 ? state() : state({ frequency: 'off' }))),
    })
    await expect(runAutoBackup(deps, { trigger: 'background', now })).resolves.toEqual({
      outcome: 'skipped',
      reason: 'off',
    })
    expect(deps.backup).not.toHaveBeenCalled()
  })
})

describe('runAutoBackup cancelled before upload', () => {
  it('reports skipped/off without recording an error', async () => {
    const { AutoBackupCancelledError } = await import('./autoBackup')
    const deps = setup({
      backup: vi.fn(async () => {
        throw new AutoBackupCancelledError()
      }),
    })
    await expect(runAutoBackup(deps, { trigger: 'manual', now })).resolves.toEqual({
      outcome: 'skipped',
      reason: 'off',
    })
    expect(deps.saveState).not.toHaveBeenCalledWith(
      expect.objectContaining({ lastError: expect.anything() }),
    )
  })
})
