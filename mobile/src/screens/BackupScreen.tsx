import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { usePreventRemove } from '@react-navigation/native'
import { Ionicons } from '@expo/vector-icons'
import { cleanupOldBackupFiles, pickBackupFile, previewBackup, restoreBackup, saveBackupToFolder, shareBackup, type PickedBackupFile } from '../backup/device'
import { BackupError, MIN_PASSPHRASE_LENGTH, PRE_RELEASE_BACKUP_MESSAGE, isEncrypted, readBackupHeader } from '../backup/format'
import {
  BACKUP_TABLE_LABELS,
  backupErrorMessage,
  formatBackupDate,
  formatBackupDateRange,
  passphraseValidationMessage,
} from '../backup/messages'
import { BASELINE_SCHEMA_VERSION, SCHEMA_VERSION } from '../db/schema'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = { onBack: () => void }
type Operation = 'save' | 'share' | 'pick' | 'preview' | 'unlock' | 'restore'

export function BackupScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const [encrypt, setEncrypt] = useState(false)
  const [passphrase, setPassphrase] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [savedMessage, setSavedMessage] = useState<string | null>(null)
  const [restorePassphrase, setRestorePassphrase] = useState('')
  const [selected, setSelected] = useState<PickedBackupFile | null>(null)
  const [unlocked, setUnlocked] = useState<Awaited<ReturnType<typeof previewBackup>> | null>(null)
  const [busy, setBusy] = useState<Operation | null>(null)
  const [progress, setProgress] = useState(0)
  const [restoreComplete, setRestoreComplete] = useState(false)
  const working = useRef(false)
  const disabled = busy !== null || restoreComplete
  const validation = encrypt ? passphraseValidationMessage(passphrase, confirmation) : null

  useEffect(() => { cleanupOldBackupFiles() }, [])
  // Wipe plaintext bytes when the preview is discarded or the screen unmounts.
  useEffect(() => () => { unlocked?.contents.dbBytes.fill(0) }, [unlocked])

  // Keep the screen mounted during work and until restart if reload fails.
  usePreventRemove(disabled, () => {})
  useAndroidBackPress(
    useCallback(() => {
      if (!working.current && !restoreComplete) onBack()
      return true
    }, [onBack, restoreComplete]),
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
      Alert.alert('Backup & restore', backupErrorMessage(error))
    } finally {
      working.current = false
      setBusy(null)
    }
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
      } else {
        await shareBackup(options)
      }
      setPassphrase('')
      setConfirmation('')
    })
  }

  function pickFile() {
    void run('pick', async () => {
      const file = await pickBackupFile()
      if (!file) return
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

  if (restoreComplete) return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.heading}>Backup & restore</Text>
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.body} accessibilityLiveRegion="polite">
          Restore complete. Close Finpal completely and open it again.
        </Text>
      </ScrollView>
    </SafeAreaView>
  )

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          disabled={disabled}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back to customize"
          accessibilityState={{ disabled }}
        >
          <Ionicons name="chevron-back" size={22} color={colors.primary} />
          <Text style={styles.backText}>Customize</Text>
        </Pressable>
        <Text style={styles.heading}>Backup & restore</Text>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.body}>
            Your data lives only on this phone. Export a backup file and save it somewhere safe
            (Files, Google Drive, iCloud Drive, email). Finpal never uploads it.
          </Text>
          <Text style={styles.body}>
            Backups are unencrypted unless you turn on passphrase encryption below.
          </Text>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Export</Text>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Encrypt with a passphrase</Text>
              <Switch
                value={encrypt}
                onValueChange={(value) => {
                  if (working.current) return
                  setEncrypt(value)
                  setPassphrase('')
                  setConfirmation('')
                }}
                disabled={disabled}
                trackColor={{ false: colors.segmentTrack, true: colors.primary }}
                thumbColor={encrypt ? colors.onPrimary : colors.knob}
                accessibilityLabel="Encrypt with a passphrase"
              />
            </View>
            {encrypt ? (
              <>
                <Text style={styles.body}>
                  Choose a passphrase with at least {MIN_PASSPHRASE_LENGTH} characters. A longer phrase is safer.
                </Text>
                <PassphraseField label="Passphrase" value={passphrase} onChangeText={setPassphrase} disabled={disabled} />
                <PassphraseField label="Confirm passphrase" value={confirmation} onChangeText={setConfirmation} disabled={disabled} />
                {(passphrase || confirmation) && validation ? (
                  <Text style={styles.error} accessibilityLiveRegion="polite">{validation}</Text>
                ) : null}
              </>
            ) : null}
            {Platform.OS === 'android' ? (
              <Pressable
                onPress={() => exportFile('save')}
                disabled={disabled || validation !== null}
                style={({ pressed }) => [styles.button, (disabled || validation !== null) && styles.disabled, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Save to phone"
                accessibilityState={{ disabled: disabled || validation !== null, busy: busy === 'save' }}
              >
                {busy === 'save' ? <ActivityIndicator color={colors.onPrimary} /> : null}
                <Text style={styles.buttonText}>Save to phone</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => exportFile('share')}
              disabled={disabled || validation !== null}
              style={({ pressed }) => [styles.button, Platform.OS === 'android' && styles.secondaryButton, (disabled || validation !== null) && styles.disabled, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={Platform.OS === 'android' ? 'Send to another app' : 'Export backup'}
              accessibilityState={{ disabled: disabled || validation !== null, busy: busy === 'share' }}
            >
              {busy === 'share' ? <ActivityIndicator color={Platform.OS === 'android' ? colors.primary : colors.onPrimary} /> : null}
              <Text style={[styles.buttonText, Platform.OS === 'android' && styles.secondaryButtonText]}>
                {Platform.OS === 'android' ? 'Send to another app' : 'Export backup'}
              </Text>
            </Pressable>
            <Text style={styles.body}>
              {Platform.OS === 'ios'
                ? 'To keep it on this iPhone, choose Save to Files.'
                : 'For example Google Drive or email.'}
            </Text>
            {savedMessage ? <Text style={styles.body} accessibilityLiveRegion="polite">{savedMessage}</Text> : null}
            <Text style={styles.body}>
              {encrypt
                ? "If you forget the passphrase, the backup can't be opened."
                : 'Anyone with this file can read your transactions and saved bank texts. Store it somewhere private.'}
            </Text>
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

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Restore</Text>
            <Text style={styles.body}>Choose a Finpal backup file. You can review it before replacing your data.</Text>
            <Pressable
              onPress={pickFile}
              disabled={disabled}
              style={({ pressed }) => [styles.button, disabled && styles.disabled, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Restore from file"
              accessibilityState={{ disabled, busy: busy === 'pick' || busy === 'preview' }}
            >
              {busy === 'pick' || busy === 'preview' ? <ActivityIndicator color={colors.onPrimary} /> : null}
              <Text style={styles.buttonText}>Restore from file</Text>
            </Pressable>
            {busy === 'preview' ? (
              <Text style={styles.body} accessibilityRole="progressbar" accessibilityLiveRegion="polite">
                Checking backup…
              </Text>
            ) : null}
            {selected ? (
              <>
                <Text style={styles.body}>{selected.name}</Text>
                <PassphraseField label="Backup passphrase" value={restorePassphrase} onChangeText={setRestorePassphrase} disabled={disabled} />
                <Pressable
                  onPress={unlockFile}
                  disabled={disabled || !restorePassphrase}
                  style={({ pressed }) => [styles.button, (disabled || !restorePassphrase) && styles.disabled, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel="Unlock backup"
                  accessibilityState={{ disabled: disabled || !restorePassphrase, busy: busy === 'unlock' }}
                >
                  {busy === 'unlock' ? <ActivityIndicator color={colors.onPrimary} /> : null}
                  <Text style={styles.buttonText}>Unlock</Text>
                </Pressable>
                {busy === 'unlock' ? (
                  <Text style={styles.body} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
                    Unlocking… {Math.round(progress * 100)}%
                  </Text>
                ) : null}
              </>
            ) : null}
          </View>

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
                <Text style={styles.destructiveText}>{busy === 'restore' ? 'Replacing data…' : 'Replace with backup'}</Text>
              </Pressable>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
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
    scroll: { padding: space.lg, paddingBottom: space.xl, gap: space.lg },
    card: {
      padding: space.lg,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      gap: space.md,
    },
    cardTitle: { fontSize: font.body, fontWeight: '600', color: colors.text },
    body: { fontSize: font.small, lineHeight: 20, color: colors.textMuted },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
    switchLabel: { flex: 1, fontSize: font.small, fontWeight: '600', color: colors.text },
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
    destructive: { backgroundColor: colors.danger },
    destructiveText: { fontSize: font.small, fontWeight: '700', color: colors.onDanger },
    disabled: { opacity: 0.5 },
    pressed: { opacity: 0.85 },
    previewRow: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
    count: { fontSize: font.small, fontWeight: '600', color: colors.text },
  })
}
