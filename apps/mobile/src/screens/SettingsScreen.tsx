import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Ionicons } from '@expo/vector-icons'
import { BottomSheet } from '../components/BottomSheet'
import { DEFAULT_AUTO_BACKUP_STATE } from '../backup/autoBackup'
import { loadAutoBackupState, subscribeAutoBackupState } from '../backup/autoBackupStore'
import { loadLastBackup } from '../backup/lastBackup'
import { backupAgeTitle, type LastBackup } from '../backup/status'
import type { SettingsStackParamList } from '../navigation'
import type { ThemeChoice } from '../appSettings'
import { useSmsConsent } from '../SmsConsentContext'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { showToursPrompt } from '../onboarding'
import { TourAnchor } from '../components/TourAnchor'
import { useTour } from '../TourContext'
import { notificationPrefsLabel } from '../notifications/prefs'
import { loadNotificationPrefs } from '../notifications/store'
import { bankTextRows, type BankTextRow } from '../sms/bankTexts'
import { needsSmsDisclosure } from '../sms/disclosure'
import { pumpSmsCapture } from '../sms/inbox'
import { recordDebugError } from '../debug/capture'
import { offerActivityStart } from '../offerActivityStart'
import { readSmsAccess } from '../sms/permissions'
import {
  loadAccountRecords,
  loadBudgetRecords,
  loadCategoryRecords,
  loadLabelRecords,
  loadSettings,
  loadSmsRules,
  updateSettings,
  type AppSettings,
} from '../storage'
import {
  ACCENTS,
  DARK_PALETTES,
  LIGHT_PALETTES,
  accentTokensFor,
  control,
  font,
  paletteById,
  radius,
  space,
  touchMin,
  type AccentId,
  type ColorScheme,
  type DarkPaletteId,
  type LightPaletteId,
  type PaletteId,
  type ThemeColors,
} from '../theme'
import { Button, Card, ListRow, Section, SegmentedControl } from '../ui'
import type { StartupView } from '../types'
import { describeReloadTiming, describeSmsReload } from '../sms/reloadLedger'
import { reloadSmsInbox } from '../sms/reloadInbox'
import { useAndroidBackPress } from '../useAndroidBackPress'

const PALETTE_PREVIEW_HEIGHT = 48
const SWATCH_SIZE = 24
const PROGRESS_HEIGHT = 8
const PALETTE_BAR_HEIGHT = 4
const PALETTE_DOT_SIZE = 8

type Props = {
  onStartupViewChange?: () => void
}

type ReloadProgress = {
  phase: 'reading' | 'booking' | 'linking'
  done: number
  total: number
}

/** A finished reload leaves on its own. A failure stays until the next reload. */
const RELOAD_SUMMARY_MS = 6_000

