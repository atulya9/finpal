import { useCallback, useState } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { AccountIcon } from '../components/AccountIcon'
import { LabelBars } from '../components/LabelBars'
import {
  formatCategoryLabel,
  formatPaiseAsInr,
  formatTxnAccount,
} from '../format'
import {
  historyFacetForRow,
  type HistoryFacet,
  type HistoryFacetCatalogs,
} from '../activityFilters'
import { monthBucket, summarizeMonth, type MonthSummary } from '../monthSummary'
import {
  loadAccountRecords,
  loadCategoryRecords,
  loadLabelRecords,
  loadTransactions,
} from '../storage'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type MonthView = {
  month: string
  summary: MonthSummary
  catalogs: HistoryFacetCatalogs
}

type Props = {
  month: string
  /** Bump to reload while this screen stays focused (a save on another tab). */
  refreshKey?: number
  /** Name of the screen this back control returns to. */
  backLabel: string
  onBack: () => void
  onOpenActivity: (monthKey: string) => void
  /** Push month detail for this row. Back returns here. */
  onOpenFacet: (monthKey: string, facet: HistoryFacet) => void
}

export function HistoryMonthScreen({
  month,
  refreshKey = 0,
  backLabel,
  onBack,
  onOpenActivity,
  onOpenFacet,
}: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const [view, setView] = useState<MonthView | null>(null)

  useAndroidBackPress(
    useCallback(() => {
      onBack()
      return true
    }, [onBack]),
  )

  useFocusEffect(
    useCallback(() => {
      let alive = true
      const bucket = monthBucket(parseMonthKey(month))
      // Keep the summary already on screen. Clearing it flashes the spinner
      // when Activity is popped back onto this still-mounted month.
      void Promise.all([
        loadTransactions({ from: bucket.from, to: bucket.to }),
        loadCategoryRecords(),
        loadLabelRecords(),
        loadAccountRecords(),
      ]).then(([txns, categories, labels, accounts]) => {
        if (!alive) return
        setView({
          month,
          summary: summarizeMonth(txns, bucket, new Date()),
          catalogs: { categories, labels, accounts },
        })
      }).catch(() => {
        // Keep what is on screen; with nothing loaded yet, show an empty month rather than a spinner forever.
        if (!alive) return
        setView((prev) =>
          prev?.month === month
            ? prev
            : {
                month,
                summary: summarizeMonth([], bucket, new Date()),
                catalogs: { categories: [], labels: [], accounts: [] },
              },
        )
      })
      return () => {
        alive = false
      }
    }, [month, refreshKey]),
  )

  const current = view?.month === month ? view : null
  const summary = current?.summary ?? null
  const catalogs = current?.catalogs
  const categories = [...(summary?.categories ?? [])].sort(
    (a, b) => b.spendPaise - a.spendPaise,
  )
  const peak = Math.max(1, ...categories.map((item) => item.spendPaise))
  const monthLabel = summary?.bucket.title.replace(/ \d{4}$/, '') ?? ''

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable
          onPress={onBack}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel={`Back to ${backLabel}`}
        >
          <Text style={styles.backText}>‹ {backLabel}</Text>
        </Pressable>
        {summary == null || catalogs == null ? (
          <ActivityIndicator color={colors.primary} style={styles.spinner} />
        ) : (
          <>
            <Text style={styles.title}>{monthLabel}</Text>
            <Text style={[styles.hero, summary.netPaise < 0 ? styles.debit : styles.credit]}>
              {summary.netPaise < 0
                ? `−${formatPaiseAsInr(Math.abs(summary.netPaise))}`
                : formatPaiseAsInr(summary.netPaise)}
            </Text>
            <Text style={styles.sub}>
              <Text style={styles.credit}>{formatPaiseAsInr(summary.incomePaise)} in</Text>
              {' · '}
              <Text style={styles.debit}>{formatPaiseAsInr(summary.spendPaise)} out</Text>
            </Text>
            <Text style={styles.meta}>
              {formatPaiseAsInr(summary.dailySpendPaise)} a day · {summary.txnCount} transactions
            </Text>

            <Text style={styles.kicker}>Where it went</Text>
            {categories.length === 0 ? (
              <Text style={styles.meta}>No spend this month.</Text>
            ) : (
              categories.map((item) => {
                const facet = historyFacetForRow(
                  { kind: 'category', name: item.name },
                  catalogs,
                )
                const body = (
                  <>
                    <Text style={styles.barName} numberOfLines={1}>
                      {formatCategoryLabel(item.name, item.emoji)}
                    </Text>
                    <View style={styles.track}>
                      <View
                        style={[
                          styles.fill,
                          { width: `${Math.max(4, (item.spendPaise / peak) * 100)}%` },
                        ]}
                      />
                    </View>
                    <Text style={styles.barAmt}>{formatPaiseAsInr(item.spendPaise)}</Text>
                  </>
                )
                if (!facet) {
                  return (
                    <View key={item.name} style={styles.barRow}>
                      {body}
                    </View>
                  )
                }
                return (
                  <Pressable
                    key={item.name}
                    onPress={() => onOpenFacet(summary.bucket.key, facet)}
                    style={({ pressed }) => [
                      styles.barRow,
                      styles.pressable,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Show ${item.name} in ${monthLabel}`}
                  >
                    {body}
                  </Pressable>
                )
              })
            )}

            {summary.labels.length > 0 ? (
              <>
                <Text style={styles.kicker}>Labels</Text>
                <LabelBars
                  labels={summary.labels}
                  monthLabel={monthLabel}
                  labelId={(name) =>
                    historyFacetForRow({ kind: 'label', name }, catalogs)?.id ?? null
                  }
                  onPressLabel={(_name, id) =>
                    onOpenFacet(summary.bucket.key, { kind: 'label', id })
                  }
                />
              </>
            ) : null}

            <Text style={styles.kicker}>Accounts</Text>
            {summary.accounts.length === 0 ? (
              <Text style={styles.meta}>No account on these transactions.</Text>
            ) : (
              summary.accounts.map((account) => {
                const net = account.incomePaise - account.spendPaise
                const caption = formatTxnAccount({
                  name: account.name,
                  institution: account.institution,
                  last4: account.last4,
                  type: account.type,
                  iconKey: account.iconKey,
                })
                const title = caption || account.name
                const body = (
                  <>
                    <AccountIcon
                      iconKey={account.iconKey}
                      type={account.type ?? 'other'}
                      name={account.name}
                      size={28}
                    />
                    <View style={styles.acctCopy}>
                      <Text style={styles.barName}>{title}</Text>
                    </View>
                    <Text style={[styles.barAmt, net < 0 ? styles.debit : styles.credit]}>
                      {net < 0
                        ? `−${formatPaiseAsInr(Math.abs(net))}`
                        : `+${formatPaiseAsInr(net)}`}
                    </Text>
                  </>
                )
                const facet = historyFacetForRow(
                  { kind: 'account', id: account.id },
                  catalogs,
                )
                if (!facet) {
                  return (
                    <View key={account.id ?? account.name} style={styles.acct}>
                      {body}
                    </View>
                  )
                }
                return (
                  <Pressable
                    key={facet.id}
                    onPress={() => onOpenFacet(summary.bucket.key, facet)}
                    style={({ pressed }) => [
                      styles.acct,
                      styles.pressable,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Show ${title} in ${monthLabel}`}
                  >
                    {body}
                  </Pressable>
                )
              })
            )}

            <Pressable
              onPress={() => onOpenActivity(summary.bucket.key)}
              style={styles.commit}
              accessibilityRole="button"
              accessibilityLabel={`Open ${summary.bucket.title} in Activity`}
            >
              <Text style={styles.commitText}>Open {monthLabel} in Activity</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

function parseMonthKey(key: string): Date {
  const [year, month] = key.split('-').map(Number)
  return new Date(year ?? 1970, (month ?? 1) - 1, 1)
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingHorizontal: space.lg, paddingBottom: space.xl },
    back: { minHeight: touchMin, justifyContent: 'center', alignSelf: 'flex-start' },
    backText: { color: colors.primary, fontSize: font.body, fontWeight: '700' },
    spinner: { marginTop: space.xl },
    title: {
      marginTop: space.sm,
      fontSize: 28,
      fontWeight: '700',
      color: colors.text,
      letterSpacing: -0.4,
    },
    hero: { marginTop: space.sm, fontSize: 40, fontWeight: '600', letterSpacing: -0.8 },
    sub: { marginTop: space.sm, fontSize: font.small, fontWeight: '600' },
    meta: { marginTop: 4, color: colors.textMuted, fontSize: font.small, fontWeight: '600' },
    credit: { color: colors.credit },
    debit: { color: colors.debit },
    kicker: {
      marginTop: space.lg,
      marginBottom: space.sm,
      color: colors.textMuted,
      fontSize: font.small,
      fontWeight: '700',
    },
    // Tighter than a 44pt row plus gap, still a comfortable tap target, and
    // no hitSlop so neighbouring rows never overlap.
    barRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      minHeight: 40,
    },
    pressable: { cursor: 'pointer' },
    pressed: { opacity: 0.92 },
    barName: { width: 108, fontSize: font.small, fontWeight: '600', color: colors.text },
    track: {
      flex: 1,
      height: 6,
      borderRadius: 99,
      backgroundColor: colors.border,
      overflow: 'hidden',
    },
    fill: { height: '100%', borderRadius: 99, backgroundColor: colors.primary },
    barAmt: { fontSize: font.small, fontWeight: '700', color: colors.text },
    acct: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      paddingVertical: space.sm,
      minHeight: touchMin,
    },
    acctCopy: { flex: 1, minWidth: 0 },
    commit: {
      marginTop: space.lg,
      minHeight: 52,
      borderRadius: radius.lg,
      backgroundColor: colors.text,
      alignItems: 'center',
      justifyContent: 'center',
    },
    commitText: { color: colors.background, fontSize: font.body, fontWeight: '700' },
  })
}
