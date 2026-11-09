import { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useFocusEffect } from '@react-navigation/native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { monthCursorTitle } from '../activityFilters'
import {
  acceptSuggestion,
  changeContext,
  loadChangeData,
  loadRecurringMonth,
  refreshSuggestions,
  setSeriesStatus,
  today as todayDay,
} from '../db/recurring'
import { formatPaiseAsInr } from '../format'
import {
  billDue,
  cadenceLabel,
  changeLabel,
  isTracked,
  monthOf,
  recurringMonth,
  seriesChange,
  seriesHistory,
  shiftMonth,
  shortDay,
  type Cycle,
  type RecurringMonth,
  type RecurringRow,
  type RecurringSeries,
} from '../recurring'
import { font, opacity, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { TourAnchor } from '../components/TourAnchor'
import { TourHint } from '../components/TourHint'
import { BackButton, Button, Card, ListRow, Section } from '../ui'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  month?: string
  backLabel: string
  refreshKey?: number
  onBack: () => void
  onOpenSeries: (seriesId: string) => void
  onCreate: () => void
}

export function RecurringScreen({
  month: initialMonth,
  backLabel,
  refreshKey = 0,
  onBack,
  onOpenSeries,
  onCreate,
}: Props) {
  const { styles } = useThemedStyles(makeStyles)
  const [month, setMonth] = useState(initialMonth ?? monthOf(todayDay()))
  const [summary, setSummary] = useState<RecurringMonth | null>(null)
  const [hasSeries, setHasSeries] = useState(true)
  const [suggestions, setSuggestions] = useState<RecurringSeries[]>([])
  /** Series id → a few words on what changed, for bills whose screen shows a change card. */
  const [changes, setChanges] = useState<Map<string, string>>(new Map())
  /** Every tracked series, so a paused or stopped one can be found in any month. */
  const [allSeries, setAllSeries] = useState<RecurringSeries[]>([])

  // Reload when coming back from the editor or a transaction.
  const [focusTick, setFocusTick] = useState(0)
  useFocusEffect(useCallback(() => setFocusTick((tick) => tick + 1), []))

  useEffect(() => {
    if (focusTick === 0) return
    let live = true
    void loadRecurringMonth(month).then((data) => {
      if (!live) return
      setHasSeries(data.series.some(isTracked))
      setAllSeries(sortForList(data.series.filter(isTracked)))
      setSuggestions(data.series.filter((series) => series.status === 'suggested'))
      const day = todayDay()
      setSummary(recurringMonth(data, month, day))
      void (async () => {
        const found = new Map<string, string>()
        const wide = await loadChangeData(day)
        for (const series of wide.series) {
          if (series.status !== 'active') continue
          const context = await changeContext(wide, series, day)
          const change = seriesChange(series, seriesHistory(wide, series, day).cycles, day, context)
          if (change) found.set(series.id, changeLabel(change))
        }
        if (live) setChanges(found)
      })()
    })
    return () => {
      live = false
    }
  }, [month, refreshKey, focusTick])

  // Look for new bills once per visit; the list above reloads when anything changes.
  useEffect(() => {
    let live = true
    void refreshSuggestions()
      .then((found) => {
        if (live) setSuggestions(found)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  const track = useCallback((series: RecurringSeries) => {
    void acceptSuggestion(series.id).then(() => setFocusTick((tick) => tick + 1))
  }, [])
  const dismiss = useCallback((series: RecurringSeries) => {
    setSuggestions((list) => list.filter((item) => item.id !== series.id))
    void setSeriesStatus(series.id, 'dismissed')
  }, [])

  useAndroidBackPress(
    useCallback(() => {
      onBack()
      return true
    }, [onBack]),
  )

  const empty = summary && summary.totalCount === 0 && summary.investments.length === 0

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <BackButton label={backLabel} onPress={onBack} />
        <Text style={styles.heading}>Recurring</Text>
        <View style={styles.monthRow}>
          <Pressable
            onPress={() => setMonth((m) => shiftMonth(m, -1))}
            hitSlop={8}
            style={styles.step}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
          >
            <Ionicons name="chevron-back" size={20} color={styles.stepIcon.color} />
          </Pressable>
          <Text style={styles.monthTitle}>{monthCursorTitle(month)}</Text>
          <Pressable
            onPress={() => setMonth((m) => shiftMonth(m, 1))}
            hitSlop={8}
            style={styles.step}
            accessibilityRole="button"
            accessibilityLabel="Next month"
          >
            <Ionicons name="chevron-forward" size={20} color={styles.stepIcon.color} />
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <TourHint place="Settings:Recurring" />
        {suggestions.length > 0 ? (
          <Section title="Looks recurring">
            <Card padded={false}>
              {suggestions.map((series, i) => (
                <View
                  key={series.id}
                  style={[styles.suggestion, i < suggestions.length - 1 && styles.divider]}
                >
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {series.name}
                    </Text>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {suggestionLine(series)}
                    </Text>
                  </View>
                  <View style={styles.suggestionActions}>
                    <Button
                      variant="text"
                      size="sm"
                      label="Not a bill"
                      onPress={() => dismiss(series)}
                      accessibilityLabel={`${series.name} is not a bill`}
                    />
                    <Button
                      size="sm"
                      label="Track"
                      onPress={() => track(series)}
                      accessibilityLabel={`Track ${series.name}`}
                    />
                  </View>
                </View>
              ))}
            </Card>
          </Section>
        ) : null}

        {summary && !hasSeries && suggestions.length === 0 ? (
          <Card>
            <Text style={styles.emptyTitle}>Track bills that repeat</Text>
            <Text style={styles.emptyBody}>
              Rent, subscriptions, EMIs, card bills. Finpal matches payments and shows what is due.
            </Text>
          </Card>
        ) : null}

        {summary && hasSeries && empty ? (
          <Text style={styles.emptyBody}>Nothing due in {monthCursorTitle(month)}.</Text>
        ) : null}

        {summary && summary.totalCount > 0 ? (
          <View style={styles.tiles}>
            <View style={styles.tile}>
              <Text style={styles.tileLabel}>Paid</Text>
              <Text style={styles.tileValue}>{formatPaiseAsInr(summary.paidPaise)}</Text>
            </View>
            <View style={styles.tile}>
              <Text style={styles.tileLabel}>Still due</Text>
              <Text style={styles.tileValue}>{formatPaiseAsInr(summary.duePaise)}</Text>
            </View>
          </View>
        ) : null}

        {summary && summary.due.length > 0 ? (
          <Section title="Due">
            <Card padded={false}>
              {summary.due.map((row, i) => (
                <CycleRow
                  key={`${row.series.id}:${row.cycle.dueOn}`}
                  row={row}
                  note={changes.get(row.series.id)}
                  divider={i < summary.due.length - 1}
                  onPress={() => onOpenSeries(row.series.id)}
                />
              ))}
            </Card>
          </Section>
        ) : null}

        {summary && summary.paid.length > 0 ? (
          <Section title="Paid">
            <Card padded={false}>
              {summary.paid.map((row, i) => (
                <CycleRow
                  key={`${row.series.id}:${row.cycle.dueOn}`}
                  row={row}
                  note={changes.get(row.series.id)}
                  divider={i < summary.paid.length - 1}
                  onPress={() => onOpenSeries(row.series.id)}
                />
              ))}
            </Card>
          </Section>
        ) : null}

        {summary && summary.investments.length > 0 ? (
          <Section title="Investments">
            <Card padded={false}>
              {summary.investments.map((row, i) => (
                <CycleRow
                  key={`${row.series.id}:${row.cycle.dueOn}`}
                  row={row}
                  note={changes.get(row.series.id)}
                  divider={i < summary.investments.length - 1}
                  onPress={() => onOpenSeries(row.series.id)}
                />
              ))}
            </Card>
            {summary.investedPaise > 0 ? (
              <Text style={styles.investedNote}>
                {formatPaiseAsInr(summary.investedPaise)} invested this month. Not counted in bills.
              </Text>
            ) : null}
          </Section>
        ) : null}

        {allSeries.length > 0 ? (
          <Section title="All recurring">
            <Card padded={false}>
              {allSeries.map((series, i) => (
                <ListRow
                  key={series.id}
                  title={series.name}
                  subtitle={seriesSummary(series)}
                  value={
                    series.status === 'paused'
                      ? 'Paused'
                      : series.status === 'ended'
                        ? 'Stopped'
                        : undefined
                  }
                  divider={i < allSeries.length - 1}
                  onPress={() => onOpenSeries(series.id)}
                />
              ))}
            </Card>
          </Section>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <TourAnchor id="recurring-new">
          <Button label="New recurring" icon="add" iconSize={22} onPress={onCreate} />
        </TourAnchor>
      </View>
    </SafeAreaView>
  )
}

const STATUS_ORDER: Record<RecurringSeries['status'], number> = {
  active: 0,
  paused: 1,
  ended: 2,
  suggested: 3,
  dismissed: 4,
}

/** Active first, then paused, then stopped; by name within each. */
/** Under a suggestion: where it came from and when it's due, or its schedule. */
function suggestionLine(series: RecurringSeries): string {
  if (series.source === 'bill_text') {
    const from = series.kind === 'transfer' ? 'From a card statement' : 'From an autopay text'
    return `${from} · due ${shortDay(series.startsOn)}`
  }
  return [
    cadenceLabel(series),
    series.amountMode === 'fixed' && series.amountPaise != null
      ? formatPaiseAsInr(series.amountPaise)
      : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

function sortForList(list: readonly RecurringSeries[]): RecurringSeries[] {
  return [...list].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  )
}

function seriesSummary(series: RecurringSeries): string {
  return [
    series.role === 'investment' ? 'Investment' : null,
    cadenceLabel(series),
    series.amountMode === 'fixed' && series.amountPaise != null
      ? formatPaiseAsInr(series.amountPaise)
      : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

function statusCopy(cycle: Cycle): string {
  const due = shortDay(billDue(cycle))
  const min =
    cycle.bill?.minDuePaise &&
    cycle.paidPaise < cycle.bill.minDuePaise &&
    cycle.status !== 'skipped'
      ? ` · min ${formatPaiseAsInr(cycle.bill.minDuePaise - cycle.paidPaise)}`
      : ''
  return statusText(cycle, due) + (cycle.status === 'paid' ? '' : min)
}

function statusText(cycle: Cycle, due: string): string {
  switch (cycle.status) {
    case 'overdue':
      return `Overdue · ${due}`
    case 'due':
      return `Due ${due}`
    case 'partial':
      return `Part paid · due ${due}`
    case 'skipped':
      return `Skipped · ${due}`
    case 'paid':
      return cycle.paidOn ? shortDay(cycle.paidOn) : `Marked paid · ${due}`
  }
}

function amountCopy(cycle: Cycle): string {
  if (cycle.status === 'paid' && cycle.paidPaise > 0) return formatPaiseAsInr(cycle.paidPaise)
  if (cycle.status === 'skipped') return ''
  // No fixed amount: show nothing rather than guess.
  if (cycle.expectedPaise == null) return ''
  return formatPaiseAsInr(cycle.expectedPaise)
}

export function CycleRow({
  row,
  divider,
  onPress,
  title,
  note,
}: {
  row: RecurringRow
  divider: boolean
  onPress: () => void
  /** Defaults to the series name. */
  title?: string
  /** Something to check on the bill's screen, e.g. "Amount changed". */
  note?: string
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const { cycle } = row
  const icon =
    cycle.status === 'overdue'
      ? { name: 'alert-circle-outline' as const, color: colors.danger }
      : cycle.status === 'paid'
        ? { name: 'checkmark' as const, color: colors.credit }
        : cycle.status === 'skipped'
          ? { name: 'remove-outline' as const, color: colors.textMuted }
          : { name: 'time-outline' as const, color: colors.textMuted }
  const amount = amountCopy(cycle)
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, divider && styles.divider, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={[title ?? row.series.name, statusCopy(cycle), note, amount]
        .filter(Boolean)
        .join(', ')}
    >
      <Ionicons name={icon.name} size={20} color={icon.color} />
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {title ?? row.series.name}
        </Text>
        <Text
          style={[styles.rowSub, cycle.status === 'overdue' && { color: colors.danger }]}
          numberOfLines={1}
        >
          {statusCopy(cycle)}
          {note ? <Text style={styles.rowNote}>{` · ${note}`}</Text> : null}
        </Text>
      </View>
      {amount ? <Text style={styles.rowAmount}>{amount}</Text> : null}
    </Pressable>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    rowNote: { color: colors.primary, fontWeight: '600' },
    investedNote: {
      marginTop: space.sm,
      marginHorizontal: space.xs,
      fontSize: font.small,
      color: colors.textMuted,
    },
    safe: { flex: 1, backgroundColor: colors.background },
    header: {
      paddingHorizontal: space.lg,
      paddingTop: space.sm,
      paddingBottom: space.md,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: space.xs,
    },
    heading: { fontSize: font.title, fontWeight: '700', color: colors.text },
    monthRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    step: {
      width: 32,
      height: 32,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.stepFill,
    },
    stepIcon: { color: colors.text },
    monthTitle: { fontSize: font.body, fontWeight: '600', color: colors.text },
    scroll: { padding: space.lg, gap: space.lg, paddingBottom: space.xl },
    tiles: { flexDirection: 'row', gap: space.md },
    tile: {
      flex: 1,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: space.md,
      gap: space.xxs,
    },
    tileLabel: { fontSize: font.small, color: colors.textMuted },
    tileValue: { fontSize: font.label, fontWeight: '700', color: colors.text },
    row: {
      minHeight: touchMin + space.md,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
    },
    suggestion: {
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      gap: space.sm,
    },
    suggestionActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
    divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    pressed: { opacity: opacity.pressed },
    rowCopy: { flex: 1, gap: space.xxs },
    rowTitle: { fontSize: font.body, fontWeight: '600', color: colors.text },
    rowSub: { fontSize: font.small, color: colors.textMuted },
    rowAmount: { fontSize: font.body, fontWeight: '600', color: colors.text },
    more: { alignItems: 'center', paddingVertical: space.sm },
    moreText: { fontSize: font.small, color: colors.textMuted, fontWeight: '600' },
    emptyTitle: { fontSize: font.label, fontWeight: '700', color: colors.text },
    emptyBody: {
      marginTop: space.xs,
      fontSize: font.small,
      color: colors.textMuted,
      lineHeight: 18,
    },
    footer: {
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
    },
  })
}
