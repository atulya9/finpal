import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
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
import { useTheme, useThemedStyles } from '../ThemeContext'
import { showTutorialPrompt } from '../onboarding'
import { notificationPrefsLabel } from '../notifications/prefs'
import { loadNotificationPrefs } from '../notifications/store'
import { bankTextRows, type BankTextRow } from '../sms/bankTexts'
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
  font,
  paletteById,
  radius,
  space,
  touchMin,
  type AccentId,
  type AppearancePreference,
  type ColorScheme,
  type DarkPaletteId,
  type LightPaletteId,
  type PaletteId,
  type ThemeColors,
} from '../theme'
import type { StartupView } from '../types'
import { describeSmsReload } from '../sms/reloadLedger'
import { reloadSmsInbox } from '../sms/reloadInbox'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  onStartupViewChange?: () => void
}

type ReloadProgress = {
  phase: 'reading' | 'booking'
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
  /** Success copy is cleared on a timer and on blur. A failure stays until the next reload. */
  const reloadSummaryKind = useRef<'success' | 'error' | null>(null)
  const mounted = useRef(true)
  const { colors, styles } = useThemedStyles(makeStyles)
  const {
    appearance,
    scheme,
    themeLight,
    themeDark,
    setAppearance,
    setPalette,
    setAccent,
  } = useTheme()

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
      return () => { active = false; unsubscribe() }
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

  const presentReloadSummary = useCallback((lines: string[], autoDismiss: boolean) => {
    if (!mounted.current) return
    clearReloadTimer()
    setReload(null)
    setReloadLines(lines)
    reloadSummaryKind.current = autoDismiss ? 'success' : 'error'
    if (autoDismiss) scheduleReloadSummary()
  }, [clearReloadTimer, scheduleReloadSummary])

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

  const hideTutorialPrompt = useCallback(async () => {
    setSettings(await updateSettings({ tutorialPromptDismissed: true }))
  }, [])

  const openTutorial = useCallback(async () => {
    const next = await updateSettings({ tutorialSeen: true })
    setSettings(next)
    navigation.navigate('Tutorial')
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

  const startReload = useCallback(() => {
    if (reload && reload.done < reload.total) return
    Alert.alert(
      'Reload messages?',
      'Bank texts on this phone are read again. Entries that came from SMS are replaced. Entries you typed stay.\n\nCodes, offers, wallet alerts, and summaries are skipped. A review stays in Activity until you confirm it. Nothing is uploaded.',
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
                presentReloadSummary(describeSmsReload(outcome.source, outcome.counts), true)
              })
              .catch(() => {
                if (generation !== reloadGeneration.current) return
                presentReloadSummary([
                  'Reload stopped before it finished. Allow SMS access in Privacy if this phone blocked it, then try again.',
                ], false)
              })
          },
        },
      ],
    )
  }, [clearReloadTimer, presentReloadSummary, reload])

  const progressLabel = !reload
    ? ''
    : reload.total === 0
      ? 'Opening the inbox…'
      : reload.phase === 'reading'
        ? `Reading message ${reload.done.toLocaleString('en-IN')} of ${reload.total.toLocaleString('en-IN')}`
        : `Processed ${reload.done.toLocaleString('en-IN')} of ${reload.total.toLocaleString('en-IN')} messages`
  const textPlatform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'other'
  const autoBackupTime = autoBackup.lastSuccessAt
    ? `last ${new Date(autoBackup.lastSuccessAt).toLocaleString('en-IN', {
      day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
    })}`
    : 'not yet'
  const backupDetail = autoBackup.lastError ? 'Backup needs attention'
    : autoBackup.frequency === 'off'
      ? lastBackup ? backupAgeTitle(lastBackup.at, new Date()) : 'Google Drive or this phone'
      : `${autoBackup.frequency === 'daily' ? 'Daily' : 'Weekly'} · ${autoBackupTime}`

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.heading}>Customize</Text>
      </View>

      {settings && showTutorialPrompt(settings) ? (
        <View style={styles.prompt}>
          <Text style={styles.cardTitle}>Take a short tour</Text>
          <Text style={styles.cardBody}>
            Accounts, budgets, transfers, and how to log an expense.
          </Text>
          <View style={styles.promptActions}>
            <Pressable
              onPress={() => void openTutorial()}
              style={({ pressed }) => [
                styles.promptPrimary,
                pressed && styles.cardPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Show tutorial"
            >
              <Text style={styles.promptPrimaryText}>Show tutorial</Text>
            </Pressable>
            <Pressable
              onPress={() => void hideTutorialPrompt()}
              style={styles.promptQuiet}
              accessibilityRole="button"
              accessibilityLabel="Don't show again"
            >
              <Text style={styles.promptQuietText}>Don't show again</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <ScrollView style={styles.scrollView} contentContainerStyle={styles.scroll}>
        <Text style={styles.lead}>
          The shape of this ledger. Nothing leaves this phone unless you back it up.
        </Text>

        <Text style={styles.groupLabel}>Ledger</Text>
        <View style={styles.group}>
          <SettingsRow
            title="Categories"
            value={String(counts.categories)}
            onPress={() => navigation.navigate('Categories')}
          />
          <SettingsRow
            title="Accounts"
            value={String(counts.accounts)}
            onPress={() => navigation.navigate('Accounts')}
          />
          <SettingsRow
            title="Budgets"
            detail="Create budgets and choose which ones show on Activity"
            value={String(counts.budgets)}
            onPress={() => navigation.navigate('Budgets')}
          />
          <SettingsRow
            title="Labels"
            value={String(counts.labels)}
            onPress={() => navigation.navigate('Labels')}
          />
          <SettingsRow
            title="Backup & restore"
            detail={backupDetail}
            onPress={() => navigation.navigate('Backup')}
          />
        </View>

        <Text style={styles.groupLabel}>Bank texts</Text>
        <View style={styles.group}>
          {bankTextRows(textPlatform).map((row) => (
            <BankTextRowView
              key={row}
              row={row}
              smsOn={smsOn}
              rules={counts.rules}
              notifyLabel={notifyLabel}
              onShortcuts={() => navigation.navigate('Shortcuts')}
              onPrivacy={() => navigation.navigate('Privacy')}
              onRules={() => navigation.navigate('SmsRules')}
              onNotifications={() => navigation.navigate('Notifications')}
              onReload={startReload}
            />
          ))}
          {reload ? (
            <View style={styles.reloadStatus} accessibilityRole="progressbar">
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
              </View>
              <Text style={styles.progressLabel}>{progressLabel}</Text>
            </View>
          ) : reloadLines ? (
            <View style={styles.reloadStatus}>
              {reloadLines.map((line) => (
                <Text key={line} style={styles.reloadNote}>{line}</Text>
              ))}
            </View>
          ) : null}
        </View>

        <Text style={styles.groupLabel}>App</Text>
        <View style={styles.group}>
          <SettingsRow
            title="Opens to"
            value={settings?.startupView === 'activity' ? 'Activity' : 'Add'}
            onPress={() => setSheet('startup')}
          />
          <SettingsRow
            title="Appearance"
            detail={appearanceDetail(scheme, scheme === 'light' ? themeLight : themeDark)}
            value={
              appearance === 'system' ? 'System' : appearance === 'light' ? 'Light' : 'Dark'
            }
            onPress={() => setSheet('appearance')}
          />
          <SettingsRow
            title="Privacy"
            onPress={() => navigation.navigate('Privacy')}
          />
          <SettingsRow title="How Finpal works" onPress={() => void openTutorial()} />
          <SettingsRow
            title="Calculators"
            detail="finpal.site"
            onPress={() => void Linking.openURL('https://finpal.site')}
          />
        </View>
      </ScrollView>

      <BottomSheet visible={sheet != null} onClose={() => setSheet(null)} scroll inline>
            {sheet === 'startup' ? (
              <>
                <Text style={styles.sheetTitle}>Opens to</Text>
                <View style={styles.segment}>
                  <Pressable
                    onPress={() => void setStartup('entry')}
                    style={[
                      styles.segmentBtn,
                      settings?.startupView === 'entry' && styles.segmentOn,
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        settings?.startupView === 'entry' && styles.segmentTextOn,
                      ]}
                    >
                      Add
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void setStartup('activity')}
                    style={[
                      styles.segmentBtn,
                      settings?.startupView === 'activity' && styles.segmentOn,
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        settings?.startupView === 'activity' && styles.segmentTextOn,
                      ]}
                    >
                      Activity
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.sheetTitle}>Appearance</Text>
                <View style={styles.segment}>
                  {(
                    [
                      ['system', 'System'],
                      ['light', 'Light'],
                      ['dark', 'Dark'],
                    ] as const satisfies ReadonlyArray<[AppearancePreference, string]>
                  ).map(([value, label]) => (
                    <Pressable
                      key={value}
                      onPress={() => setAppearance(value)}
                      style={[
                        styles.segmentBtn,
                        appearance === value && styles.segmentOn,
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: appearance === value }}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          appearance === value && styles.segmentTextOn,
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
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
  onShortcuts: () => void
  onPrivacy: () => void
  onRules: () => void
  onNotifications: () => void
  onReload: () => void
}) {
  if (row === 'shortcuts') {
    return (
      <SettingsRow
        title="Shortcuts"
        detail="When a new bank text arrives"
        onPress={onShortcuts}
      />
    )
  }
  if (row === 'sms-access') {
    return (
      <SettingsRow
        title="SMS access"
        detail="Read bank texts on this phone"
        value={smsOn == null ? '' : smsOn ? 'On' : 'Off'}
        onPress={onPrivacy}
      />
    )
  }
  if (row === 'rules') {
    return (
      <SettingsRow
        title="Rules"
        detail="If a text matches, set the category or name"
        value={String(rules)}
        onPress={onRules}
      />
    )
  }
  if (row === 'notifications') {
    return (
      <SettingsRow
        title="Notifications"
        detail="Alerts for parsed bank texts"
        value={notifyLabel}
        onPress={onNotifications}
      />
    )
  }
  return (
    <SettingsRow
      title="Reload texts"
      detail="Replaces SMS entries. Entries you typed stay."
      icon="refresh"
      onPress={onReload}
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
        <View
          style={styles.paletteRow}
          accessibilityRole="radiogroup"
          accessibilityLabel="Theme"
        >
          {palettes.map((palette) => {
            const on = palette.id === choice.palette
            // The open palette shows its real accent. Others preview the accent
            // picking them would keep: the chosen one, or that palette's suggestion.
            const dotAccent = (on || choice.accentChosen) ? choice.accent : palette.suggestedAccent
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
                  <View
                    style={[styles.paletteChip, { backgroundColor: palette.colors.surface }]}
                  >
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
                    {on ? (
                      <Ionicons name="checkmark" size={14} color={tokens.onPrimary} />
                    ) : null}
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

function SettingsRow({
  title,
  detail,
  value,
  icon = 'chevron-forward',
  onPress,
}: {
  title: string
  detail?: string
  value?: string
  /** Chevron opens a screen; an action that runs in place gets its own icon. */
  icon?: 'chevron-forward' | 'refresh'
  onPress: () => void
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  return (
    <Pressable
      onPress={onPress}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        {detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}
      </View>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      <Ionicons name={icon} size={18} color={colors.textMuted} />
    </Pressable>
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
  groupLabel: {
    marginTop: space.lg,
    marginBottom: space.sm,
    marginHorizontal: space.lg + 4,
    color: colors.textMuted,
    fontSize: font.small,
    fontWeight: '700',
  },
  group: {
    marginHorizontal: space.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  row: {
    minHeight: 52,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowCopy: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: font.body, fontWeight: '600', color: colors.text },
  rowDetail: { marginTop: 2, fontSize: font.caption, color: colors.textMuted },
  rowValue: { color: colors.textMuted, fontSize: font.small, fontWeight: '700' },
  reloadStatus: {
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    gap: space.sm,
  },
  reloadNote: {
    color: colors.text,
    fontSize: font.small,
    lineHeight: 20,
  },
  sheetTitle: { fontSize: font.body, fontWeight: '700', color: colors.text },
  reloadAction: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: touchMin,
    marginTop: space.xs,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  reloadActionText: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  reloadResult: {
    fontSize: font.small,
    lineHeight: 20,
    color: colors.text,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.segmentTrack,
    overflow: 'hidden',
  },
  progressFill: {
    height: 8,
    borderRadius: 4,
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
  card: {
    marginHorizontal: space.lg,
    marginTop: space.lg,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: space.sm,
  },
  cardPressed: {
    opacity: 0.92,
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
    minHeight: touchMin - 8,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promptPrimaryText: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  promptQuiet: {
    minHeight: touchMin - 8,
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
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  segment: {
    flexDirection: 'row',
    marginTop: space.sm,
    backgroundColor: colors.segmentTrack,
    borderRadius: radius.lg,
    padding: 3,
  },
  segmentBtn: {
    flex: 1,
    minHeight: touchMin - 4,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentOn: {
    backgroundColor: colors.segmentFill,
  },
  segmentText: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.textMuted,
  },
  segmentTextOn: {
    color: colors.text,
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
    gap: 4,
  },
  palettePreview: {
    alignSelf: 'stretch',
    height: 48,
    borderRadius: radius.md,
    borderWidth: 2,
    paddingHorizontal: 5,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  paletteChip: {
    flex: 1,
    height: 26,
    borderRadius: 5,
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  paletteBar: {
    height: 4,
    width: '72%',
    borderRadius: 2,
  },
  paletteDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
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
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatch: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  })
}
