import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_AUTO_BACKUP_STATE, type AutoBackupState } from './autoBackup'

const mocks = vi.hoisted(() => ({
  state: null as unknown as AutoBackupState,
  states: [] as AutoBackupState[],
  toFolder: vi.fn(),
  toDrive: vi.fn(),
  saveLastBackup: vi.fn(),
}))

vi.mock('react-native', () => ({ AppState: { currentState: 'active', addEventListener: vi.fn() } }))
vi.mock('expo-background-task', () => ({ BackgroundTaskResult: { Success: 1, Failed: 2 } }))
vi.mock('expo-task-manager', () => ({ defineTask: vi.fn() }))
vi.mock('../db/client', () => ({
  isMigrating: () => false,
  isRestoring: () => false,
  trackDbWork: <T>(fn: () => Promise<T>) => fn(),
}))
vi.mock('./autoBackupSettings', () => ({
  AUTO_BACKUP_TASK: 'finpal-auto-backup',
  syncAutoBackupTask: vi.fn(),
}))
vi.mock('./autoBackupStore', () => ({
  loadAutoBackupState: async () => mocks.states.shift() ?? mocks.state,
  updateAutoBackupState: vi.fn(),
}))
vi.mock('./passphraseStoreDevice', () => ({
  passphraseStore: { read: async () => 'a private backup passphrase' },
}))
vi.mock('./lastBackup', () => ({ saveLastBackup: mocks.saveLastBackup }))
vi.mock('./device', () => ({ backupToFolder: mocks.toFolder }))
vi.mock('./driveDevice', () => ({ backupToDrive: mocks.toDrive }))

const { runAutoBackupNow } = await import('./autoBackupDevice')
const folder = { uri: 'content://tree/Download', name: 'Download' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.states = []
  mocks.state = { ...DEFAULT_AUTO_BACKUP_STATE, frequency: 'daily', encrypt: true }
})

describe('runAutoBackupNow', () => {
  it('writes to the chosen folder and records a file backup', async () => {
    mocks.state = { ...mocks.state, location: 'local', localFolder: folder }
    const onProgress = vi.fn()
    expect((await runAutoBackupNow('manual', onProgress)).outcome).toBe('success')
    expect(mocks.toFolder).toHaveBeenCalledWith(
      folder,
      expect.objectContaining({ passphrase: 'a private backup passphrase', onProgress }),
    )
    expect(mocks.toDrive).not.toHaveBeenCalled()
    expect(mocks.saveLastBackup).toHaveBeenCalledWith(
      expect.objectContaining({ destination: 'file' }),
    )
  })

  it.each([
    ['manual', false],
    ['background', true],
  ] as const)('uploads to Drive on %s with unattended=%s', async (trigger, unattended) => {
    mocks.state = { ...mocks.state, lastSuccessAt: null }
    expect((await runAutoBackupNow(trigger)).outcome).toBe('success')
    expect(mocks.toDrive).toHaveBeenCalledWith(expect.objectContaining({ unattended }))
    expect(mocks.saveLastBackup).toHaveBeenCalledWith(
      expect.objectContaining({ destination: 'drive' }),
    )
  })

  it('passes no passphrase when encryption is off', async () => {
    mocks.state = { ...mocks.state, encrypt: false }
    await runAutoBackupNow('manual')
    expect(mocks.toDrive).toHaveBeenCalledWith(expect.objectContaining({ passphrase: undefined }))
  })

  it('stops a scheduled run turned off before upload, but not Back up now', async () => {
    mocks.toDrive.mockImplementation(async (options: { beforeUpload: () => Promise<void> }) => {
      mocks.state = { ...mocks.state, frequency: 'off' }
      await options.beforeUpload()
    })
    await expect(runAutoBackupNow('background')).resolves.toEqual({
      outcome: 'skipped',
      reason: 'off',
    })
    mocks.state = { ...mocks.state, frequency: 'daily' }
    expect((await runAutoBackupNow('manual')).outcome).toBe('success')
  })
})
