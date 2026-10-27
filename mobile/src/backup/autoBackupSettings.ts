import * as BackgroundTask from 'expo-background-task'
import * as TaskManager from 'expo-task-manager'
import {
  backgroundMinimumIntervalMinutes,
  backupLock,
  type AutoBackupErrorCode,
  type AutoBackupFrequency,
  type BackupFolder,
  type BackupLocation,
} from './autoBackup'
import { isRestoring } from '../db/client'
import { loadAutoBackupState, updateAutoBackupState } from './autoBackupStore'
import { passphraseStore } from './passphraseStoreDevice'

export const AUTO_BACKUP_TASK = 'finpal-auto-backup'
let taskSync: Promise<void> = Promise.resolve()

/** A backup is running; settings stay as they were. */
export class BackupInProgressError extends Error {
  constructor() {
    super('A backup is running.')
    this.name = 'BackupInProgressError'
  }
}

/** Rejects when the background task can't be (un)registered. */
export function syncAutoBackupTask(frequency: AutoBackupFrequency): Promise<void> {
  const run = taskSync.then(async () => {
    const minimumInterval = backgroundMinimumIntervalMinutes(frequency)
    const registered = await TaskManager.isTaskRegisteredAsync(AUTO_BACKUP_TASK)
    if (minimumInterval === null) {
      if (registered) await BackgroundTask.unregisterTaskAsync(AUTO_BACKUP_TASK)
      return
    }
    if (registered) {
      const options =
        await TaskManager.getTaskOptionsAsync<BackgroundTask.BackgroundTaskOptions>(
          AUTO_BACKUP_TASK,
        )
      // Expo ignores registration options until an existing task is unregistered.
      if (options.minimumInterval !== minimumInterval)
        await BackgroundTask.unregisterTaskAsync(AUTO_BACKUP_TASK)
    }
    await BackgroundTask.registerTaskAsync(AUTO_BACKUP_TASK, { minimumInterval })
  })
  taskSync = run.catch(() => {})
  return run
}

/** Clear the last error only if this change fixes it; leave unrelated problems showing. */
async function clearedError(fixes: AutoBackupErrorCode[]): Promise<{ lastError?: null }> {
  const { lastError } = await loadAutoBackupState()
  return lastError && fixes.includes(lastError) ? { lastError: null } : {}
}

/** Settings change only while no backup runs, so a run never mixes old and new settings. */
async function whileIdle(fn: () => Promise<void>): Promise<void> {
  const result = await backupLock.run(fn)
  if (!result.ran) throw new BackupInProgressError()
}

export function setBackupFrequency(frequency: AutoBackupFrequency): Promise<void> {
  return whileIdle(async () => {
    try {
      await syncAutoBackupTask(frequency)
    } catch (error) {
      // Leave the setting unchanged rather than claim a schedule that doesn't exist.
      await syncAutoBackupTask((await loadAutoBackupState()).frequency).catch(() => {})
      throw error
    }
    // A restore that started meanwhile turned the schedule off; don't turn it back on.
    if (isRestoring()) {
      await syncAutoBackupTask('off').catch(() => {})
      return
    }
    await updateAutoBackupState({
      frequency,
      turnedOffByRestore: false,
      ...(frequency === 'off' ? { lastError: null } : {}),
    })
  })
}

export function setBackupLocation(
  location: BackupLocation,
  localFolder?: BackupFolder,
): Promise<void> {
  return whileIdle(async () =>
    updateAutoBackupState({
      location,
      ...(localFolder ? { localFolder } : {}),
      // Moving to (or re-picking) a location fixes errors that belonged to the old one.
      ...(await clearedError(['folder', 'sign-in', 'offline', 'storage-full'])),
    }),
  )
}

/** A passphrase turns encryption on (or changes it); null turns it off and deletes the passphrase. */
export function setBackupEncryption(passphrase: string | null): Promise<void> {
  return whileIdle(async () => {
    if (passphrase === null) {
      // Delete first: if that fails, encryption stays on and the error reaches the user.
      await passphraseStore.clear()
      await updateAutoBackupState({ encrypt: false, ...(await clearedError(['no-passphrase'])) })
    } else {
      await passphraseStore.save(passphrase)
      await updateAutoBackupState({ encrypt: true, ...(await clearedError(['no-passphrase'])) })
    }
  })
}

/**
 * Restore and Drive disconnect stop the schedule. Encryption and its passphrase stay, so the
 * next backup is never silently unencrypted. Restore can't wait for the lock; the job checks
 * `isRestoring` itself.
 */
export async function stopScheduledBackups(reason: 'disconnect' | 'restore'): Promise<void> {
  const stop = async () => {
    // Only a restore that actually stopped scheduled backups should say so.
    const wasOn = reason === 'restore' && (await loadAutoBackupState()).frequency !== 'off'
    try {
      await updateAutoBackupState({
        frequency: 'off',
        turnedOffByRestore: wasOn,
        lastError: null,
        // History belongs to the disconnected account; a new one starts fresh.
        ...(reason === 'disconnect' ? { lastSuccessAt: null, lastAttemptAt: null } : {}),
      })
    } finally {
      await syncAutoBackupTask('off').catch(() => {})
    }
  }
  if (reason === 'restore') await stop()
  else await whileIdle(stop)
}