export function SettingsScreen({ onStartupViewChange }: Props) {
  const navigation =
    useNavigation<NativeStackNavigationProp<SettingsStackParamList, 'SettingsHome'>>()
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [autoBackup, setAutoBackup] = useState(DEFAULT_AUTO_BACKUP_STATE)
  const [lastBackup, setLastBackup] = useState<LastBackup | null>(null)
  const [reload, setReload] = useState<ReloadProgress | null>(null)
  const [reloadLines, setReloadLines] = useState<string[] | null>(null)
  const [sheet, setSheet] = useState<'startup' | 'appearance' | null>(null)
  const [counts, setCounts] = useState({
    categories: 0,
    accounts: 0,
    budgets: 0,
    labels: 0,
    rules: 0,
  })
  const [smsOn, setSmsOn] = useState<boolean | null>(null)
  const [notifyLabel, setNotifyLabel] = useState('Off')
  const reloadProgress = useRef<ReloadProgress>({ phase: 'reading', done: 0, total: 0 })
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reloadOnScreen = useRef(false)
  const reloadGeneration = useRef(0)
  /** True while startReload is waiting on the disclosure, so a second tap does not start another. */
  const reloadGate = useRef(false)
  /** Success copy is cleared on a timer and on blur. A failure stays until the next reload. */
  const reloadSummaryKind = useRef<'success' | 'error' | null>(null)
  const mounted = useRef(true)
  const { styles } = useThemedStyles(makeStyles)
  const { appearance, scheme, themeLight, themeDark, setAppearance, setPalette, setAccent } =
    useTheme()
  const { requestSmsWithDisclosure } = useSmsConsent()

  useFocusEffect(
    useCallback(() => {
      let active = true
      let notified = false
      const unsubscribe = subscribeAutoBackupState((state) => {
        notified = true
        if (active) setAutoBackup(state)
      })
      void loadAutoBackupState().then((state) => {
        if (active && !notified) setAutoBackup(state)
      })
      void loadLastBackup().then((record) => {
        if (active) setLastBackup(record)
      })
      return () => {
        active = false
        unsubscribe()
      }
    }, []),
  )

  useFocusEffect(
    useCallback(() => {
      void loadSettings().then(setSettings)
      void readSmsAccess().then((access) => {
        setSmsOn(access.platform === 'android' ? access.receive && access.read : null)
      })
      void loadNotificationPrefs().then((prefs) => setNotifyLabel(notificationPrefsLabel(prefs)))
      void Promise.all([
        loadCategoryRecords(),
        loadAccountRecords(),
        loadBudgetRecords(),
        loadLabelRecords(),
        loadSmsRules(),
      ]).then(([categories, accounts, budgets, labels, rules]) => {
        setCounts({
          categories: categories.length,
          accounts: accounts.length,
          budgets: budgets.length,
          labels: labels.length,
          rules: rules.length,
        })
      })
    }, []),
  )

  const clearReloadTimer = useCallback(() => {
    if (reloadTimer.current == null) return
    clearTimeout(reloadTimer.current)
    reloadTimer.current = null
  }, [])

  const scheduleReloadSummary = useCallback(() => {
    clearReloadTimer()
    if (reloadSummaryKind.current !== 'success' || !reloadOnScreen.current) return
    reloadTimer.current = setTimeout(() => {
      reloadTimer.current = null
      reloadSummaryKind.current = null
      if (mounted.current) setReloadLines(null)
    }, RELOAD_SUMMARY_MS)
  }, [clearReloadTimer])

  const presentReloadSummary = useCallback(
    (lines: string[], autoDismiss: boolean) => {
      if (!mounted.current) return
      clearReloadTimer()
      setReload(null)
      setReloadLines(lines)
      reloadSummaryKind.current = autoDismiss ? 'success' : 'error'
      if (autoDismiss) scheduleReloadSummary()
    },
    [clearReloadTimer, scheduleReloadSummary],
  )

  useFocusEffect(
    useCallback(() => {
      reloadOnScreen.current = true
      scheduleReloadSummary()
      return () => {
        reloadOnScreen.current = false
        clearReloadTimer()
        // A failure stays up so it is still there on the way back. Success does not.
        if (reloadSummaryKind.current === 'error') return
        reloadSummaryKind.current = null
        if (mounted.current) setReloadLines(null)
      }
    }, [clearReloadTimer, scheduleReloadSummary]),
  )

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      clearReloadTimer()
    }
  }, [clearReloadTimer])

  // Getting started ends on the Tours row near the bottom of the list.
  const scrollRef = useRef<ScrollView>(null)
  const { step: tourStep } = useTour()
  const showToursRow = tourStep?.anchor === 'settings-tours'
  useEffect(() => {
    if (showToursRow) scrollRef.current?.scrollToEnd({ animated: false })
  }, [showToursRow])

  const hideToursPrompt = useCallback(async () => {
    setSettings(await updateSettings({ tourPromptDismissed: true }))
  }, [])

  const openTours = useCallback(async () => {
    const next = await updateSettings({ tourSeen: true })
    setSettings(next)
    navigation.navigate('Tours')
  }, [navigation])

  useAndroidBackPress(
    useCallback(() => {
      if (sheet) {
        setSheet(null)
        return true
      }
      navigation.getParent()?.navigate('Activity' as never)
      return true
    }, [navigation, sheet]),
  )

  const setStartup = useCallback(
    async (startupView: StartupView) => {
      const next = await updateSettings({ startupView })
      setSettings(next)
      onStartupViewChange?.()
    },
    [onStartupViewChange],
  )

  const reloading = reload != null
  const progress = reload && reload.total > 0 ? Math.min(1, reload.done / reload.total) : 0

  const startReload = useCallback(async () => {
    if (reload && reload.done < reload.total) return
    if (reloadGate.current) return
    reloadGate.current = true
    try {
      // reloadSmsInbox calls requestSmsAccess itself when read access is missing.
      if (Platform.OS === 'android') {
        const access = await readSmsAccess()
        if (needsSmsDisclosure(access)) {
          const consent = await requestSmsWithDisclosure()
          if (consent.kind !== 'granted') {
            Alert.alert(
              'Bank texts were not read',
              'Allow SMS access in Customize → Privacy to reload.',
            )
            return
          }
          pumpSmsCapture()
          setSmsOn(true)
        }
      }
    } catch (error) {
      recordDebugError(error, 'js')
      Alert.alert('Could not ask for SMS access', 'Try again, or allow it in Customize → Privacy.')
      return
    } finally {
      reloadGate.current = false
    }
    Alert.alert(
      'Reload messages?',
      'Bank texts on this phone are read again. Entries that came from SMS are rebuilt, keeping your edits. Entries you typed stay.\n\nCodes, offers, wallet alerts, and summaries are skipped. A review stays in Activity until you confirm it. Nothing is uploaded.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reload',
          onPress: () => {
            const generation = ++reloadGeneration.current
            clearReloadTimer()
            reloadSummaryKind.current = null
            setReloadLines(null)
            reloadProgress.current = { phase: 'reading', done: 0, total: 0 }
            setReload(reloadProgress.current)
            void reloadSmsInbox((next) => {
              if (!mounted.current || generation !== reloadGeneration.current) return
              reloadProgress.current = {
                phase: next.phase ?? 'booking',
                done: next.done,
                total: next.total,
              }
              setReload(reloadProgress.current)
            })
              .then((outcome) => {
                if (generation !== reloadGeneration.current) return
                const lines = describeSmsReload(outcome.source, outcome.counts)
                presentReloadSummary(
                  outcome.timing ? [...lines, describeReloadTiming(outcome.timing)] : lines,
                  true,
                )
                // After the reload, not before it, so one tap never stacks two dialogs.
                if (mounted.current) void offerActivityStart({ onSettings: setSettings })
              })
              .catch(() => {
                if (generation !== reloadGeneration.current) return
                presentReloadSummary(
                  [
                    'Reload stopped before it finished. Allow SMS access in Privacy if this phone blocked it, then try again.',
                  ],
                  false,
                )
              })
          },
        },
      ],
    )
  }, [clearReloadTimer, presentReloadSummary, reload, requestSmsWithDisclosure])

  const progressLabel = !reload
    ? ''
    : reload.total === 0
      ? 'Opening the inbox…'
      : reload.phase === 'reading'
        ? `Reading message ${reload.done.toLocaleString('en-IN')} of ${reload.total.toLocaleString('en-IN')}`
        : reload.phase === 'linking'
          ? `Linking accounts: ${reload.done.toLocaleString('en-IN')} of ${reload.total.toLocaleString('en-IN')} messages`
          : `Processed ${reload.done.toLocaleString('en-IN')} of ${reload.total.toLocaleString('en-IN')} messages`
  const textPlatform =
    Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'other'
  const autoBackupTime = autoBackup.lastSuccessAt
    ? `last ${new Date(autoBackup.lastSuccessAt).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      })}`
    : 'not yet'
  const backupDetail = autoBackup.lastError
    ? 'Backup needs attention'
    : autoBackup.frequency === 'off'
      ? lastBackup
        ? backupAgeTitle(lastBackup.at, new Date())
        : 'Google Drive or this phone'
      : `${autoBackup.frequency === 'daily' ? 'Daily' : 'Weekly'} · ${autoBackupTime}`

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.heading}>Customize</Text>
      </View>

      {settings && showToursPrompt(settings) ? (
        <View style={styles.prompt}>
          <Text style={styles.cardTitle}>Take a short tour</Text>
          <Text style={styles.cardBody}>
            Accounts, budgets, transfers, and how to log an expense.
          </Text>
          <View style={styles.promptActions}>
            <Button
              size="sm"
              label="Show tours"
              onPress={() => void openTours()}
              accessibilityLabel="Show tours"
              style={styles.promptPrimary}
            />
            {/* Body-colored dismiss. Button `text` is always primary. */}
            <Pressable
              onPress={() => void hideToursPrompt()}
              style={styles.promptQuiet}
              accessibilityRole="button"
              accessibilityLabel="Don't show again"
            >
              <Text style={styles.promptQuietText}>Don't show again</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <ScrollView
        ref={scrollRef}
        style={styles.scrollView}
        contentContainerStyle={styles.scroll}
        onContentSizeChange={() => {
          if (showToursRow) scrollRef.current?.scrollToEnd({ animated: false })
        }}
      >
        <Text style={styles.lead}>
          The shape of this ledger. Nothing leaves this phone unless you back it up.
        </Text>

        <Section title="Ledger" style={styles.groupSection}>
          <Card padded={false}>
            <ListRow
              title="Categories"
              value={String(counts.categories)}
              onPress={() => navigation.navigate('Categories')}
              accessibilityLabel="Categories"
              divider
            />
            <ListRow
              title="Accounts"
              value={String(counts.accounts)}
              onPress={() => navigation.navigate('Accounts')}
              accessibilityLabel="Accounts"
              divider
            />
            <ListRow
              title="Budgets"
              subtitle="Create budgets and choose which ones show on Activity"
              value={String(counts.budgets)}
              onPress={() => navigation.navigate('Budgets')}
              accessibilityLabel="Budgets"
              divider
            />
            <ListRow
              title="Recurring"
              subtitle="Rent, subscriptions, EMIs and bills that repeat"
              onPress={() => navigation.navigate('Recurring')}
              accessibilityLabel="Recurring"
              divider
            />
            <ListRow
              title="Labels"
              value={String(counts.labels)}
              onPress={() => navigation.navigate('Labels')}
              accessibilityLabel="Labels"
              divider
            />
            <ListRow
              title="Lists"
              subtitle="Filters you saved from Activity"
              onPress={() => navigation.navigate('Lists')}
              accessibilityLabel="Lists"
              divider
            />
            <ListRow
              title="Activity cards"
              subtitle="Choose what sits above your transactions, and in what order"
              onPress={() => navigation.navigate('ActivityCards')}
              accessibilityLabel="Activity cards"
              divider
            />
            <ListRow
              title="Backup & restore"
              subtitle={backupDetail}
              onPress={() => navigation.navigate('Backup')}
              accessibilityLabel="Backup & restore"
              divider
            />
            <ListRow
              title="Send to finpal.site"
              subtitle="Tax totals as a locked file for the website's calculators"
              onPress={() => navigation.navigate('Handoff')}
              accessibilityLabel="Send to finpal.site"
            />
          </Card>
        </Section>

        <Section title="Bank texts" style={styles.groupSection}>
          <Card padded={false}>
            {bankTextRows(textPlatform).map((row, index, rows) => (
              <BankTextRowView
                key={row}
                row={row}
                smsOn={smsOn}
                rules={counts.rules}
                notifyLabel={notifyLabel}
                divider={index < rows.length - 1 || reload != null || reloadLines != null}
                onShortcuts={() => navigation.navigate('Shortcuts')}
                onPrivacy={() => navigation.navigate('Privacy')}
                onRules={() => navigation.navigate('SmsRules')}
                onNotifications={() => navigation.navigate('Notifications')}
                onReload={() => void startReload()}
              />
            ))}
            {reload ? (
              <View style={styles.reloadStatus} accessibilityRole="progressbar">
                <View style={styles.progressTrack}>
                  <View
                    style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]}
                  />
                </View>
                <Text style={styles.progressLabel}>{progressLabel}</Text>
              </View>
            ) : reloadLines ? (
              <View style={styles.reloadStatus}>
                {reloadLines.map((line) => (
                  <Text key={line} style={styles.reloadNote}>
                    {line}
                  </Text>
                ))}
              </View>
            ) : null}
          </Card>
        </Section>

        <Section title="App" style={styles.groupSection}>
          <Card padded={false}>
            <ListRow
              title="Opens to"
              value={settings?.startupView === 'activity' ? 'Activity' : 'Add'}
              onPress={() => setSheet('startup')}
              accessibilityLabel="Opens to"
              divider
            />
            <ListRow
              title="Appearance"
              subtitle={appearanceDetail(scheme, scheme === 'light' ? themeLight : themeDark)}
              value={appearance === 'system' ? 'System' : appearance === 'light' ? 'Light' : 'Dark'}
              onPress={() => setSheet('appearance')}
              accessibilityLabel="Appearance"
              divider
            />
            <ListRow
              title="Privacy"
              onPress={() => navigation.navigate('Privacy')}
              accessibilityLabel="Privacy"
              divider
            />
            <TourAnchor id="settings-tours">
              <ListRow
                title="Tours"
                onPress={() => void openTours()}
                accessibilityLabel="Tours"
                divider
              />
            </TourAnchor>
            <ListRow
              title="Calculators"
              subtitle="finpal.site"
              onPress={() => void Linking.openURL('https://finpal.site')}
              accessibilityLabel="Calculators"
            />
          </Card>
        </Section>
      </ScrollView>

      <BottomSheet visible={sheet != null} onClose={() => setSheet(null)} scroll inline>
        {sheet === 'startup' ? (
          <>
            <Text style={styles.sheetTitle}>Opens to</Text>
            <SegmentedControl
              style={styles.sheetSegment}
              options={[
                { value: 'entry', label: 'Add' },
                { value: 'activity', label: 'Activity' },
              ]}
              value={settings?.startupView ?? 'entry'}
              onChange={(value) => void setStartup(value)}
            />
          </>
        ) : (
          <>
            <Text style={styles.sheetTitle}>Appearance</Text>
            <SegmentedControl
              style={styles.sheetSegment}
              options={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
              value={appearance}
              onChange={setAppearance}
            />
            <ThemeChoices
              scheme={scheme}
              choice={scheme === 'light' ? themeLight : themeDark}
              onPalette={(id) => setPalette(scheme, id)}
              onAccent={(id) => setAccent(scheme, id)}
            />
          </>
        )}
      </BottomSheet>
    </SafeAreaView>
  )
}

