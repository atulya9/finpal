import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { usePreventRemove } from '@react-navigation/native'
import { Ionicons } from '@expo/vector-icons'
import {
  autoBackupErrorMessage,
  DEFAULT_AUTO_BACKUP_STATE,
  type AutoBackupFrequency,
  type BackupLocation,
} from '../backup/autoBackup'
import {
  BackupInProgressError,
  runAutoBackupNow,
  setBackupEncryption,
  setBackupFrequency,
  setBackupLocation,
  stopScheduledBackups,
} from '../backup/autoBackupDevice'
import {
  loadAutoBackupState,
  subscribeAutoBackupState,
  updateAutoBackupState,
} from '../backup/autoBackupStore'
import {
  cleanupOldBackupFiles,
  pickBackupFile,
  pickBackupFolder,
  previewBackup,
  restoreBackup,
  type PickedBackupFile,
} from '../backup/device'
import { DriveError, type DriveBackupFile } from '../backup/drive'
import {
  BackupError,
  MIN_PASSPHRASE_LENGTH,
  PRE_RELEASE_BACKUP_MESSAGE,
  isEncrypted,
  readBackupHeader,
} from '../backup/format'
import type { DriveAccount } from '../backup/googleAuth'
import { clearLastBackup, loadLastBackup } from '../backup/lastBackup'
import {
  BACKUP_TABLE_LABELS,
  backupErrorMessage,
  driveErrorMessage,
  formatBackupDate,
  formatBackupDateRange,
  formatBackupDateTime,
  formatBackupSize,
  passphraseValidationMessage,
} from '../backup/messages'
import {
  backupStatus,
  newestBackup,
  rememberedBackup,
  type BackupStatus,
  type LastBackup,
} from '../backup/status'
import { isMigrating, isRestoring } from '../db/client'
import { BASELINE_SCHEMA_VERSION, SCHEMA_VERSION } from '../db/schema'
import { control, font, opacity, radius, space, touchMin, type ThemeColors } from '../theme'
import { modalOrientations, wideColumnStyle } from '../ui/ContentColumn'
import { TourAnchor } from '../components/TourAnchor'
import { TourHint } from '../components/TourHint'
import { BackButton, Button, Card, Section } from '../ui'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

const GRAB_WIDTH = 36
const GRAB_HEIGHT = 4

type Props = { onBack: () => void }
type Operation =
  | 'backup'
  | 'settings'
  | 'pick'
  | 'preview'
  | 'unlock'
  | 'restore'
  | 'drive-connect'
  | 'drive-list'
  | 'drive-download'
  | 'drive-disconnect'
type ScreenView = 'main' | 'restore'

// Local folders need Android's folder picker, whose access persists across launches.
const LOCAL_SUPPORTED = Platform.OS === 'android'

// Deferred so Google Sign-In is not touched when the app starts. BackupScreen is imported at launch.
function loadGoogleAuth() {
  return import('../backup/googleAuth')
}

function loadDriveDevice() {
  return import('../backup/driveDevice')
}

async function signInStillRunning(error: unknown): Promise<boolean> {
  try {
    const { isSignInInProgress } = await loadGoogleAuth()
    return isSignInInProgress(error)
  } catch {
    return false
  }
}

function statusTitle(status: BackupStatus): string {
  switch (status.tone) {
    case 'checking':
      return 'Checking Google Drive…'
    case 'unreachable':
      return "Couldn't reach Google Drive"
    case 'none':
      return 'Not backed up'
    case 'ok':
    case 'warn':
      return status.title
  }
}

function statusDetail(status: BackupStatus, email: string | null): string | null {
  switch (status.tone) {
    case 'checking':
      return null
    case 'unreachable':
      return 'Check your internet connection, then open this screen again.'
    case 'none':
      return 'If you lose this phone, your ledger is gone. Back it up now.'
    case 'ok':
    case 'warn':
      if (status.destination === 'file') return 'This phone'
      return email ? `Google Drive · ${email}` : 'Google Drive'
  }
}

