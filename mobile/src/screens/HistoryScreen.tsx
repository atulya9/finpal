import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { BottomSheet } from '../components/BottomSheet'
import { NetYearChart } from '../components/NetYearChart'
import { StepChevron } from '../components/StepChevron'
import { formatPaiseAsInr, formatPaiseCompact } from '../format'
import {
  summarizeMonth,
  yearBuckets,
  type MonthSummary,
} from '../monthSummary'
import { loadTransactions, loadTransactionYears } from '../storage'
import { font, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  year?: number
  onBack: () => void
  onOpenMonth: (monthKey: string) => void
}

export function HistoryScreen({ year: yearProp, onBack, onOpenMonth }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const now = useMemo(() => new Date(), [])
  const currentYear = now.getFullYear()
  const [years, setYears] = useState<number[] | null>(null)
  const [year, setYear] = useState(yearProp ?? currentYear)
  const [months, setMonths] = useState<MonthSummary[] | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)

  useAndroidBackPress(
    useCallback(() => {
      if (pickerOpen) {
        setPickerOpen(false)
        return true
      }
      onBack()
      return true
    }, [onBack, pickerOpen]),
  )

  useEffect(() => {
    if (yearProp != null) setYear(yearProp)
  }, [yearProp])

  useEffect(() => {
    let alive = true
    void loadTransactionYears().then((found) => {
      if (!alive) return
      const list = found.includes(currentYear) ? found : [currentYear, ...found]
      setYears(list)
    })
    return () => {
      alive = false
    }
  }, [currentYear])

  useEffect(() => {
    let alive = true
    setMonths(null)
    const from = new Date(year, 0, 1)
    const to = new Date(year + 1, 0, 1)
    void loadTransactions({ from, to }).then((txns) => {
      if (!alive) return
      const buckets = yearBuckets(year, now)
      setMonths(buckets.map((bucket) => summarizeMonth(txns, bucket, now)))
    })
    return () => {
      alive = false
    }
  }, [now, year])

  const earliest = years?.[years.length - 1] ?? year
  const canBack = year > earliest
  const canForward = year < currentYear

  const totals = useMemo(() => {
    let income = 0
    let spend = 0
    for (const month of months ?? []) {
      income += month.incomePaise
      spend += month.spendPaise
    }
    return { income, spend, net: income - spend }
  }, [months])

  const selectedKey =
    year === currentYear
      ? `${currentYear}-${String(now.getMonth() + 1).padStart(2, '0')}`
      : null

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable
          onPress={onBack}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel="Back to Activity"
        >
          <Text style={styles.backText}>‹ Activity</Text>
        </Pressable>

        <View style={styles.yearLine}>
          <StepChevron
            direction="back"
            size={40}
            disabled={!canBack}
            onPress={() => setYear((value) => value - 1)}
            accessibilityLabel="Previous year"
          />
          <Pressable
            onPress={() => setPickerOpen(true)}
            style={styles.yearBtn}
            accessibilityRole="button"
            accessibilityLabel={`Choose a year, ${year} selected`}
          >
            <Text style={styles.year}>{year}</Text>
            <Text style={styles.caret}>▾</Text>
          </Pressable>
          <StepChevron
            direction="forward"
            size={40}
            disabled={!canForward}
            onPress={() => setYear((value) => value + 1)}
            accessibilityLabel="Next year"
          />
        </View>

        {months == null ? (
          <ActivityIndicator color={colors.primary} style={styles.spinner} />
        ) : (
          <>
            <Text
              style={[
                styles.hero,
                totals.net > 0 ? styles.credit : totals.net < 0 ? styles.debit : null,
              ]}
            >
              {signedInr(totals.net)}
            </Text>
            <Text style={styles.sub}>
              {totals.net > 0 ? 'saved' : totals.net < 0 ? 'over' : 'even'}
              {' · '}
              <Text style={styles.credit}>{formatPaiseCompact(totals.income)} in</Text>
              {' · '}
              <Text style={styles.debit}>{formatPaiseCompact(totals.spend)} out</Text>
            </Text>
            <NetYearChart
              months={months}
              selectedKey={selectedKey}
              onSelect={onOpenMonth}
            />
            {months.map((month) => (
              <Pressable
                key={month.bucket.key}
                onPress={() => onOpenMonth(month.bucket.key)}
                style={styles.row}
                accessibilityRole="button"
                accessibilityLabel={month.bucket.title}
              >
                <View style={styles.rowCopy}>
                  <Text
                    style={[
                      styles.rowTitle,
                      month.bucket.key === selectedKey && styles.rowTitleOn,
                    ]}
                  >
                    {month.bucket.title.replace(/ \d{4}$/, '')}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {formatPaiseCompact(month.incomePaise)} in ·{' '}
                    {formatPaiseCompact(month.spendPaise)} out
                  </Text>
                </View>
                <Text
                  style={[
                    styles.rowAmt,
                    month.netPaise > 0
                      ? styles.credit
                      : month.netPaise < 0
                        ? styles.debit
                        : null,
                  ]}
                >
                  {signedCompact(month.netPaise)}
                </Text>
              </Pressable>
            ))}
          </>
        )}
      </ScrollView>

      <BottomSheet visible={pickerOpen} onClose={() => setPickerOpen(false)}>
        <Text style={styles.sheetLabel}>Years on this phone</Text>
        <ScrollView style={styles.yearList} keyboardShouldPersistTaps="handled">
          {(years ?? [currentYear]).map((item) => (
            <Pressable
              key={item}
              onPress={() => {
                setYear(item)
                setPickerOpen(false)
              }}
              style={styles.pick}
              accessibilityRole="button"
              accessibilityState={{ selected: item === year }}
            >
              <Text style={styles.pickYear}>{item}</Text>
              <Text style={styles.pickMeta}>
                {item === currentYear ? 'This year' : '›'}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <Text style={styles.sheetNote}>
          Only years that have transactions. The chart and the month list both change.
        </Text>
      </BottomSheet>
    </SafeAreaView>
  )
}

function signedInr(paise: number): string {
  const body = formatPaiseAsInr(Math.abs(paise))
  if (paise < 0) return `−${body}`
  return body
}

function signedCompact(paise: number): string {
  const body = formatPaiseCompact(Math.abs(paise))
  if (paise > 0) return `+${body}`
  if (paise < 0) return `−${body}`
  return body
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingHorizontal: space.lg, paddingBottom: space.xl },
    back: { minHeight: touchMin, justifyContent: 'center', alignSelf: 'flex-start' },
    backText: { color: colors.primary, fontSize: font.body, fontWeight: '700' },
    yearLine: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: space.sm,
    },
    yearBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: touchMin },
    year: { fontSize: 28, fontWeight: '700', color: colors.text, letterSpacing: -0.5 },
    caret: { color: colors.primary, fontSize: 14, fontWeight: '700' },
    spinner: { marginTop: space.xl },
    hero: {
      marginTop: space.md,
      fontSize: 40,
      fontWeight: '600',
      color: colors.text,
      letterSpacing: -0.8,
    },
    sub: {
      marginTop: space.sm,
      marginBottom: space.md,
      color: colors.textMuted,
      fontSize: font.small,
      fontWeight: '600',
    },
    credit: { color: colors.credit },
    debit: { color: colors.debit },
    row: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    rowCopy: { flex: 1, minWidth: 0 },
    rowTitle: { fontSize: font.body, fontWeight: '700', color: colors.text },
    rowTitleOn: { color: colors.primary },
    rowMeta: { marginTop: 2, fontSize: font.caption, color: colors.textMuted, fontWeight: '600' },
    rowAmt: { fontSize: font.body, fontWeight: '700', color: colors.text },
    yearList: { maxHeight: 320 },
    sheetLabel: {
      color: colors.textMuted,
      fontSize: font.small,
      fontWeight: '700',
      marginBottom: space.sm,
    },
    pick: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    pickYear: { fontSize: 18, fontWeight: '700', color: colors.text },
    pickMeta: { color: colors.primary, fontSize: font.small, fontWeight: '700' },
    sheetNote: {
      marginTop: space.md,
      color: colors.textMuted,
      fontSize: font.small,
      lineHeight: 20,
    },
  })
}