function BankTextRowView({
  row,
  smsOn,
  rules,
  notifyLabel,
  divider,
  onShortcuts,
  onPrivacy,
  onRules,
  onNotifications,
  onReload,
}: {
  row: BankTextRow
  smsOn: boolean | null
  rules: number
  notifyLabel: string
  divider: boolean
  onShortcuts: () => void
  onPrivacy: () => void
  onRules: () => void
  onNotifications: () => void
  onReload: () => void
}) {
  const { colors } = useTheme()
  if (row === 'shortcuts') {
    return (
      <ListRow
        title="Shortcuts"
        subtitle="When a new bank text arrives"
        onPress={onShortcuts}
        accessibilityLabel="Shortcuts"
        divider={divider}
      />
    )
  }
  if (row === 'sms-access') {
    return (
      <ListRow
        title="SMS access"
        subtitle="Read bank texts on this phone"
        value={smsOn == null ? undefined : smsOn ? 'On' : 'Off'}
        onPress={onPrivacy}
        accessibilityLabel="SMS access"
        divider={divider}
      />
    )
  }
  if (row === 'rules') {
    return (
      <ListRow
        title="Rules"
        subtitle="If a text matches, set the category or name"
        value={String(rules)}
        onPress={onRules}
        accessibilityLabel="Rules"
        divider={divider}
      />
    )
  }
  if (row === 'notifications') {
    return (
      <ListRow
        title="Notifications"
        subtitle="Alerts for parsed bank texts"
        value={notifyLabel}
        onPress={onNotifications}
        accessibilityLabel="Notifications"
        divider={divider}
      />
    )
  }
  return (
    <ListRow
      title="Reload texts"
      subtitle="Rebuilds SMS entries, keeping your edits. Entries you typed stay."
      trailing={<Ionicons name="refresh" size={18} color={colors.textMuted} />}
      onPress={onReload}
      accessibilityLabel="Reload texts"
      divider={divider}
    />
  )
}

