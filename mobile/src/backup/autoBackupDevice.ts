import { AppState } from 'react-native'
import * as BackgroundTask from 'expo-background-task'
import * as TaskManager from 'expo-task-manager'
import { isMigrating, isRestoring, trackDbWork } from '../db/client'
import {
  AutoBackupCancelledError,
  backupLock,
  runAutoBackup,
  type AutoBackupResult,
  type AutoBackupTrigger,
} from './autoBackup'
import { AUTO_BACKUP_TASK, syncAutoBackupTask } from './autoBackupSettings'
import { loadAutoBackupState, updateAutoBackupState } from './autoBackupStore'
import { saveLastBackup } from './lastBackup'
import { passphraseStore } from './passphraseStoreDevice'

export {
  AUTO_BACKUP_TASK,
  BackupInProgressError,
  setBackupEncryption,
  setBackupFrequency,
  setBackupLocation,
  stopScheduledBackups,
  syncAutoBackupTask,
} from './autoBackupSettings'

// Android uses WorkManager: inexact and subject to Doze/battery limits. iOS uses
// BGTaskScheduler and may run rarely or never, so foreground catch-up is needed.
TaskManager.defineTask(AUTO_BACKUP_TASK, async () => {
  const result = await runAutoBackupNow('background')
  return result.outcome === 'failed'
    ? BackgroundTask.BackgroundTaskResult.Failed
    : BackgroundTask.BackgroundTaskResult.Success
})

export async function runAutoBackupNow(
  trigger: AutoBackupTrigger,
  onProgress?: (fraction: number) => void,
): Promise<AutoBackupResult> {
  let destination: 'drive' | 'file' = 'drive'
  const result = await runAutoBackup(
    {
      loadState: loadAutoBackupState,
      saveState: updateAutoBackupState,
      readPassphrase: () => passphraseStore.read(),
      isRestoring,
      isMigrating,
      trackDbWork,
      backup: async (passphrase, state, track) => {
        // A restore can turn the schedule off mid-run; a scheduled run then stops before writing.
        const stillWanted = async () => {
          if (trigger !== 'manual' && (await loadAutoBackupState()).frequency === 'off')
            throw new AutoBackupCancelledError()
        }
        if (state.location === 'local') {
          destination = 'file'
          const { backupToFolder } = await import('./device')
          await backupToFolder(state.localFolder, {
            passphrase,
            onProgress,
            trackBuild: track,
            beforeWrite: stillWanted,
          })
        } else {
          const { backupToDrive } = await import('./driveDevice')
          // Back up now may show Google's sign-in; scheduled runs never do.
          await backupToDrive({
            passphrase,
            onProgress,
            trackBuild: track,
            unattended: trigger !== 'manual',
            beforeUpload: stillWanted,
          })
        }
        // Record it before the status update, so screens refreshing on that update see it.
        await saveLastBackup({ at: new Date().toISOString(), destination })
      },
      lock: backupLock,
      now: () => new Date(),
    },
    { trigger },
  )
  return result
}

export function startAutoBackupCatchUp(): () => void {
  let active = true
  async function catchUp() {
    // An iOS background launch also mounts App; leave that run to the background task.
    if (!active || isRestoring() || AppState.currentState !== 'active') return
    try {
      const state = await loadAutoBackupState()
      if (!active || isRestoring()) return
      // iOS keeps Keychain items across reinstalls: never keep a passphrase while encryption is off.
      // Under the lock, so it can't delete a passphrase that is being saved right now.
      if (!state.encrypt) {
        await backupLock
          .run(async () => {
            if (!(await loadAutoBackupState()).encrypt) await passphraseStore.clear()
          })
          .catch(() => {})
      }
      await syncAutoBackupTask(state.frequency).catch(() => {})
      if (active && !isRestoring() && state.frequency !== 'off')
        await runAutoBackupNow('foreground')
    } catch {
      // Catch-up is best-effort; a later activation can retry.
    }
  }
  void catchUp()
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') void catchUp()
  })
  return () => {
    active = false
    subscription.remove()
  }
}
