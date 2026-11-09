import { useCallback, useEffect, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { SafeAreaView } from 'react-native-safe-area-context'
import {
  applySeriesChange,
  deleteSeries,
  keepSeriesChange,
  loadRecurringData,
  setCycleMark,
  setSeriesStatus,
  today as todayDay,
} from '../db/recurring'
import { loadAccountRecords } from '../db/accounts'
import { changeContext, loadChangeData } from '../db/recurring'
import { loadTransactionById } from '../db/transactions'
import { formatAccountShort, formatPaiseAsInr } from '../format'
import {
  addDays,
  cadenceLabel,
  changeCopy,
  MONTHS,
  periodDays,
  seriesChange,
  seriesHistory,
  splitDay,
  type ChangeContext,
  type Cycle,
  type RecurringSeries,
  type SeriesHistory,
} from '../recurring'
import { font, space, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import type { ManualTransaction } from '../types'
import { BackButton, Button, Card, ListRow, Section } from '../ui'
import { useAndroidBackPress } from '../useAndroidBackPress'
import { CycleRow } from './RecurringScreen'

type Props = {
  seriesId: string
  refreshKey?: number
  /** Where Back goes: Recurring, or Activity when a reminder opened this. */
  backLabel?: string
  onBack: () => void
  onEdit: () => void
  onOpenTransaction?: (transaction: ManualTransaction) => void
  /** Activity filtered to this bill's payments. Only where Activity is in the same stack. */
  onOpenInActivity?: (series: RecurringSeries) => void
}

function remindCopy(days: number[]): string {
  if (days.length === 0) return 'Off'
  return [...days]
    .sort((a, b) => b - a)
    .map((d) =>
      d === 0 ? 'on the day' : d === 7 ? 'a week before' : `${d} day${d === 1 ? '' : 's'} before`,
    )
    .join(', ')
    .replace(/^./, (c) => c.toUpperCase())
}

function cycleTitle(cycle: Cycle, series: RecurringSeries): string {
  const { year, month, date } = splitDay(cycle.dueOn)
  if (series.cadence === 'week') return `${date} ${MONTHS[month]} ${year}`
  return `${MONTHS[month]} ${year}`
}

export function RecurringSeriesScreen({
  seriesId,
  refreshKey = 0,
  backLabel = 'Recurring',
  onBack,
  onEdit,
  onOpenTransaction,
  onOpenInActivity,
}: Props) {
  const { styles } = useThemedStyles(makeStyles)
  const [series, setSeries] = useState<RecurringSeries | null>(null)
  const [history, setHistory] = useState<SeriesHistory | null>(null)
  const [missing, setMissing] = useState(false)
  const [version, setVersion] = useState(0)
  const [context, setContext] = useState<ChangeContext>({})
  const [accountNames, setAccountNames] = useState<Map<string, string>>(new Map())

  // Reload when coming back from the editor or a transaction.
  const [focusTick, setFocusTick] = useState(0)
  useFocusEffect(useCallback(() => setFocusTick((tick) => tick + 1), []))

  useEffect(() => {
    if (focusTick === 0) return
    let live = true
    const day = todayDay()
    void loadRecurringData(addDays(day, -400), addDays(day, 40)).then((data) => {
      if (!live) return
      const found = data.series.find((item) => item.id === seriesId) ?? null
      setMissing(found == null)
      setSeries(found)
      if (found) {
        // A yearly series needs more than the default window for its history.
        const reach = Math.ceil(periodDays(found) * 12)
        if (reach > 400) {
          void loadRecurringData(addDays(day, -reach), addDays(day, 400)).then((wide) => {
            if (live) setHistory(seriesHistory(wide, found, day))
          })
        } else setHistory(seriesHistory(data, found, day))
        void loadChangeData(day)
          .then((wide) => changeContext(wide, found, day))
          .then((next) => {
            if (live) setContext(next)
          })
      }
    })
    return () => {
      live = false
    }
  }, [seriesId, refreshKey, version, focusTick])

  useAndroidBackPress(
    useCallback(() => {
      onBack()
      return true
    }, [onBack]),
  )

  const reload = () => setVersion((v) => v + 1)

  const today = todayDay()
  const change = series && history ? seriesChange(series, history.cycles, today, context) : null
  const changeText = change
    ? changeCopy(change, formatPaiseAsInr, (id) => accountNames.get(id) ?? 'another account')
    : null

  useEffect(() => {
    if (change?.kind !== 'account') return
    let live = true
    void loadAccountRecords().then((records) => {
      if (live) setAccountNames(new Map(records.map((a) => [a.id, formatAccountShort(a)])))
    })
    return () => {
      live = false
    }
  }, [change?.kind])

  function openCycle(cycle: Cycle) {
    if (!series) return
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = []
    if (cycle.txnIds.length > 0 && onOpenTransaction) {
      buttons.push({
        text: cycle.txnIds.length > 1 ? 'Open latest payment' : 'Open payment',
        onPress: () => {
          void loadTransactionById(cycle.txnIds[cycle.txnIds.length - 1]!).then((txn) => {
            if (txn) onOpenTransaction(txn)
          })
        },
      })
    }
    if (cycle.marked) {
      buttons.push({
        text: 'Undo mark',
        onPress: () => void setCycleMark(series.id, cycle.dueOn, null).then(reload),
      })
    } else if (cycle.status !== 'paid') {
      buttons.push({
        text: 'Mark paid',
        onPress: () => void setCycleMark(series.id, cycle.dueOn, 'paid').then(reload),
      })
      buttons.push({
        text: 'Skip this one',
        onPress: () => void setCycleMark(series.id, cycle.dueOn, 'skipped').then(reload),
      })
    }
    if (buttons.length === 0) return
    buttons.push({ text: 'Cancel', style: 'cancel' })
    Alert.alert(cycleTitle(cycle, series), undefined, buttons)
  }

  function confirmDelete() {
    if (!series) return
    Alert.alert(
      `Delete ${series.name}?`,
      'This removes the series and its marks. Your transactions stay as they are.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => void deleteSeries(series.id).then(onBack),
        },
      ],
    )
  }

  const subtitle = series
    ? [
        series.role === 'investment' ? 'Investment' : null,
        cadenceLabel(series),
        series.amountMode === 'fixed' && series.amountPaise != null
          ? formatPaiseAsInr(series.amountPaise)
          : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : ''

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <BackButton label={backLabel} onPress={onBack} />
        <Text style={styles.heading}>{series?.name ?? (missing ? 'Not found' : ' ')}</Text>
        {series ? <Text style={styles.sub}>{subtitle}</Text> : null}
        {series && series.status !== 'active' ? (
          <Text style={styles.sub}>{series.status === 'paused' ? 'Paused' : 'Stopped'}</Text>
        ) : null}
      </View>

      {series && history ? (
        <ScrollView contentContainerStyle={styles.scroll}>
          {change && changeText ? (
            <Card>
              <View style={styles.change}>
                <Text style={styles.changeTitle}>{changeText.title}</Text>
                <Text style={styles.sub}>{changeText.body}</Text>
                <View style={styles.changeActions}>
                  <Button
                    variant="text"
                    size="sm"
                    label="Keep as is"
                    onPress={() => void keepSeriesChange(series.id, change.key).then(reload)}
                  />
                  <Button
                    size="sm"
                    label={changeText.update}
                    onPress={() =>
                      void applySeriesChange(series, change, history.cycles, context.rows).then(
                        reload,
                      )
                    }
                  />
                </View>
              </View>
            </Card>
          ) : null}
          <Section title="History">
            <Card padded={false}>
              {history.cycles.length === 0 ? (
                <ListRow title="No cycles yet" />
              ) : (
                history.cycles.map((cycle, i) => (
                  <CycleRow
                    key={cycle.dueOn}
                    row={{ series, cycle }}
                    title={cycleTitle(cycle, series)}
                    divider={i < history.cycles.length - 1}
                    onPress={() => openCycle(cycle)}
                  />
                ))
              )}
            </Card>
            {history.yearlyPaise ? (
              <Text style={styles.yearly}>
                {formatPaiseAsInr(history.yearlyPaise)} a year
                {series.amountMode === 'variable' ? ' (last 12 months)' : ''}
              </Text>
            ) : null}
          </Section>

          <Card padded={false}>
            <ListRow
              title="Remind me"
              value={remindCopy(series.remindDays)}
              onPress={onEdit}
              divider
            />
            {onOpenInActivity ? (
              <ListRow
                title="Open in Activity"
                subtitle="Every payment matched to this bill"
                onPress={() => onOpenInActivity(series)}
                divider
              />
            ) : null}
            <ListRow title="Edit" onPress={onEdit} divider />
            {series.status === 'active' ? (
              <ListRow
                title="Pause"
                subtitle="Keeps the history. Nothing shows as due."
                onPress={() => void setSeriesStatus(series.id, 'paused').then(reload)}
              />
            ) : (
              <ListRow
                title="Resume"
                onPress={() => void setSeriesStatus(series.id, 'active').then(reload)}
              />
            )}
          </Card>

          <Card padded={false}>
            {series.status !== 'ended' ? (
              <ListRow
                title="Stop tracking"
                subtitle="For a subscription you cancelled. History stays."
                onPress={() => void setSeriesStatus(series.id, 'ended').then(reload)}
                divider
              />
            ) : null}
            <ListRow title="Delete" onPress={confirmDelete} trailing={null} />
          </Card>
        </ScrollView>
      ) : null}
    </SafeAreaView>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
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
    sub: { fontSize: font.small, color: colors.textMuted },
    change: { gap: space.xs },
    changeTitle: { fontSize: font.body, fontWeight: '600', color: colors.text },
    changeActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: space.sm,
      marginTop: space.sm,
    },
    scroll: { padding: space.lg, gap: space.lg, paddingBottom: space.xl },
    yearly: {
      marginTop: space.sm,
      marginHorizontal: space.xs,
      fontSize: font.small,
      color: colors.textMuted,
    },
  })
}
