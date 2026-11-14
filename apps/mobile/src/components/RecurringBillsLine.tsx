import { useCallback, useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useFocusEffect } from '@react-navigation/native'
import {
  loadRecurringMonth,
  recurringRevision,
  subscribeRecurringChange,
  today,
} from '../db/recurring'
import { formatPaiseAsInr } from '../format'
import { recurringMonth, recurringMonthLine, shiftMonth } from '../recurring'
import { font, opacity, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'

type Line = NonNullable<ReturnType<typeof recurringMonthLine>> & {
  duePaise: number
  /** Only suggestions so far: "Recurring: 3 found". */
  found?: boolean
}

/** Lines by month, for one ledger refresh and recurring revision. Lets a swiped-to month paint at once. */
const cache = { key: '', lines: new Map<string, Line | null>() }

function cacheFor(refreshKey: number): Map<string, Line | null> {
  const key = `${refreshKey}:${recurringRevision()}:${today()}`
  if (cache.key !== key) {
    cache.key = key
    cache.lines = new Map()
  }
  return cache.lines
}

async function loadLine(month: string, refreshKey: number): Promise<Line | null> {
  const lines = cacheFor(refreshKey)
  if (lines.has(month)) return lines.get(month) ?? null
  const data = await loadRecurringMonth(month)
  let line: Line | null = null
  if (data.series.length > 0) {
    const summary = recurringMonth(data, month, today())
    const next = recurringMonthLine(summary)
    const suggested = data.series.filter((series) => series.status === 'suggested').length
    line = next
      ? { ...next, duePaise: summary.duePaise }
      : suggested > 0
        ? {
            left: `Recurring: ${suggested} found`,
            right: null,
            attention: false,
            duePaise: 0,
            found: true,
          }
        : null
  }
  cacheFor(refreshKey).set(month, line)
  return line
}

/** The cached line for a month, or undefined when it has not been loaded. */
function peekLine(month: string, refreshKey: number): Line | null | undefined {
  return cacheFor(refreshKey).get(month)
}

/**
 * One tappable line on Activity: "Bills: 5 of 7 paid · ₹6,840 due ›". Nothing when no bills.
 * Without `onPress` it is the still copy drawn on a neighbour month while swiping.
 */
export function RecurringBillsLine({
  month,
  refreshKey,
  onPress,
  afterBudget = false,
}: {
  month: string
  refreshKey: number
  onPress?: () => void
  /** Drawn right under the budget card, whose bottom margin already leaves room. */
  afterBudget?: boolean
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const [loaded, setLoaded] = useState<{ month: string; line: Line | null } | null>(null)
  const [focusTick, setFocusTick] = useState(0)
  useFocusEffect(useCallback(() => setFocusTick((tick) => tick + 1), []))
  // A shade Mark paid or new suggestions while Activity stays open.
  useEffect(() => subscribeRecurringChange(() => setFocusTick((tick) => tick + 1)), [])

  const interactive = onPress != null
  useEffect(() => {
    if (!interactive) return
    let live = true
    void loadLine(month, refreshKey)
      .then((line) => {
        if (live) setLoaded({ month, line })
        // Neighbours, so a swipe paints them straight away.
        void loadLine(shiftMonth(month, -1), refreshKey).catch(() => undefined)
        void loadLine(shiftMonth(month, 1), refreshKey).catch(() => undefined)
      })
      .catch((error: unknown) => {
        console.warn('recurring line', error)
        if (live) setLoaded({ month, line: null })
      })
    return () => {
      live = false
    }
  }, [month, refreshKey, focusTick, interactive])

  const cached = peekLine(month, refreshKey)
  const line = cached !== undefined ? cached : loaded?.month === month ? loaded.line : null
  if (!line) return null
  const right = line.right ? `${formatPaiseAsInr(line.duePaise)} due` : null
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.line,
        afterBudget && styles.lineAfterBudget,
        line.attention && styles.attention,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={[line.left, right].filter(Boolean).join(', ')}
      accessibilityHint="Opens recurring bills for this month"
    >
      <View style={styles.left}>
        <Ionicons
          name={
            line.attention ? 'alert-circle-outline' : line.found ? 'sparkles-outline' : 'repeat'
          }
          size={18}
          color={line.attention ? colors.danger : colors.primary}
        />
        <Text style={styles.text} numberOfLines={1}>
          {line.left}
        </Text>
      </View>
      <Text style={styles.text} numberOfLines={1}>
        {right ? `${right} ›` : '›'}
      </Text>
    </Pressable>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    line: {
      minHeight: touchMin,
      marginVertical: space.sm,
      paddingHorizontal: space.md,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.primaryMuted,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space.sm,
    },
    // Cancels the budget card's bottom margin, so the gap above matches the one below.
    lineAfterBudget: { marginTop: space.sm - space.md },
    attention: { borderColor: colors.danger },
    left: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1 },
    text: { fontSize: font.small, fontWeight: '600', color: colors.text, flexShrink: 1 },
    pressed: { opacity: opacity.pressed },
  })
}
