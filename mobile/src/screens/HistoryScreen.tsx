import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { AccountSplitChart } from '../components/AccountSplitChart'
import { CategoryDonut } from '../components/CategoryDonut'
import { LabelBars } from '../components/LabelBars'
import { MonthTrendChart } from '../components/MonthTrendChart'
import { formatPaiseCompact } from '../format'
import { buildMonthSummaries, type MonthSummary } from '../monthSummary'
import { loadTransactions } from '../storage'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { animateLayout } from '../layoutAnim'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  onBack: () => void
}

export function HistoryScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const [months, setMonths] = useState<MonthSummary[] | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)

  useAndroidBackPress(
    useCallback(() => {
      onBack()
      return true
    }, [onBack]),
  )

  useEffect(() => {
    let alive = true
    void (async () => {
      const txns = await loadTransactions()
      if (!alive) return
      const next = buildMonthSummaries(txns)
      setMonths(next)
      setOpenKey(next[0]?.bucket.key ?? null)
    })()
    return () => {
      alive = false
    }
  }, [])

  const chartMonths = useMemo(() => {
    if (!months) return []
    return [...months].reverse()
  }, [months])

  function toggleMonth(key: string) {
    animateLayout(250)
    setOpenKey((prev) => (prev === key ? null : key))
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back to activity"
        >
          <Ionicons name="chevron-back" size={22} color={colors.primary} />
          <Text style={styles.backText}>Activity</Text>
        </Pressable>
        <Text style={styles.heading}>History</Text>
      </View>

      {months === null ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : months.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No months to show</Text>
          <Text style={styles.emptyBody}>
            Add a transaction and it will land here by month.
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.chartCard}>
            <Text style={styles.chartTitle}>Income and spends</Text>
            <Text style={styles.chartHint}>
              Scroll sideways for earlier months
            </Text>
            <View style={styles.legend}>
              <LegendDot color={colors.credit} label="Income" />
              <LegendDot color={colors.debit} label="Spends" />
            </View>
            <MonthTrendChart
              months={chartMonths}
              selectedKey={openKey}
              onSelect={toggleMonth}
            />
          </View>

          {months.map((month) => (
            <MonthCard
              key={month.bucket.key}
              month={month}
              open={openKey === month.bucket.key}
              onToggle={() => toggleMonth(month.bucket.key)}
            />
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  )
}

function LegendDot({ color, label }: { color: string; label: string }) {
  const { colors, styles } = useThemedStyles(makeStyles)
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  )
}

function MonthCard({
  month,
  open,
  onToggle,
}: {
  month: MonthSummary
  open: boolean
  onToggle: () => void
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const netStyle =
    month.netPaise > 0
      ? styles.credit
      : month.netPaise < 0
        ? styles.debit
        : null

  return (
    <View style={styles.card}>
      <Pressable
        onPress={onToggle}
        style={styles.cardHead}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={month.bucket.title}
      >
        <View style={styles.cardHeadCopy}>
          <Text style={styles.cardTitle}>{month.bucket.title}</Text>
          <Text style={styles.cardMeta} numberOfLines={2}>
            <Text style={netStyle}>{formatPaiseCompact(month.netPaise)}</Text>
            {' net · '}
            <Text style={styles.credit}>
              +{formatPaiseCompact(month.incomePaise)}
            </Text>
            {' · '}
            <Text style={styles.debit}>
              −{formatPaiseCompact(month.spendPaise)}
            </Text>
            {month.transferredPaise > 0
              ? ` · ${formatPaiseCompact(month.transferredPaise)} moved`
              : ''}
          </Text>
        </View>
        <Ionicons
          name={open ? 'chevron-up' : 'chevron-down'}
          size={18}
          color={colors.textMuted}
        />
      </Pressable>

      {open ? <MonthDetail month={month} /> : null}
    </View>
  )
}

function MonthDetail({ month }: { month: MonthSummary }) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const saved =
    month.incomePaise > 0
      ? Math.round((month.netPaise / month.incomePaise) * 100)
      : null

  return (
    <View style={styles.detail}>
      <Text style={styles.detailMeta}>
        {month.txnCount === 1
          ? '1 transaction'
          : `${month.txnCount} transactions`}
        {month.spendPaise > 0
          ? ` · ${formatPaiseCompact(month.dailySpendPaise)} / day`
          : ''}
        {saved != null
          ? saved >= 0
            ? ` · Saved ${saved}% of income`
            : ` · Spent ${Math.abs(saved)}% more than income`
          : ''}
        {month.transferredPaise > 0
          ? ` · ${formatPaiseCompact(month.transferredPaise)} moved`
          : ''}
      </Text>

      <Section title="Categories">
        <CategoryDonut categories={month.categories} />
      </Section>

      {month.labels.length > 0 ? (
        <Section title="Labels">
          <LabelBars labels={month.labels} />
        </Section>
      ) : null}

      {month.accounts.length > 0 ? (
        <Section title="Accounts">
          <View style={styles.splitHintRow}>
            <Text style={styles.splitHint}>Spend</Text>
            <Text style={styles.splitHint}>Income</Text>
          </View>
          <AccountSplitChart accounts={month.accounts} />
        </Section>
      ) : null}
    </View>
  )
}

function Section({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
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
  backText: {
    fontSize: font.body,
    color: colors.primary,
    fontWeight: '600',
  },
  heading: {
    fontSize: font.title,
    fontWeight: '700',
    color: colors.text,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
    gap: space.sm,
  },
  emptyTitle: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.text,
  },
  emptyBody: {
    fontSize: font.small,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  scroll: {
    padding: space.lg,
    paddingBottom: space.xl,
    gap: space.md,
  },
  chartCard: {
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: space.sm,
  },
  chartTitle: {
    fontSize: font.caption,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  chartHint: {
    fontSize: font.caption,
    color: colors.textMuted,
  },
  legend: {
    flexDirection: 'row',
    gap: space.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendSwatch: {
    width: 8,
    height: 8,
    borderRadius: 2,
  },
  legendText: {
    fontSize: font.caption,
    color: colors.textMuted,
    fontWeight: '600',
  },
  card: {
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  cardHead: {
    minHeight: touchMin + 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    gap: space.sm,
  },
  cardHeadCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  cardTitle: {
    fontSize: font.body,
    fontWeight: '700',
    color: colors.text,
  },
  cardMeta: {
    fontSize: font.small,
    color: colors.textMuted,
  },
  detail: {
    paddingHorizontal: space.md,
    paddingBottom: space.md,
    gap: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  detailMeta: {
    paddingTop: space.md,
    fontSize: font.caption,
    color: colors.textMuted,
    lineHeight: 18,
  },
  section: {
    gap: space.sm,
  },
  sectionTitle: {
    fontSize: font.caption,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  splitHintRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: space.sm,
  },
  splitHint: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  debit: { color: colors.debit },
  credit: { color: colors.credit },
})
}
