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
import { cleanupOldBackupFiles, pickBackupFile, previewBackup, restoreBackup, saveBackupToFolder, shareBackup, type PickedBackupFile } from '../backup/device'
import { DriveError, type DriveBackupFile } from '../backup/drive'
import { BackupError, MIN_PASSPHRASE_LENGTH, PRE_RELEASE_BACKUP_MESSAGE, isEncrypted, readBackupHeader } from '../backup/format'
import type { DriveAccount } from '../backup/googleAuth'
import { clearLastBackup, loadLastBackup, saveLastBackup } from '../backup/lastBackup'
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
import { backupStatus, newestBackup, rememberedBackup, type BackupStatus, type LastBackup } from '../backup/status'
import { BASELINE_SCHEMA_VERSION, SCHEMA_VERSION } from '../db/schema'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = { onBack: () => void }
type Operation =
  | 'save'
  | 'share'
  | 'pick'
  | 'preview'
  | 'unlock'
  | 'restore'
  | 'drive-connect'
  | 'drive-backup'
  | 'drive-list'
  | 'drive-download'
  | 'drive-disconnect'
type ScreenView = 'main' | 'restore'

const DRIVE_OPERATIONS = new Set<Operation>([
  'drive-connect',
  'drive-backup',
  'drive-list',
  'drive-download',
  'drive-disconnect',
])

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
      return 'If you lose this phone, your ledger is gone. Back it up to your own Google Drive.'
    case 'ok':
    case 'warn':
      if (status.destination === 'file') return 'Backup file'
      return email ? `Google Drive · ${email}` : 'Google Drive'
  }
}

