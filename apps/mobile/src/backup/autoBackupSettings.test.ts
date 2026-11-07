import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const calls: string[] = []
  return {
    calls,
    storage: new Map<string, string>(),
    registered: null as null | { minimumInterval?: number },
    passphrase: null as string | null,
    registerFails: false,
    restoring: false,
    clearFails: false,
  }
})

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => mocks.storage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      mocks.calls.push('state')
      mocks.storage.set(key, value)
    },
  },
}))
vi.mock('../db/client', () => ({ isRestoring: () => mocks.restoring }))
vi.mock('expo-task-manager', () => ({
  isTaskRegisteredAsync: async () => mocks.registered !== null,
  getTaskOptionsAsync: async () => mocks.registered,
}))
vi.mock('expo-background-task', () => ({
  registerTaskAsync: async (_name: string, options: { minimumInterval?: number }) => {
    if (mocks.registerFails) throw new Error('register failed')
    mocks.calls.push(`register:${options.minimumInterval}`)
    mocks.registered ??= options
  },
  unregisterTaskAsync: async () => {
    mocks.calls.push('unregister')
    mocks.registered = null
  },
}))
vi.mock('./passphraseStoreDevice', () => ({
  passphraseStore: {
    save: async (value: string) => {
      mocks.calls.push('save')
      mocks.passphrase = value
    },
    has: async () => mocks.passphrase !== null,
    clear: async () => {
      if (mocks.clearFails) throw new Error('locked')
      mocks.calls.push('clear')
      mocks.passphrase = null
    },
  },
}))

const {
  setBackupEncryption,
  setBackupFrequency,
  setBackupLocation,
  stopScheduledBackups,
  BackupInProgressError,
} = await import('./autoBackupSettings')
const { loadAutoBackupState, updateAutoBackupState } = await import('./autoBackupStore')
const { backupLock } = await import('./autoBackup')

beforeEach(() => {
  mocks.calls.length = 0
  mocks.storage.clear()
  mocks.registered = null
  mocks.passphrase = null
  mocks.registerFails = false
  mocks.clearFails = false
  mocks.restoring = false
})

describe('setBackupFrequency', () => {
  it('registers the daily task, then re-registers when the interval changes', async () => {
    await setBackupFrequency('daily')
    expect((await loadAutoBackupState()).frequency).toBe('daily')
    expect(mocks.registered).toEqual({ minimumInterval: 1440 })
    mocks.calls.length = 0
    await setBackupFrequency('weekly')
    expect(mocks.calls).toEqual(['unregister', 'register:10080', 'state'])
    await setBackupFrequency('off')
    expect(mocks.registered).toBeNull()
  })

  it('keeps the old setting when the task cannot be registered', async () => {
    mocks.registerFails = true
    await expect(setBackupFrequency('daily')).rejects.toThrow('register failed')
    expect((await loadAutoBackupState()).frequency).toBe('off')
  })

  it('does not turn the schedule back on when a restore started meanwhile', async () => {
    mocks.restoring = true
    await setBackupFrequency('daily')
    expect((await loadAutoBackupState()).frequency).toBe('off')
    expect(mocks.registered).toBeNull()
  })

  it('keeps unrelated errors showing', async () => {
    await updateAutoBackupState({ lastError: 'sign-in' })
    await setBackupEncryption('correct horse battery')
    expect((await loadAutoBackupState()).lastError).toBe('sign-in')
    await updateAutoBackupState({ lastError: 'no-passphrase' })
    await setBackupEncryption('correct horse battery')
    expect((await loadAutoBackupState()).lastError).toBeNull()
  })

  it('does not need encryption', async () => {
    await setBackupFrequency('daily')
    expect(mocks.passphrase).toBeNull()
  })
})

describe('setBackupEncryption', () => {
  it('saves the passphrase only in secure storage and turns encryption on', async () => {
    await setBackupEncryption('correct horse battery')
    expect(mocks.passphrase).toBe('correct horse battery')
    expect((await loadAutoBackupState()).encrypt).toBe(true)
    expect([...mocks.storage.values()].join()).not.toContain('correct horse battery')
  })

  it('deletes the passphrase before turning encryption off', async () => {
    await setBackupEncryption('correct horse battery')
    mocks.calls.length = 0
    await setBackupEncryption(null)
    expect(mocks.calls).toEqual(['clear', 'state'])
    expect(mocks.passphrase).toBeNull()
    expect((await loadAutoBackupState()).encrypt).toBe(false)
  })

  it('keeps encryption on when the passphrase cannot be deleted', async () => {
    await setBackupEncryption('correct horse battery')
    mocks.clearFails = true
    await expect(setBackupEncryption(null)).rejects.toThrow('locked')
    expect((await loadAutoBackupState()).encrypt).toBe(true)
  })
})

describe('settings while a backup runs', () => {
  it('refuses every change until the backup finishes', async () => {
    const release = Promise.withResolvers<void>()
    const running = backupLock.run(() => release.promise)
    await expect(setBackupEncryption('correct horse battery')).rejects.toBeInstanceOf(
      BackupInProgressError,
    )
    await expect(setBackupFrequency('daily')).rejects.toBeInstanceOf(BackupInProgressError)
    await expect(
      setBackupLocation('local', { uri: 'content://tree/x', name: 'x' }),
    ).rejects.toBeInstanceOf(BackupInProgressError)
    await expect(stopScheduledBackups('disconnect')).rejects.toBeInstanceOf(BackupInProgressError)
    expect(mocks.passphrase).toBeNull()
    expect(mocks.calls).toEqual([])
    release.resolve()
    await running
  })
})

describe('setBackupLocation', () => {
  it('stores the folder with the location and keeps it when switching back to Drive', async () => {
    await setBackupLocation('local', { uri: 'content://tree/x', name: 'x' })
    expect(await loadAutoBackupState()).toMatchObject({
      location: 'local',
      localFolder: { uri: 'content://tree/x', name: 'x' },
    })
    await setBackupLocation('drive')
    expect(await loadAutoBackupState()).toMatchObject({
      location: 'drive',
      localFolder: { uri: 'content://tree/x', name: 'x' },
    })
  })
})

describe('stopScheduledBackups', () => {
  it('turns the schedule off but keeps encryption and its passphrase', async () => {
    await setBackupEncryption('correct horse battery')
    await setBackupFrequency('daily')
    await stopScheduledBackups('restore')
    expect(await loadAutoBackupState()).toMatchObject({
      frequency: 'off',
      encrypt: true,
      turnedOffByRestore: true,
    })
    expect(mocks.passphrase).toBe('correct horse battery')
    expect(mocks.registered).toBeNull()
  })

  it('flags a restore only when it actually turned scheduled backups off', async () => {
    await stopScheduledBackups('restore')
    expect((await loadAutoBackupState()).turnedOffByRestore).toBe(false)
  })

  it('runs during a restore even while the backup lock is held', async () => {
    await setBackupFrequency('daily')
    const release = Promise.withResolvers<void>()
    const running = backupLock.run(() => release.promise)
    await stopScheduledBackups('restore')
    expect((await loadAutoBackupState()).frequency).toBe('off')
    release.resolve()
    await running
  })

  it("forgets the disconnected account's backup history", async () => {
    await setBackupFrequency('daily')
    await updateAutoBackupState({
      lastSuccessAt: '2026-10-20T10:00:00.000Z',
      lastAttemptAt: '2026-10-20T10:00:00.000Z',
    })
    await stopScheduledBackups('disconnect')
    expect(await loadAutoBackupState()).toMatchObject({
      frequency: 'off',
      lastSuccessAt: null,
      lastAttemptAt: null,
    })
  })
})