export function BackupScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const [view, setView] = useState<ScreenView>('main')
  const [passphraseSheet, setPassphraseSheet] = useState(false)
  const [settings, setSettings] = useState(DEFAULT_AUTO_BACKUP_STATE)
  const [restorePassphrase, setRestorePassphrase] = useState('')
  const [selected, setSelected] = useState<PickedBackupFile | null>(null)
  const [unlocked, setUnlocked] = useState<Awaited<ReturnType<typeof previewBackup>> | null>(null)
  const [busy, setBusy] = useState<Operation | null>(null)
  const [progress, setProgress] = useState(0)
  const [restoreComplete, setRestoreComplete] = useState(false)
  const [driveAccount, setDriveAccount] = useState<DriveAccount | null>(null)
  const [driveChecking, setDriveChecking] = useState(true)
  // A saved connection that couldn't be restored offline; Disconnect must stay reachable.
  const [driveUnreachable, setDriveUnreachable] = useState(false)
  const [driveBackups, setDriveBackups] = useState<DriveBackupFile[] | null>(null)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [lastBackup, setLastBackup] = useState<LastBackup | null>(null)
  const working = useRef(false)
  const lastSuccessSeen = useRef<string | null>(null)
  const driveConnected = useRef(false)
  const driveGeneration = useRef(0)
  const driveListRequest = useRef(0)
  const disabled = busy !== null || restoreComplete
  const drivePending = driveChecking && !driveAccount && !driveUnreachable
  const driveLinked = Boolean(driveAccount) || driveUnreachable
  driveConnected.current = Boolean(driveAccount)
  const location = LOCAL_SUPPORTED ? settings.location : 'drive'
  const localBackup = rememberedBackup(lastBackup, {
    linked: driveLinked,
    listLoaded: driveBackups !== null,
  })
  const newest = newestBackup(driveBackups?.[0]?.createdTime ?? null, localBackup)
  const status = backupStatus({
    now: new Date(),
    // Drive state only matters while Drive is where backups go.
    checking: location === 'drive' && driveChecking,
    unreachable: location === 'drive' && driveUnreachable,
    newest,
  })

  useEffect(() => {
    cleanupOldBackupFiles()
  }, [])
  useEffect(() => {
    let active = true
    let notified = false
    const unsubscribe = subscribeAutoBackupState((state) => {
      notified = true
      if (!active) return
      setSettings(state)
      // A scheduled run may have finished while this screen is open.
      const newSuccess = state.lastSuccessAt !== lastSuccessSeen.current
      lastSuccessSeen.current = state.lastSuccessAt
      // Only refresh a list that is already connected; never prompt for sign-in from here.
      if (newSuccess && state.location === 'drive' && driveConnected.current)
        void loadDriveBackups().catch(() => {})
      void loadLastBackup().then((record) => {
        if (active && record)
          setLastBackup((current) =>
            newestBackup(null, current) &&
            current &&
            Date.parse(current.at) >= Date.parse(record.at)
              ? current
              : record,
          )
      })
    })
    void loadAutoBackupState().then((state) => {
      if (!active || notified) return
      lastSuccessSeen.current = state.lastSuccessAt
      setSettings(state)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])
  // Wipe plaintext bytes when the preview is discarded or the screen unmounts.
  useEffect(
    () => () => {
      unlocked?.contents.dbBytes.fill(0)
    },
    [unlocked],
  )
  useEffect(() => {
    let active = true
    void loadLastBackup().then((record) => {
      if (!active) return
      // Keep a backup recorded in this visit if it landed before the read returned.
      setLastBackup((current) => current ?? record)
    })
    return () => {
      active = false
    }
  }, [])
  // Restore a previous Drive connection once. Does not block the rest of the screen.
  useEffect(() => {
    const generation = driveGeneration.current
    let active = true
    void (async () => {
      try {
        const { restoreDriveAccount } = await loadGoogleAuth()
        if (!active || generation !== driveGeneration.current) return
        let restored: DriveAccount | null
        try {
          restored = await restoreDriveAccount()
        } catch (error) {
          if (
            active &&
            generation === driveGeneration.current &&
            error instanceof DriveError &&
            error.code === 'offline'
          ) {
            setDriveUnreachable(true)
            return
          }
          throw error
        }
        if (!active || generation !== driveGeneration.current) return
        setDriveAccount(restored)
        if (restored) await loadDriveBackups()
      } catch (error) {
        if (!active || generation !== driveGeneration.current) return
        if (await signInStillRunning(error)) return
        if (!active || generation !== driveGeneration.current) return
        if (
          error instanceof DriveError &&
          (error.code === 'auth-required' || error.code === 'insufficient-scope')
        ) {
          clearDriveConnection()
        }
        Alert.alert('Backup & restore', driveErrorMessage(error))
      } finally {
        if (active) setDriveChecking(false)
      }
    })()
    return () => {
      active = false
      driveGeneration.current += 1
    }
  }, [])

  // Keep the screen mounted during work and until restart if reload fails.
  usePreventRemove(disabled, () => {})
  useAndroidBackPress(
    useCallback(() => {
      if (working.current || restoreComplete) return true
      if (passphraseSheet) {
        setPassphraseSheet(false)
        return true
      }
      if (view === 'restore') {
        setView('main')
        return true
      }
      onBack()
      return true
    }, [onBack, passphraseSheet, restoreComplete, view]),
  )

  async function run(operation: Operation, action: () => Promise<void>) {
    if (working.current || restoreComplete) return
    working.current = true
    setBusy(operation)
    setProgress(0)
    try {
      await action()
    } catch (error) {
      if (operation === 'restore') setUnlocked(null)
      if (error instanceof BackupInProgressError) {
        Alert.alert('Backup', 'A backup is running. Try again when it finishes.')
        return
      }
      if (await signInStillRunning(error)) return
      if (error instanceof DriveError) {
        if (error.code === 'auth-required' || error.code === 'insufficient-scope')
          clearDriveConnection()
        Alert.alert('Backup & restore', driveErrorMessage(error))
        return
      }
      Alert.alert(
        'Backup & restore',
        operation === 'settings'
          ? "Couldn't update backup settings. Please try again."
          : backupErrorMessage(error),
      )
    } finally {
      working.current = false
      setBusy(null)
    }
  }

  function clearDriveConnection() {
    driveGeneration.current += 1
    setDriveAccount(null)
    setDriveBackups(null)
    setDownloadingId(null)
    setDriveChecking(false)
    setDriveUnreachable(false)
  }

  async function loadDriveBackups() {
    const request = ++driveListRequest.current
    const generation = driveGeneration.current
    const { listDriveBackups } = await loadDriveDevice()
    if (request !== driveListRequest.current || generation !== driveGeneration.current) return false
    const files = await listDriveBackups()
    if (request !== driveListRequest.current || generation !== driveGeneration.current) return false
    setDriveBackups(files)
    return true
  }

  /** Recover a saved connection silently (e.g. after an offline check). Null means it's gone. */
  async function recoverDriveAccount(): Promise<DriveAccount | null> {
    const { restoreDriveAccount } = await loadGoogleAuth()
    const restored = await restoreDriveAccount()
    if (!restored) {
      clearDriveConnection()
      return null
    }
    setDriveUnreachable(false)
    setDriveAccount(restored)
    return restored
  }

  /** The account for a Drive action: current, recovered, or newly connected. Null if the user cancels. */
  async function ensureDriveAccount(): Promise<DriveAccount | null> {
    if (driveAccount) return driveAccount
    if (driveUnreachable) {
      const recovered = await recoverDriveAccount()
      if (recovered) return recovered
    }
    const { connectDrive } = await loadGoogleAuth()
    const account = await connectDrive()
    if (!account) return null
    setDriveUnreachable(false)
    setDriveAccount(account)
    if (settings.lastError === 'sign-in') await updateAutoBackupState({ lastError: null })
    return account
  }

  /** Pick the phone folder and make it the backup location. False if the user cancels. */
  async function chooseFolder(): Promise<boolean> {
    const folder = await pickBackupFolder()
    if (!folder) return false
    await setBackupLocation('local', folder)
    return true
  }

  /** Make sure the chosen location can take a backup, asking only when needed. */
  async function ensureLocationReady(): Promise<boolean> {
    if (location === 'drive') return Boolean(await ensureDriveAccount())
    return settings.localFolder ? true : chooseFolder()
  }

  function backUpNow() {
    if (working.current || restoreComplete) return
    void run('backup', async () => {
      if (isRestoring() || isMigrating()) {
        Alert.alert('Backup', 'Finpal is busy. Try again in a moment.')
        return
      }
      if (!(await ensureLocationReady())) return
      setProgress(0)
      const result = await runAutoBackupNow('manual', setProgress)
      if (result.outcome === 'success') {
        setLastBackup({ at: result.at, destination: location === 'drive' ? 'drive' : 'file' })
        if (location === 'drive') {
          try {
            await loadDriveBackups()
          } catch {
            // The upload already succeeded.
          }
        }
      } else if (result.outcome === 'failed') {
        if (result.code === 'sign-in') clearDriveConnection()
        Alert.alert('Backup', autoBackupErrorMessage(result.code))
      } else {
        Alert.alert(
          'Backup',
          result.reason === 'locked'
            ? 'A backup is already running.'
            : 'Finpal is busy. Try again in a moment.',
        )
      }
    })
  }

  function chooseLocation(next: BackupLocation) {
    if (working.current || restoreComplete || next === location) return
    void run('settings', async () => {
      if (next === 'drive') {
        if (!(await ensureDriveAccount())) return
        await setBackupLocation('drive')
      } else if (settings.localFolder) {
        await setBackupLocation('local')
      } else {
        await chooseFolder()
      }
    })
  }

  function changeFolder() {
    void run('settings', async () => {
      await chooseFolder()
    })
  }

  function onEncryptChange(value: boolean) {
    if (working.current || restoreComplete) return
    if (value) {
      setPassphraseSheet(true)
      return
    }
    Alert.alert(
      'Turn off encryption?',
      'New backups will not be encrypted. Anyone with a backup file can read it. Finpal deletes the saved passphrase.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Turn off',
          style: 'destructive',
          onPress: () => void run('settings', () => setBackupEncryption(null)),
        },
      ],
    )
  }

  function confirmPassphrase(passphrase: string) {
    if (working.current) return
    // The sheet stays open until the passphrase is saved, so a failed save keeps what was typed.
    void run('settings', async () => {
      await setBackupEncryption(passphrase)
      setPassphraseSheet(false)
    })
  }

  function changeFrequency(frequency: AutoBackupFrequency) {
    if (working.current || restoreComplete || frequency === settings.frequency) return
    void run('settings', async () => {
      if (frequency !== 'off' && !(await ensureLocationReady())) return
      await setBackupFrequency(frequency)
    })
  }

  function openRestore() {
    if (working.current || restoreComplete) return
    setView('restore')
    if (!driveAccount && !driveUnreachable) return
    void run('drive-list', async () => {
      // Retry a connection that was offline when the screen opened, without showing sign-in.
      if (!driveAccount && !(await recoverDriveAccount())) return
      await loadDriveBackups()
    })
  }

  function connectForRestore() {
    void run('drive-connect', async () => {
      if (!(await ensureDriveAccount())) return
      await loadDriveBackups()
    })
  }

  function restoreDriveFile(file: DriveBackupFile) {
    void run('drive-download', async () => {
      setDownloadingId(file.id)
      try {
        const { downloadDriveBackup } = await loadDriveDevice()
        await openPickedFile(await downloadDriveBackup(file))
      } finally {
        setDownloadingId(null)
      }
    })
  }

  function confirmDisconnect() {
    if (working.current) return
    Alert.alert(
      'Disconnect Google Drive?',
      'Finpal will stop using your Google Drive and turn off scheduled backups. Backups already there stay until you delete them in Google Drive.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect',
          style: 'destructive',
          onPress: () =>
            void run('drive-disconnect', async () => {
              try {
                // Only a Drive schedule depends on this account.
                if (location === 'drive') await stopScheduledBackups('disconnect')
              } catch (error) {
                // Never disconnect under a running backup; otherwise still forget the account.
                if (error instanceof BackupInProgressError) throw error
              }
              let revoked = true
              try {
                const { disconnectDrive } = await loadGoogleAuth()
                revoked = (await disconnectDrive()).revoked
              } finally {
                clearDriveConnection()
                if (lastBackup?.destination === 'drive') {
                  setLastBackup(null)
                  await clearLastBackup()
                }
              }
              if (!revoked) {
                Alert.alert(
                  'Disconnected on this phone',
                  "Finpal couldn't reach Google to remove its access. Remove Finpal under Google Account → Security → Third-party connections, or disconnect again when you're online.",
                )
              }
            }),
        },
      ],
    )
  }

  async function openPickedFile(file: PickedBackupFile) {
    setView('restore')
    setSelected(null)
    setUnlocked(null)
    setRestorePassphrase('')
    const header = readBackupHeader(file.bytes)
    if (header.schemaVersion < BASELINE_SCHEMA_VERSION) {
      throw new BackupError('pre-release', PRE_RELEASE_BACKUP_MESSAGE)
    }
    if (header.schemaVersion > SCHEMA_VERSION) {
      throw new BackupError('newer-schema', 'Update Finpal to restore this backup.')
    }
    if (isEncrypted(header)) {
      setSelected(file)
    } else {
      setBusy('preview')
      setUnlocked(await previewBackup(file.bytes, undefined, setProgress))
    }
  }

  function pickFile() {
    void run('pick', async () => {
      const file = await pickBackupFile()
      if (!file) return
      await openPickedFile(file)
    })
  }

  function unlockFile() {
    if (!selected || !restorePassphrase) return
    void run('unlock', async () => {
      const result = await previewBackup(selected.bytes, restorePassphrase, setProgress)
      setUnlocked(result)
      setSelected(null)
      setRestorePassphrase('')
    })
  }

  function confirmRestore() {
    if (!unlocked || working.current) return
    Alert.alert(
      'Replace everything?',
      "This replaces everything on this phone with the backup. This can't be undone.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Replace',
          style: 'destructive',
          onPress: () =>
            void run('restore', async () => {
              const result = await restoreBackup(unlocked.contents)
              if (result?.reloaded === false) {
                setRestoreComplete(true)
                setUnlocked(null)
              }
            }),
        },
      ],
    )
  }

  function fixError() {
    switch (settings.lastError) {
      case 'sign-in':
        void run('drive-connect', async () => {
          const { connectDrive } = await loadGoogleAuth()
          const account = await connectDrive()
          if (!account) return
          setDriveAccount(account)
          setDriveUnreachable(false)
          await updateAutoBackupState({ lastError: null })
          await loadDriveBackups()
        })
        return
      case 'folder':
        changeFolder()
        return
      case 'no-passphrase':
        setPassphraseSheet(true)
        return
    }
  }

  if (restoreComplete)
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <Text style={styles.heading}>Backup</Text>
        </View>
        <ScrollView style={styles.flex} contentContainerStyle={styles.scroll}>
          <Text style={styles.body} accessibilityLiveRegion="polite">
            Restore complete. Close Finpal completely and open it again.
          </Text>
        </ScrollView>
      </SafeAreaView>
    )

  const backupBusy = busy === 'backup'
  const backupDisabled = disabled || (location === 'drive' && drivePending)
  const errorFix =
    settings.lastError === 'sign-in'
      ? 'Reconnect Google Drive'
      : settings.lastError === 'folder'
        ? 'Choose folder'
        : settings.lastError === 'no-passphrase'
          ? 'Set passphrase'
          : null
  const onMain = view === 'main'
  const radioRow =
    (index: number) =>
    ({ pressed }: { pressed: boolean }) => [
      styles.row,
      index > 0 && styles.rowBorder,
      disabled && styles.disabled,
      pressed && styles.pressed,
    ]

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <BackButton
          label={onMain ? 'Customize' : 'Backup'}
          onPress={onMain ? onBack : () => setView('main')}
          disabled={disabled}
        />
        <Text style={styles.heading}>{onMain ? 'Backup' : 'Restore'}</Text>
        <Text style={styles.subheading}>
          {onMain
            ? 'A copy of your whole ledger, on Google Drive or this phone.'
            : "Replaces everything on this phone. You'll review the backup first."}
        </Text>
      </View>

      {onMain ? <TourHint place="Settings:Backup" /> : null}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          {onMain ? (
            <>
              <View style={styles.action}>
                <StatusBanner
                  status={status}
                  email={driveAccount?.email ?? null}
                  error={settings.lastError ? autoBackupErrorMessage(settings.lastError) : null}
                />
                {errorFix ? (
                  <Button variant="text" label={errorFix} onPress={fixError} disabled={disabled} />
                ) : null}
                {settings.turnedOffByRestore ? (
                  <Text style={styles.body}>
                    Scheduled backups were turned off after restoring. Choose Daily or Weekly to
                    turn them on again.
                  </Text>
                ) : null}
                <TourAnchor id="backup-now">
                  <Pressable
                    onPress={backUpNow}
                    disabled={backupDisabled}
                    style={({ pressed }) => [
                      styles.button,
                      backupDisabled && styles.disabled,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Back up now"
                    accessibilityState={{ disabled: backupDisabled, busy: backupBusy }}
                  >
                    {backupBusy ? <ActivityIndicator color={colors.onPrimary} /> : null}
                    <Text style={styles.buttonText}>Back up now</Text>
                  </Pressable>
                </TourAnchor>
                {backupBusy ? (
                  <Text
                    style={styles.body}
                    accessibilityRole="progressbar"
                    accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
                  >
                    {settings.encrypt && progress > 0 && progress < 1
                      ? `Encrypting… ${Math.round(progress * 100)}%`
                      : location === 'drive'
                        ? 'Backing up to Google Drive…'
                        : 'Saving backup…'}
                  </Text>
                ) : null}
              </View>

              <Card padded={false}>
                <View style={styles.settingRow}>
                  <Text style={styles.rowTitle}>Location</Text>
                  <TourAnchor id="backup-location" style={styles.locationAnchor}>
                    <Segmented
                      label="Backup location"
                      value={location}
                      options={
                        LOCAL_SUPPORTED
                          ? [
                              ['drive', 'Google Drive'],
                              ['local', 'This phone'],
                            ]
                          : [['drive', 'Google Drive']]
                      }
                      onChange={chooseLocation}
                      disabled={disabled}
                    />
                  </TourAnchor>
                </View>
                {location === 'drive' && driveLinked ? (
                  <View style={styles.subRow}>
                    <Text style={styles.accountEmail} numberOfLines={1}>
                      {driveAccount?.email ?? 'Google Drive'}
                    </Text>
                    <Pressable
                      onPress={confirmDisconnect}
                      disabled={disabled}
                      style={({ pressed }) => [
                        styles.inlineBtn,
                        disabled && styles.disabled,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Disconnect Google Drive"
                      accessibilityState={{ disabled, busy: busy === 'drive-disconnect' }}
                    >
                      {busy === 'drive-disconnect' ? (
                        <ActivityIndicator color={colors.danger} />
                      ) : (
                        <Text style={styles.disconnectText}>Disconnect</Text>
                      )}
                    </Pressable>
                  </View>
                ) : null}
                {location === 'local' && settings.localFolder ? (
                  <View style={styles.subRow}>
                    <Text style={styles.accountEmail} numberOfLines={1}>
                      {folderLabel(settings.localFolder.name)}
                    </Text>
                    <Pressable
                      onPress={changeFolder}
                      disabled={disabled}
                      style={({ pressed }) => [
                        styles.inlineBtn,
                        disabled && styles.disabled,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Change backup folder"
                      accessibilityState={{ disabled }}
                    >
                      <Text style={styles.textButtonText}>Change</Text>
                    </Pressable>
                  </View>
                ) : null}
                <View style={[styles.settingRow, styles.rowBorder]}>
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowTitle}>Encrypt backups</Text>
                    <Text
                      style={
                        settings.encrypt ? styles.rowDetail : [styles.rowDetail, styles.warning]
                      }
                    >
                      {settings.encrypt
                        ? "You'll need the passphrase to restore"
                        : 'Off — anyone with a backup file can read it'}
                    </Text>
                  </View>
                  <Switch
                    value={settings.encrypt || passphraseSheet}
                    onValueChange={onEncryptChange}
                    disabled={disabled}
                    trackColor={{ false: colors.segmentTrack, true: colors.primary }}
                    thumbColor={
                      settings.encrypt || passphraseSheet ? colors.onPrimary : colors.knob
                    }
                    ios_backgroundColor={colors.segmentTrack}
                    accessibilityRole="switch"
                    accessibilityLabel="Encrypt backups"
                    accessibilityState={{ checked: settings.encrypt || passphraseSheet, disabled }}
                  />
                </View>
                {settings.encrypt ? (
                  <Pressable
                    onPress={() => setPassphraseSheet(true)}
                    disabled={disabled}
                    style={radioRow(1)}
                    accessibilityRole="button"
                    accessibilityLabel="Change passphrase"
                    accessibilityState={{ disabled }}
                  >
                    <Text style={[styles.rowTitle, styles.flex]}>Change passphrase</Text>
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  </Pressable>
                ) : null}
                <View style={[styles.settingRow, styles.rowBorder]}>
                  <Text style={styles.rowTitle}>Frequency</Text>
                  <Segmented
                    label="Backup frequency"
                    value={settings.frequency}
                    options={[
                      ['off', 'Off'],
                      ['daily', 'Daily'],
                      ['weekly', 'Weekly'],
                    ]}
                    onChange={changeFrequency}
                    disabled={disabled}
                  />
                </View>
              </Card>

              <Card padded={false}>
                <Pressable
                  onPress={openRestore}
                  disabled={disabled}
                  style={radioRow(0)}
                  accessibilityRole="button"
                  accessibilityLabel="Restore"
                  accessibilityState={{ disabled }}
                >
                  <Text style={[styles.rowTitle, styles.flex]}>Restore</Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </Pressable>
              </Card>
            </>
          ) : (
            <>
              <Section title="From Google Drive">
                <View style={styles.section}>
                  {driveAccount ? (
                    driveBackups === null ? (
                      busy === 'drive-list' || driveChecking ? (
                        <LoadingRow label="Loading backups…" />
                      ) : null
                    ) : driveBackups.length === 0 ? (
                      busy === 'drive-list' ? (
                        <LoadingRow label="Loading backups…" />
                      ) : (
                        <Text style={styles.emptyLine} accessibilityLiveRegion="polite">
                          No Drive backups yet.
                        </Text>
                      )
                    ) : (
                      <>
                        {busy === 'drive-list' ? (
                          <Text style={styles.emptyLine} accessibilityLiveRegion="polite">
                            Loading backups…
                          </Text>
                        ) : null}
                        <Card padded={false}>
                          {driveBackups.map((file, index) => {
                            const rowBusy = busy === 'drive-download' && downloadingId === file.id
                            const encrypted = file.encrypted === true
                            const when = formatBackupDateTime(file.createdTime)
                            const size = formatBackupSize(file.size)
                            return (
                              <Pressable
                                key={file.id}
                                onPress={() => restoreDriveFile(file)}
                                disabled={disabled}
                                style={({ pressed }) => [
                                  styles.row,
                                  index > 0 && styles.rowBorder,
                                  disabled && styles.disabled,
                                  pressed && styles.pressed,
                                ]}
                                accessibilityRole="button"
                                accessibilityLabel={`Restore backup from ${when}, ${size}${encrypted ? ', encrypted' : ''}`}
                                accessibilityState={{ disabled, busy: rowBusy }}
                              >
                                <View style={styles.rowCopy}>
                                  <Text style={styles.rowTitle}>{when}</Text>
                                  <View style={styles.detailLine}>
                                    <Text style={styles.metaText}>
                                      {size}
                                      {encrypted ? ' · ' : ''}
                                    </Text>
                                    {encrypted ? (
                                      <Ionicons
                                        name="lock-closed"
                                        size={12}
                                        color={colors.textMuted}
                                      />
                                    ) : null}
                                    {encrypted ? (
                                      <Text style={styles.metaText}> Encrypted</Text>
                                    ) : null}
                                  </View>
                                </View>
                                {rowBusy ? (
                                  <ActivityIndicator color={colors.primary} />
                                ) : (
                                  <Ionicons
                                    name="chevron-forward"
                                    size={18}
                                    color={colors.textMuted}
                                  />
                                )}
                              </Pressable>
                            )
                          })}
                        </Card>
                      </>
                    )
                  ) : driveChecking ? (
                    <LoadingRow label="Checking Google Drive…" />
                  ) : driveUnreachable ? (
                    <Text style={styles.emptyLine} accessibilityLiveRegion="polite">
                      Couldn't reach Google Drive.
                    </Text>
                  ) : (
                    <Card padded={false}>
                      <Pressable
                        onPress={connectForRestore}
                        disabled={disabled}
                        style={({ pressed }) => [
                          styles.row,
                          disabled && styles.disabled,
                          pressed && styles.pressed,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Connect Google Drive"
                        accessibilityState={{ disabled, busy: busy === 'drive-connect' }}
                      >
                        <Text style={[styles.rowTitle, styles.flex]}>Connect Google Drive</Text>
                        {busy === 'drive-connect' ? (
                          <ActivityIndicator color={colors.primary} />
                        ) : (
                          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                        )}
                      </Pressable>
                    </Card>
                  )}
                </View>
              </Section>

              <Section title="Other">
                <View style={styles.section}>
                  <Card padded={false}>
                    <Pressable
                      onPress={pickFile}
                      disabled={disabled}
                      style={({ pressed }) => [
                        styles.row,
                        disabled && styles.disabled,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Choose a backup file"
                      accessibilityState={{ disabled, busy: busy === 'pick' || busy === 'preview' }}
                    >
                      <Text style={[styles.rowTitle, styles.flex]}>Choose a backup file…</Text>
                      {busy === 'pick' || busy === 'preview' ? (
                        <ActivityIndicator color={colors.primary} />
                      ) : (
                        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                      )}
                    </Pressable>
                  </Card>
                  {busy === 'preview' ? (
                    <Text
                      style={styles.body}
                      accessibilityRole="progressbar"
                      accessibilityLiveRegion="polite"
                    >
                      Checking backup…
                    </Text>
                  ) : null}
                </View>
              </Section>

              {selected ? (
                <Card style={styles.stack}>
                  <Text style={styles.cardTitle}>{selected.name}</Text>
                  <PassphraseField
                    label="Backup passphrase"
                    value={restorePassphrase}
                    onChangeText={setRestorePassphrase}
                    disabled={disabled}
                  />
                  <Pressable
                    onPress={unlockFile}
                    disabled={disabled || !restorePassphrase}
                    style={({ pressed }) => [
                      styles.button,
                      styles.secondaryButton,
                      (disabled || !restorePassphrase) && styles.disabled,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Unlock backup"
                    accessibilityState={{
                      disabled: disabled || !restorePassphrase,
                      busy: busy === 'unlock',
                    }}
                  >
                    {busy === 'unlock' ? <ActivityIndicator color={colors.primary} /> : null}
                    <Text style={[styles.buttonText, styles.secondaryButtonText]}>Unlock</Text>
                  </Pressable>
                  {busy === 'unlock' ? (
                    <Text
                      style={styles.body}
                      accessibilityRole="progressbar"
                      accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
                    >
                      Unlocking… {Math.round(progress * 100)}%
                    </Text>
                  ) : null}
                </Card>
              ) : null}

              {unlocked ? (
                <Card style={styles.stack}>
                  <Text style={styles.cardTitle}>Backup preview</Text>
                  <Text style={styles.body}>
                    Created {formatBackupDate(unlocked.header.createdAt)}
                  </Text>
                  {Object.entries(BACKUP_TABLE_LABELS).map(([table, label]) => (
                    <View key={table} style={styles.previewRow}>
                      <Text style={styles.body}>{label}</Text>
                      <Text style={styles.count}>
                        {unlocked.preview.counts[
                          table as keyof typeof BACKUP_TABLE_LABELS
                        ].toLocaleString('en-IN')}
                      </Text>
                    </View>
                  ))}
                  <Text style={styles.body}>
                    Transaction dates:{' '}
                    {formatBackupDateRange(unlocked.preview.firstDate, unlocked.preview.lastDate)}
                  </Text>
                  <Pressable
                    onPress={confirmRestore}
                    disabled={disabled}
                    style={({ pressed }) => [
                      styles.button,
                      styles.destructive,
                      disabled && styles.disabled,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Replace this phone's data with the backup"
                    accessibilityState={{ disabled, busy: busy === 'restore' }}
                  >
                    {busy === 'restore' ? <ActivityIndicator color={colors.onDanger} /> : null}
                    <Text style={styles.destructiveText}>
                      {busy === 'restore' ? 'Replacing data…' : 'Replace everything'}
                    </Text>
                  </Pressable>
                </Card>
              ) : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {passphraseSheet ? (
        <PassphraseSheet
          disabled={disabled}
          onConfirm={confirmPassphrase}
          onCancel={() => {
            if (!working.current) setPassphraseSheet(false)
          }}
        />
      ) : null}
    </SafeAreaView>
  )
}

/** SAF folder names look like "primary:Download/Finpal"; show the last part. */
function folderLabel(name: string): string {
  return name.split(/[:/]/).filter(Boolean).pop() || 'Chosen folder'
}

/** Hug-content radios. Shared `SegmentedControl` cannot disable or stay intrinsic-width. */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (value: T) => void
  disabled: boolean
}) {
  const { styles } = useThemedStyles(makeStyles)
  return (
    <View
      style={[styles.segment, disabled && styles.disabled]}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
    >
      {options.map(([option, text]) => {
        const on = option === value
        return (
          <Pressable
            key={option}
            onPress={() => onChange(option)}
            disabled={disabled}
            style={[styles.segmentBtn, on && styles.segmentOn]}
            accessibilityRole="radio"
            accessibilityLabel={text}
            accessibilityState={{ checked: on, disabled }}
          >
            <Text style={[styles.segmentText, on && styles.segmentTextOn]} numberOfLines={1}>
              {text}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function LoadingRow({ label }: { label: string }) {
  const { colors, styles } = useThemedStyles(makeStyles)
  return (
    <Card padded={false}>
      <View
        style={styles.row}
        accessible
        accessibilityRole="text"
        accessibilityLiveRegion="polite"
        accessibilityLabel={label}
      >
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.rowMessage}>{label}</Text>
      </View>
    </Card>
  )
}

/** The last backup, or the latest failure with the last backup underneath. */
function StatusBanner({
  status,
  email,
  error,
}: {
  status: BackupStatus
  email: string | null
  error: string | null
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const title = error ?? statusTitle(status)
  const detail = error
    ? status.tone === 'ok' || status.tone === 'warn'
      ? status.title
      : null
    : statusDetail(status, email)
  const tone = error ? 'warn' : status.tone
  const box =
    tone === 'ok' ? styles.bannerOk : tone === 'warn' ? styles.bannerWarn : styles.bannerNeutral
  const titleTone =
    tone === 'ok' ? styles.bannerTitleOk : tone === 'warn' ? styles.bannerTitleWarn : null
  const detailTone =
    tone === 'ok' ? styles.bannerDetailOk : tone === 'warn' ? styles.bannerDetailWarn : null
  const iconColor =
    tone === 'ok' ? colors.onCreditMuted : tone === 'warn' ? colors.onDebitMuted : colors.textMuted
  const icon:
    'checkmark-circle' | 'warning-outline' | 'cloud-offline-outline' | 'cloud-upload-outline' =
    tone === 'ok'
      ? 'checkmark-circle'
      : tone === 'warn'
        ? 'warning-outline'
        : tone === 'unreachable'
          ? 'cloud-offline-outline'
          : 'cloud-upload-outline'
  return (
    <View
      style={[styles.banner, box]}
      accessible
      accessibilityRole="summary"
      accessibilityLiveRegion="polite"
      accessibilityLabel={detail ? `${title}. ${detail}` : title}
    >
      {tone === 'checking' ? (
        <ActivityIndicator color={colors.textMuted} />
      ) : (
        <Ionicons name={icon} size={22} color={iconColor} />
      )}
      <View style={styles.bannerCopy}>
        <Text style={[styles.bannerTitle, titleTone]}>{title}</Text>
        {detail ? <Text style={[styles.bannerDetail, detailTone]}>{detail}</Text> : null}
      </View>
    </View>
  )
}

function PassphraseSheet({
  disabled,
  onConfirm,
  onCancel,
}: {
  disabled: boolean
  onConfirm: (passphrase: string) => void
  onCancel: () => void
}) {
  const [passphrase, setPassphrase] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const insets = useSafeAreaInsets()
  const { styles } = useThemedStyles(makeStyles)
  const validation = passphraseValidationMessage(passphrase, confirmation)
  const canSave = validation === null && !disabled
  return (
    <Modal
      visible
      transparent
      animationType="slide"
      presentationStyle="overFullScreen"
      supportedOrientations={modalOrientations}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onCancel}
    >
      <KeyboardAvoidingView
        style={[
          styles.sheetRoot,
          {
            paddingTop: insets.top,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          style={styles.sheetBackdrop}
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Cancel"
        />
        {/* maxHeight is a percent of this view. That percent ignores padding, so the
            inset stays on the parent and this view is the already-inset frame. */}
        <View style={styles.sheetRoot} pointerEvents="box-none">
          <View
            style={[
              styles.sheet,
              wideColumnStyle,
              {
                maxHeight: '100%',
                paddingBottom: Math.max(insets.bottom, space.md),
              },
            ]}
          >
            <View style={styles.grab} />
            <ScrollView
              style={styles.sheetScroll}
              contentContainerStyle={styles.sheetScrollContent}
              keyboardShouldPersistTaps="handled"
              bounces={false}
            >
              <Text style={styles.sheetTitle}>Set a backup passphrase</Text>
              <Text style={styles.body}>
                Every backup is encrypted with this passphrase. Finpal keeps it in this phone's
                secure storage so scheduled backups can run on their own. You'll need it to restore
                on another phone — write it down.
              </Text>
              <Text style={styles.body}>At least {MIN_PASSPHRASE_LENGTH} characters.</Text>
              <PassphraseField
                label="Passphrase"
                value={passphrase}
                onChangeText={setPassphrase}
                disabled={disabled}
              />
              <PassphraseField
                label="Confirm passphrase"
                value={confirmation}
                onChangeText={setConfirmation}
                disabled={disabled}
              />
              {(passphrase || confirmation) && validation ? (
                <Text style={styles.error} accessibilityLiveRegion="polite">
                  {validation}
                </Text>
              ) : null}
              <Button
                label="Save passphrase"
                onPress={() => onConfirm(passphrase)}
                disabled={!canSave}
                accessibilityLabel="Save passphrase"
              />
              <Button
                variant="text"
                label="Cancel"
                onPress={onCancel}
                accessibilityLabel="Cancel"
              />
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

function PassphraseField({
  label,
  value,
  onChangeText,
  disabled,
}: {
  label: string
  value: string
  onChangeText: (value: string) => void
  disabled: boolean
}) {
  const { styles } = useThemedStyles(makeStyles)
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        editable={!disabled}
        style={styles.input}
        accessibilityLabel={label}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        textContentType="none"
        importantForAutofill="no"
      />
    </View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    header: {
      paddingHorizontal: space.lg,
      paddingTop: space.sm,
      paddingBottom: space.lg,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: space.xs,
    },
    heading: { fontSize: font.title, fontWeight: '700', color: colors.text },
    subheading: { fontSize: font.small, lineHeight: 20, color: colors.textMuted },
    scroll: { padding: space.lg, paddingBottom: space.xl, gap: space.lg },
    action: { gap: space.sm },
    section: { gap: space.sm },
    body: { fontSize: font.small, lineHeight: 20, color: colors.textMuted },
    emptyLine: {
      marginLeft: space.xs,
      fontSize: font.small,
      lineHeight: 20,
      color: colors.textMuted,
    },
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      padding: space.lg,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
    },
    bannerNeutral: { backgroundColor: colors.surface, borderColor: colors.border },
    bannerOk: { backgroundColor: colors.creditMuted, borderColor: colors.creditMutedBorder },
    bannerWarn: { backgroundColor: colors.debitMuted, borderColor: colors.debitMutedBorder },
    bannerCopy: { flex: 1, gap: space.xxs },
    bannerTitle: { fontSize: font.body, fontWeight: '700', color: colors.text },
    bannerTitleOk: { color: colors.onCreditMuted },
    bannerTitleWarn: { color: colors.onDebitMuted },
    bannerDetail: { fontSize: font.small, lineHeight: 20, color: colors.textMuted },
    bannerDetailOk: { color: colors.onCreditMuted },
    bannerDetailWarn: { color: colors.onDebitMuted },
    row: {
      minHeight: touchMin,
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
    },
    rowBorder: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    rowCopy: { flex: 1, minWidth: 0 },
    settingRow: {
      minHeight: touchMin,
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space.md,
    },
    subRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      paddingHorizontal: space.md,
      marginTop: -space.sm,
    },
    inlineBtn: { minHeight: control.back, justifyContent: 'center', paddingLeft: space.sm },
    locationAnchor: { flexShrink: 1 },
    segment: {
      flexDirection: 'row',
      flexShrink: 1,
      backgroundColor: colors.segmentTrack,
      borderRadius: radius.lg,
      padding: space.xxs,
    },
    segmentBtn: {
      minHeight: control.chip,
      paddingHorizontal: space.md,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    segmentOn: { backgroundColor: colors.segmentFill },
    segmentText: { fontSize: font.small, fontWeight: '600', color: colors.textMuted },
    segmentTextOn: { color: colors.text },
    rowTitle: { fontSize: font.body, fontWeight: '600', color: colors.text },
    rowDetail: {
      marginTop: space.xxs,
      fontSize: font.caption,
      lineHeight: 18,
      color: colors.textMuted,
    },
    rowMessage: { flex: 1, fontSize: font.small, lineHeight: 20, color: colors.textMuted },
    detailLine: { flexDirection: 'row', alignItems: 'center', marginTop: space.xxs },
    metaText: { fontSize: font.caption, color: colors.textMuted },
    accountEmail: { flex: 1, fontSize: font.small, color: colors.textMuted },
    disconnectText: { fontSize: font.body, fontWeight: '600', color: colors.danger },
    stack: { gap: space.md },
    previewRow: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
    count: { fontSize: font.small, fontWeight: '600', color: colors.text },
    textButtonText: { fontSize: font.body, fontWeight: '600', color: colors.primary },
    cardTitle: { fontSize: font.body, fontWeight: '600', color: colors.text },
    sheetTitle: { fontSize: font.body, fontWeight: '700', color: colors.text },
    field: { gap: space.sm },
    label: { fontSize: font.small, fontWeight: '600', color: colors.text },
    input: {
      minHeight: touchMin,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
      fontSize: font.body,
      color: colors.text,
      backgroundColor: colors.surface,
    },
    error: { fontSize: font.small, lineHeight: 20, color: colors.danger },
    warning: { color: colors.danger },
    button: {
      minHeight: control.button,
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
      borderRadius: radius.lg,
      backgroundColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.sm,
    },
    buttonText: { fontSize: font.body, fontWeight: '700', color: colors.onPrimary },
    secondaryButton: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    secondaryButtonText: { color: colors.primary },
    destructive: { backgroundColor: colors.danger },
    destructiveText: { fontSize: font.body, fontWeight: '700', color: colors.onDanger },
    disabled: { opacity: opacity.disabled },
    pressed: { opacity: opacity.pressed },
    sheetRoot: { flex: 1, justifyContent: 'flex-end' },
    sheetBackdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: colors.overlay,
    },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      paddingHorizontal: space.lg,
      gap: space.md,
    },
    sheetScroll: { flexGrow: 0, flexShrink: 1 },
    sheetScrollContent: { gap: space.md },
    grab: {
      alignSelf: 'center',
      width: GRAB_WIDTH,
      height: GRAB_HEIGHT,
      borderRadius: 2, // design-exempt: grab handle, half of the 4pt bar
      backgroundColor: colors.border,
      marginTop: space.sm,
    },
  })
}