export function BackupScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const [view, setView] = useState<ScreenView>('main')
  const [encrypt, setEncrypt] = useState(false)
  const [passphrase, setPassphrase] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [passphraseSheet, setPassphraseSheet] = useState(false)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)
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
  const driveGeneration = useRef(0)
  const driveListRequest = useRef(0)
  const disabled = busy !== null || restoreComplete
  const validation = encrypt ? passphraseValidationMessage(passphrase, confirmation) : null
  const drivePending = driveChecking && !driveAccount && !driveUnreachable
  const driveLinked = Boolean(driveAccount) || driveUnreachable
  const localBackup = rememberedBackup(lastBackup, { linked: driveLinked, listLoaded: driveBackups !== null })
  const newest = newestBackup(driveBackups?.[0]?.createdTime ?? null, localBackup)
  const status = backupStatus({
    now: new Date(),
    checking: driveChecking,
    unreachable: driveUnreachable,
    newest,
  })

  useEffect(() => { cleanupOldBackupFiles() }, [])
  // Wipe plaintext bytes when the preview is discarded or the screen unmounts.
  useEffect(() => () => { unlocked?.contents.dbBytes.fill(0) }, [unlocked])
  useEffect(() => {
    let active = true
    void loadLastBackup().then((record) => {
      if (!active) return
      // Keep a backup recorded in this visit if it landed before the read returned.
      setLastBackup((current) => current ?? record)
    })
    return () => { active = false }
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
          if (active && generation === driveGeneration.current && error instanceof DriveError && error.code === 'offline') {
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
        if (error instanceof DriveError && (error.code === 'auth-required' || error.code === 'insufficient-scope')) {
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
        if (!encrypt) {
          setPassphrase('')
          setConfirmation('')
        }
        return true
      }
      if (view === 'restore') {
        setView('main')
        return true
      }
      onBack()
      return true
    }, [encrypt, onBack, passphraseSheet, restoreComplete, view]),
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
      if (!DRIVE_OPERATIONS.has(operation)) {
        Alert.alert('Backup & restore', backupErrorMessage(error))
        return
      }
      if (await signInStillRunning(error)) return
      if (error instanceof DriveError && (error.code === 'auth-required' || error.code === 'insufficient-scope')) {
        clearDriveConnection()
      }
      Alert.alert('Backup & restore', driveErrorMessage(error))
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

  async function rememberBackup(record: LastBackup) {
    setLastBackup(record)
    await saveLastBackup(record)
  }

  async function uploadToDrive() {
    const { backupToDrive } = await loadDriveDevice()
    const uploaded = await backupToDrive({
      passphrase: encrypt ? passphrase : undefined,
      onProgress: setProgress,
    })
    const created = new Date(uploaded.createdTime)
    await rememberBackup({
      at: Number.isNaN(created.getTime()) ? new Date().toISOString() : uploaded.createdTime,
      destination: 'drive',
    })
    try {
      await loadDriveBackups()
    } catch {
      // The upload succeeded; show it even if the list couldn't refresh.
      setDriveBackups((files) => [uploaded, ...(files ?? []).filter((file) => file.id !== uploaded.id)])
    }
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
    return account
  }

  function backUp() {
    if (validation || working.current || restoreComplete || drivePending) return
    void run(driveAccount ? 'drive-backup' : 'drive-connect', async () => {
      if (!(await ensureDriveAccount())) return
      setBusy('drive-backup')
      setProgress(0)
      await uploadToDrive()
    })
  }

  function exportFile(destination: 'save' | 'share') {
    if (validation) return
    void run(destination, async () => {
      setSavedMessage(null)
      const options = { passphrase: encrypt ? passphrase : undefined, onProgress: setProgress }
      if (destination === 'save') {
        const result = await saveBackupToFolder(options)
        if (!result) return
        setSavedMessage(`Saved “${result.name}” to ${result.folderName}.`)
        await rememberBackup({ at: new Date().toISOString(), destination: 'file' })
      } else {
        await shareBackup(options)
      }
    })
  }

  function chooseExport() {
    if (validation || working.current || restoreComplete) return
    if (Platform.OS === 'android') {
      Alert.alert('Save a backup file', undefined, [
        { text: 'Save to phone', onPress: () => exportFile('save') },
        { text: 'Send to another app', onPress: () => exportFile('share') },
        { text: 'Cancel', style: 'cancel' },
      ])
      return
    }
    exportFile('share')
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
      'Finpal will stop using your Google Drive. Backups already there stay until you delete them in Google Drive.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect',
          style: 'destructive',
          onPress: () => void run('drive-disconnect', async () => {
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
          onPress: () => void run('restore', async () => {
            const result = await restoreBackup(unlocked.contents)
            if (result?.reloaded === false) {
              setRestoreComplete(true)
              setUnlocked(null)
              setPassphrase('')
              setConfirmation('')
            }
          }),
        },
      ],
    )
  }

  function onEncryptChange(value: boolean) {
    if (working.current || restoreComplete) return
    if (!value) {
      setEncrypt(false)
      setPassphraseSheet(false)
      setPassphrase('')
      setConfirmation('')
      return
    }
    setPassphrase('')
    setConfirmation('')
    setPassphraseSheet(true)
  }

  function cancelEncryption() {
    setPassphraseSheet(false)
    if (!encrypt) {
      setPassphrase('')
      setConfirmation('')
    }
  }

  function confirmEncryption() {
    if (working.current || passphraseValidationMessage(passphrase, confirmation)) return
    setEncrypt(true)
    setPassphraseSheet(false)
  }

  if (restoreComplete) return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.heading}>Backup</Text>
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.body} accessibilityLiveRegion="polite">
          Restore complete. Close Finpal completely and open it again.
        </Text>
      </ScrollView>
    </SafeAreaView>
  )

  const backupLabel = driveLinked || drivePending ? 'Back up now' : 'Back up to Google Drive'
  const backupHint = drivePending
    ? null
    : driveLinked
      ? 'Finpal keeps your 5 newest Drive backups.'
      : "Saved in a hidden Finpal folder in your Google Drive. Finpal can't see your other files."
  const backupDisabled = disabled || validation !== null || drivePending
  const saveLabel = drivePending || driveLinked ? 'Save a backup file' : 'Save a backup file instead'
  const fileDisabled = disabled || validation !== null
  const onMain = view === 'main'

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={onMain ? onBack : () => setView('main')}
          disabled={disabled}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel={onMain ? 'Back to customize' : 'Back to backup'}
          accessibilityState={{ disabled }}
        >
          <Ionicons name="chevron-back" size={22} color={colors.primary} />
          <Text style={styles.backText}>{onMain ? 'Customize' : 'Backup'}</Text>
        </Pressable>
        <Text style={styles.heading}>{onMain ? 'Backup' : 'Restore'}</Text>
        {onMain ? null : (
          <Text style={styles.subheading}>
            Replaces everything on this phone. You'll review the backup first.
          </Text>
        )}
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {onMain ? (
            <>
              <StatusBanner status={status} email={driveAccount?.email ?? null} />
              <View style={styles.action}>
                <Pressable
                  onPress={backUp}
                  disabled={backupDisabled}
                  style={({ pressed }) => [styles.button, backupDisabled && styles.disabled, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={backupLabel}
                  accessibilityState={{ disabled: backupDisabled, busy: busy === 'drive-backup' || busy === 'drive-connect' }}
                >
                  {busy === 'drive-backup' || busy === 'drive-connect' ? <ActivityIndicator color={colors.onPrimary} /> : null}
                  <Text style={styles.buttonText}>{backupLabel}</Text>
                </Pressable>
                {busy === 'drive-backup' ? (
                  <Text style={styles.body} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
                    {encrypt && progress < 1
                      ? `Encrypting… ${Math.round(progress * 100)}%`
                      : 'Backing up to Google Drive…'}
                  </Text>
                ) : null}
                {backupHint ? <Text style={styles.body}>{backupHint}</Text> : null}
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionLabel}>Options</Text>
                <View style={styles.group}>
                  <View style={styles.row}>
                    <View style={styles.rowCopy}>
                      <Text style={styles.rowTitle}>Encrypt backups</Text>
                      <Text style={styles.rowDetail}>
                        {encrypt
                          ? "On — you'll need the passphrase to restore"
                          : 'Off — anyone with the file can read it'}
                      </Text>
                    </View>
                    <Switch
                      value={encrypt || passphraseSheet}
                      onValueChange={onEncryptChange}
                      disabled={disabled}
                      trackColor={{ false: colors.segmentTrack, true: colors.primary }}
                      thumbColor={encrypt || passphraseSheet ? colors.onPrimary : colors.knob}
                      ios_backgroundColor={colors.segmentTrack}
                      accessibilityRole="switch"
                      accessibilityLabel="Encrypt backups"
                      accessibilityState={{ checked: encrypt || passphraseSheet, disabled }}
                    />
                  </View>
                  <Pressable
                    onPress={openRestore}
                    disabled={disabled}
                    style={({ pressed }) => [styles.row, styles.rowBorder, disabled && styles.disabled, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel="Restore"
                    accessibilityState={{ disabled }}
                  >
                    <Text style={[styles.rowTitle, styles.flex]}>Restore</Text>
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  </Pressable>
                </View>
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionLabel}>More</Text>
                <View style={styles.group}>
                  <Pressable
                    onPress={chooseExport}
                    disabled={fileDisabled}
                    style={({ pressed }) => [styles.row, fileDisabled && styles.disabled, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel={saveLabel}
                    accessibilityState={{ disabled: fileDisabled, busy: busy === 'save' || busy === 'share' }}
                  >
                    <Ionicons name="download-outline" size={20} color={colors.primary} />
                    <Text style={styles.accentLabel}>{saveLabel}</Text>
                    {busy === 'save' || busy === 'share' ? <ActivityIndicator color={colors.primary} /> : null}
                  </Pressable>
                  {driveLinked ? (
                    <View style={[styles.row, styles.rowBorder]}>
                      <Text style={styles.accountEmail} numberOfLines={1}>
                        {driveAccount?.email ?? 'Google Drive'}
                      </Text>
                      <Pressable
                        onPress={confirmDisconnect}
                        disabled={disabled}
                        style={({ pressed }) => [styles.disconnectBtn, disabled && styles.disabled, pressed && styles.pressed]}
                        accessibilityRole="button"
                        accessibilityLabel="Disconnect Google Drive"
                        accessibilityState={{ disabled, busy: busy === 'drive-disconnect' }}
                      >
                        {busy === 'drive-disconnect'
                          ? <ActivityIndicator color={colors.danger} />
                          : <Text style={styles.disconnectText}>Disconnect</Text>}
                      </Pressable>
                    </View>
                  ) : null}
                </View>
                {savedMessage ? <Text style={styles.body} accessibilityLiveRegion="polite">{savedMessage}</Text> : null}
                {busy === 'save' || busy === 'share' ? (
                  <Text style={styles.body} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
                    {busy === 'save' && progress === 0
                      ? 'Choose a folder on this phone to save the backup.'
                      : encrypt && progress < 1
                        ? `Encrypting… ${Math.round(progress * 100)}%`
                        : busy === 'save' ? 'Saving backup…' : 'Choose where to save the backup in the share sheet.'}
                  </Text>
                ) : null}
              </View>

              {encrypt ? null : (
                <Text style={styles.body}>Backups are unencrypted unless you turn on encryption.</Text>
              )}
            </>
          ) : (
            <>
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>From Google Drive</Text>
                {driveAccount ? (
                  driveBackups === null ? (
                    busy === 'drive-list' || driveChecking ? (
                      <LoadingRow label="Loading backups…" />
                    ) : null
                  ) : driveBackups.length === 0 ? (
                    busy === 'drive-list' ? (
                      <LoadingRow label="Loading backups…" />
                    ) : (
                      <Text style={styles.emptyLine} accessibilityLiveRegion="polite">No Drive backups yet.</Text>
                    )
                  ) : (
                    <>
                    {busy === 'drive-list' ? (
                      <Text style={styles.emptyLine} accessibilityLiveRegion="polite">Loading backups…</Text>
                    ) : null}
                    <View style={styles.group}>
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
                                <Text style={styles.metaText}>{size}{encrypted ? ' · ' : ''}</Text>
                                {encrypted ? <Ionicons name="lock-closed" size={12} color={colors.textMuted} /> : null}
                                {encrypted ? <Text style={styles.metaText}> Encrypted</Text> : null}
                              </View>
                            </View>
                            {rowBusy
                              ? <ActivityIndicator color={colors.primary} />
                              : <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
                          </Pressable>
                        )
                      })}
                    </View>
                    </>
                  )
                ) : driveChecking ? (
                  <LoadingRow label="Checking Google Drive…" />
                ) : driveUnreachable ? (
                  <Text style={styles.emptyLine} accessibilityLiveRegion="polite">Couldn't reach Google Drive.</Text>
                ) : (
                  <View style={styles.group}>
                    <Pressable
                      onPress={connectForRestore}
                      disabled={disabled}
                      style={({ pressed }) => [styles.row, disabled && styles.disabled, pressed && styles.pressed]}
                      accessibilityRole="button"
                      accessibilityLabel="Connect Google Drive"
                      accessibilityState={{ disabled, busy: busy === 'drive-connect' }}
                    >
                      <Text style={[styles.rowTitle, styles.flex]}>Connect Google Drive</Text>
                      {busy === 'drive-connect'
                        ? <ActivityIndicator color={colors.primary} />
                        : <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
                    </Pressable>
                  </View>
                )}
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionLabel}>Other</Text>
                <View style={styles.group}>
                  <Pressable
                    onPress={pickFile}
                    disabled={disabled}
                    style={({ pressed }) => [styles.row, disabled && styles.disabled, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel="Choose a backup file"
                    accessibilityState={{ disabled, busy: busy === 'pick' || busy === 'preview' }}
                  >
                    <Text style={[styles.rowTitle, styles.flex]}>Choose a backup file…</Text>
                    {busy === 'pick' || busy === 'preview'
                      ? <ActivityIndicator color={colors.primary} />
                      : <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
                  </Pressable>
                </View>
                {busy === 'preview' ? (
                  <Text style={styles.body} accessibilityRole="progressbar" accessibilityLiveRegion="polite">
                    Checking backup…
                  </Text>
                ) : null}
              </View>

              {selected ? (
                <View style={styles.card}>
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
                    style={({ pressed }) => [styles.button, styles.secondaryButton, (disabled || !restorePassphrase) && styles.disabled, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel="Unlock backup"
                    accessibilityState={{ disabled: disabled || !restorePassphrase, busy: busy === 'unlock' }}
                  >
                    {busy === 'unlock' ? <ActivityIndicator color={colors.primary} /> : null}
                    <Text style={[styles.buttonText, styles.secondaryButtonText]}>Unlock</Text>
                  </Pressable>
                  {busy === 'unlock' ? (
                    <Text style={styles.body} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
                      Unlocking… {Math.round(progress * 100)}%
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {unlocked ? (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Backup preview</Text>
                  <Text style={styles.body}>Created {formatBackupDate(unlocked.header.createdAt)}</Text>
                  {Object.entries(BACKUP_TABLE_LABELS).map(([table, label]) => (
                    <View key={table} style={styles.previewRow}>
                      <Text style={styles.body}>{label}</Text>
                      <Text style={styles.count}>{unlocked.preview.counts[table as keyof typeof BACKUP_TABLE_LABELS].toLocaleString('en-IN')}</Text>
                    </View>
                  ))}
                  <Text style={styles.body}>
                    Transaction dates: {formatBackupDateRange(unlocked.preview.firstDate, unlocked.preview.lastDate)}
                  </Text>
                  <Pressable
                    onPress={confirmRestore}
                    disabled={disabled}
                    style={({ pressed }) => [styles.button, styles.destructive, disabled && styles.disabled, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel="Replace this phone's data with the backup"
                    accessibilityState={{ disabled, busy: busy === 'restore' }}
                  >
                    {busy === 'restore' ? <ActivityIndicator color={colors.onDanger} /> : null}
                    <Text style={styles.destructiveText}>{busy === 'restore' ? 'Replacing data…' : 'Replace everything'}</Text>
                  </Pressable>
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <PassphraseSheet
        visible={passphraseSheet}
        passphrase={passphrase}
        confirmation={confirmation}
        disabled={disabled}
        onChangePassphrase={setPassphrase}
        onChangeConfirmation={setConfirmation}
        onConfirm={confirmEncryption}
        onCancel={cancelEncryption}
      />
    </SafeAreaView>
  )
}

function LoadingRow({ label }: { label: string }) {
  const { colors, styles } = useThemedStyles(makeStyles)
  return (
    <View
      style={styles.group}
      accessible
      accessibilityRole="text"
      accessibilityLiveRegion="polite"
      accessibilityLabel={label}
    >
      <View style={styles.row}>
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.rowMessage}>{label}</Text>
      </View>
    </View>
  )
}

function StatusBanner({ status, email }: { status: BackupStatus; email: string | null }) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const title = statusTitle(status)
  const detail = statusDetail(status, email)
  const tone = status.tone
  const box = tone === 'ok' ? styles.bannerOk : tone === 'warn' ? styles.bannerWarn : styles.bannerNeutral
  const titleTone = tone === 'ok' ? styles.bannerTitleOk : tone === 'warn' ? styles.bannerTitleWarn : null
  const detailTone = tone === 'ok' ? styles.bannerDetailOk : tone === 'warn' ? styles.bannerDetailWarn : null
  const iconColor = tone === 'ok' ? colors.onCreditMuted : tone === 'warn' ? colors.onDebitMuted : colors.textMuted
  const icon: 'checkmark-circle' | 'warning-outline' | 'cloud-offline-outline' | 'cloud-upload-outline' =
    tone === 'ok' ? 'checkmark-circle'
      : tone === 'warn' ? 'warning-outline'
        : tone === 'unreachable' ? 'cloud-offline-outline'
          : 'cloud-upload-outline'
  return (
    <View
      style={[styles.banner, box]}
      accessible
      accessibilityRole="summary"
      accessibilityLiveRegion="polite"
      accessibilityLabel={detail ? `${title}. ${detail}` : title}
    >
      {tone === 'checking'
        ? <ActivityIndicator color={colors.textMuted} />
        : <Ionicons name={icon} size={22} color={iconColor} />}
      <View style={styles.bannerCopy}>
        <Text style={[styles.bannerTitle, titleTone]}>{title}</Text>
        {detail ? <Text style={[styles.bannerDetail, detailTone]}>{detail}</Text> : null}
      </View>
    </View>
  )
}

function PassphraseSheet({ visible, passphrase, confirmation, disabled, onChangePassphrase, onChangeConfirmation, onConfirm, onCancel }: {
  visible: boolean
  passphrase: string
  confirmation: string
  disabled: boolean
  onChangePassphrase: (value: string) => void
  onChangeConfirmation: (value: string) => void
  onConfirm: () => void
  onCancel: () => void
}) {
  const insets = useSafeAreaInsets()
  const { styles } = useThemedStyles(makeStyles)
  const validation = passphraseValidationMessage(passphrase, confirmation)
  const canSave = validation === null && !disabled
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      presentationStyle="overFullScreen"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onCancel}
    >
      <KeyboardAvoidingView style={styles.sheetRoot} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable
          style={styles.sheetBackdrop}
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Cancel"
        />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
          <View style={styles.grab} />
          <Text style={styles.sheetTitle}>Set a backup passphrase</Text>
          <Text style={styles.body}>
            At least {MIN_PASSPHRASE_LENGTH} characters. Finpal never stores it — if you forget it, the backup can't be opened.
          </Text>
          <PassphraseField label="Passphrase" value={passphrase} onChangeText={onChangePassphrase} disabled={disabled} />
          <PassphraseField label="Confirm passphrase" value={confirmation} onChangeText={onChangeConfirmation} disabled={disabled} />
          {(passphrase || confirmation) && validation ? (
            <Text style={styles.error} accessibilityLiveRegion="polite">{validation}</Text>
          ) : null}
          <Pressable
            onPress={onConfirm}
            disabled={!canSave}
            style={({ pressed }) => [styles.button, !canSave && styles.disabled, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Turn on encryption"
            accessibilityState={{ disabled: !canSave }}
          >
            <Text style={styles.buttonText}>Turn on encryption</Text>
          </Pressable>
          <Pressable
            onPress={onCancel}
            style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Cancel"
          >
            <Text style={styles.textButtonText}>Cancel</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

function PassphraseField({ label, value, onChangeText, disabled }: {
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
    backBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      minHeight: touchMin - 8,
      marginLeft: -space.sm,
      paddingRight: space.sm,
    },
    backText: { fontSize: font.body, color: colors.primary, fontWeight: '600' },
    heading: { fontSize: font.title, fontWeight: '700', color: colors.text },
    subheading: { fontSize: font.small, lineHeight: 20, color: colors.textMuted },
    scroll: { padding: space.lg, paddingBottom: space.xl, gap: space.lg },
    action: { gap: space.sm },
    section: { gap: space.sm },
    sectionLabel: {
      marginLeft: space.xs,
      fontSize: font.small,
      fontWeight: '700',
      color: colors.textMuted,
    },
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
    bannerCopy: { flex: 1, gap: 2 },
    bannerTitle: { fontSize: font.body, fontWeight: '700', color: colors.text },
    bannerTitleOk: { color: colors.onCreditMuted },
    bannerTitleWarn: { color: colors.onDebitMuted },
    bannerDetail: { fontSize: font.small, lineHeight: 20, color: colors.textMuted },
    bannerDetailOk: { color: colors.onCreditMuted },
    bannerDetailWarn: { color: colors.onDebitMuted },
    group: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      overflow: 'hidden',
    },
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
    rowTitle: { fontSize: font.body, fontWeight: '600', color: colors.text },
    rowDetail: { marginTop: 2, fontSize: font.caption, lineHeight: 18, color: colors.textMuted },
    rowMessage: { flex: 1, fontSize: font.small, lineHeight: 20, color: colors.textMuted },
    detailLine: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
    metaText: { fontSize: font.caption, color: colors.textMuted },
    accentLabel: { flex: 1, fontSize: font.body, fontWeight: '600', color: colors.primary },
    accountEmail: { flex: 1, fontSize: font.small, color: colors.textMuted },
    disconnectBtn: { minHeight: touchMin, justifyContent: 'center', paddingLeft: space.sm },
    disconnectText: { fontSize: font.body, fontWeight: '600', color: colors.danger },
    card: {
      padding: space.lg,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      gap: space.md,
    },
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
    button: {
      minHeight: touchMin,
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.sm,
    },
    buttonText: { fontSize: font.small, fontWeight: '700', color: colors.onPrimary },
    secondaryButton: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary },
    secondaryButtonText: { color: colors.primary },
    textButton: {
      minHeight: touchMin,
      alignItems: 'center',
      justifyContent: 'center',
    },
    textButtonText: { fontSize: font.body, fontWeight: '600', color: colors.primary },
    destructive: { backgroundColor: colors.danger },
    destructiveText: { fontSize: font.small, fontWeight: '700', color: colors.onDanger },
    disabled: { opacity: 0.5 },
    pressed: { opacity: 0.85 },
    previewRow: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
    count: { fontSize: font.small, fontWeight: '600', color: colors.text },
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
    grab: {
      alignSelf: 'center',
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      marginTop: space.sm,
    },
  })
}