function appearanceDetail(
  scheme: ColorScheme,
  choice: { palette: PaletteId; accent: AccentId },
): string {
  const palette = paletteById(choice.palette)
  const accent = ACCENTS.find((item) => item.id === choice.accent)
  const schemeName = scheme === 'light' ? 'Light' : 'Dark'
  return `${schemeName} · ${palette.name}, ${accent?.name ?? 'Teal'}`
}

function ThemeChoices({
  scheme,
  choice,
  onPalette,
  onAccent,
}: {
  scheme: ColorScheme
  choice: ThemeChoice<LightPaletteId> | ThemeChoice<DarkPaletteId>
  onPalette: (id: PaletteId) => void
  onAccent: (id: AccentId) => void
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const palettes = scheme === 'light' ? LIGHT_PALETTES : DARK_PALETTES
  const active = palettes.find((palette) => palette.id === choice.palette) ?? palettes[0]!
  return (
    <View style={styles.themeSection}>
      <View style={styles.themeBlock}>
        <Text style={styles.accentLabel}>Theme</Text>
        <View style={styles.paletteRow} accessibilityRole="radiogroup" accessibilityLabel="Theme">
          {palettes.map((palette) => {
            const on = palette.id === choice.palette
            // The open palette shows its real accent. Others preview the accent
            // picking them would keep: the chosen one, or that palette's suggestion.
            const dotAccent = on || choice.accentChosen ? choice.accent : palette.suggestedAccent
            const dot = accentTokensFor(palette.id, dotAccent).primary
            return (
              <Pressable
                key={palette.id}
                onPress={() => onPalette(palette.id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={palette.name}
                style={styles.paletteHit}
              >
                <View
                  style={[
                    styles.palettePreview,
                    {
                      backgroundColor: palette.colors.background,
                      borderColor: on ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <View style={[styles.paletteChip, { backgroundColor: palette.colors.surface }]}>
                    <View style={[styles.paletteBar, { backgroundColor: palette.colors.text }]} />
                  </View>
                  <View style={[styles.paletteDot, { backgroundColor: dot }]} />
                </View>
                <Text style={[styles.paletteLabel, on && styles.paletteLabelOn]} numberOfLines={1}>
                  {palette.name}
                </Text>
              </Pressable>
            )
          })}
        </View>
      </View>
      <View style={styles.themeBlock}>
        <Text style={styles.accentLabel}>Accent</Text>
        <View
          style={[
            styles.swatchRow,
            { backgroundColor: active.colors.background, borderColor: active.colors.border },
          ]}
          accessibilityRole="radiogroup"
          accessibilityLabel="Accent"
        >
          {ACCENTS.map((accent) => {
            const tokens = accentTokensFor(active.id, accent.id)
            const on = accent.id === choice.accent
            return (
              <Pressable
                key={accent.id}
                onPress={() => onAccent(accent.id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${accent.name} accent`}
                style={styles.swatchHit}
              >
                <View style={[styles.swatchRing, on && { borderColor: active.colors.text }]}>
                  <View style={[styles.swatch, { backgroundColor: tokens.primary }]}>
                    {on ? <Ionicons name="checkmark" size={14} color={tokens.onPrimary} /> : null}
                  </View>
                </View>
              </Pressable>
            )
          })}
        </View>
      </View>
      <Text style={styles.themeHint}>
        {scheme === 'light'
          ? 'Switch to Dark to change its look'
          : 'Switch to Light to change its look'}
      </Text>
    </View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
      paddingBottom: space.sm,
      backgroundColor: colors.background,
      gap: space.xs,
    },
    lead: {
      marginHorizontal: space.lg,
      marginBottom: space.sm,
      color: colors.textMuted,
      fontSize: font.small,
      lineHeight: 20,
    },
    groupSection: {
      marginHorizontal: space.lg,
      marginTop: space.lg,
    },
    reloadStatus: {
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      gap: space.sm,
    },
    reloadNote: {
      color: colors.text,
      fontSize: font.small,
      lineHeight: 20,
    },
    sheetTitle: { fontSize: font.body, fontWeight: '700', color: colors.text },
    sheetSegment: { marginTop: space.sm },
    progressTrack: {
      height: PROGRESS_HEIGHT,
      borderRadius: radius.xs,
      backgroundColor: colors.segmentTrack,
      overflow: 'hidden',
    },
    progressFill: {
      height: PROGRESS_HEIGHT,
      borderRadius: radius.xs,
      backgroundColor: colors.primary,
    },
    progressLabel: {
      fontSize: font.small,
      color: colors.textMuted,
    },
    heading: {
      fontSize: font.title,
      fontWeight: '700',
      color: colors.text,
    },
    scrollView: {
      flex: 1,
    },
    scroll: {
      paddingBottom: space.xl,
    },
    prompt: {
      marginHorizontal: space.lg,
      marginTop: space.lg,
      padding: space.lg,
      borderRadius: radius.lg,
      backgroundColor: colors.primaryMuted,
      gap: space.sm,
    },
    promptActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      marginTop: space.xs,
    },
    promptPrimary: {
      alignSelf: 'center',
    },
    promptQuiet: {
      minHeight: control.back,
      paddingHorizontal: space.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    promptQuietText: {
      fontSize: font.small,
      fontWeight: '600',
      color: colors.text,
    },
    cardTitle: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    cardBody: {
      fontSize: font.small,
      lineHeight: 20,
      color: colors.textMuted,
    },
    themeSection: {
      marginTop: space.md,
      gap: space.md,
    },
    themeBlock: {
      gap: space.xs,
    },
    paletteRow: {
      flexDirection: 'row',
      gap: space.sm,
    },
    paletteHit: {
      flex: 1,
      minWidth: 0,
      alignItems: 'center',
      gap: space.xs,
    },
    palettePreview: {
      alignSelf: 'stretch',
      height: PALETTE_PREVIEW_HEIGHT,
      borderRadius: radius.md,
      borderWidth: 2,
      paddingHorizontal: space.xs,
      paddingVertical: space.sm,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.xs,
    },
    paletteChip: {
      flex: 1,
      // Miniature card inside the theme preview. No token is 26.
      height: 26,
      borderRadius: radius.xs,
      justifyContent: 'center',
      paddingHorizontal: space.xs,
    },
    paletteBar: {
      height: PALETTE_BAR_HEIGHT,
      width: '72%',
      borderRadius: radius.xs,
    },
    paletteDot: {
      width: PALETTE_DOT_SIZE,
      height: PALETTE_DOT_SIZE,
      borderRadius: radius.xs,
    },
    paletteLabel: {
      fontSize: font.caption,
      fontWeight: '600',
      color: colors.textMuted,
      textAlign: 'center',
    },
    paletteLabelOn: {
      color: colors.text,
      fontWeight: '700',
    },
    themeHint: {
      fontSize: font.caption,
      color: colors.textMuted,
    },
    accentLabel: {
      fontSize: font.caption,
      fontWeight: '600',
      color: colors.text,
    },
    swatchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
    },
    swatchHit: {
      flex: 1,
      minHeight: touchMin,
      alignItems: 'center',
      justifyContent: 'center',
    },
    swatchRing: {
      // Accent ring. 32 keeps a 2pt gap around the 24pt swatch.
      width: 32,
      height: 32,
      borderRadius: radius.xl,
      borderWidth: 2,
      borderColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    swatch: {
      width: SWATCH_SIZE,
      height: SWATCH_SIZE,
      borderRadius: radius.lg,
      alignItems: 'center',
      justifyContent: 'center',
    },
  })
}
