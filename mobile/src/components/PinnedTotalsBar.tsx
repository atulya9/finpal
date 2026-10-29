import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, {
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import type { ActivityTotals } from '../activityTotals'
import { formatPaiseCompact } from '../format'
import type { BudgetProgress } from '../storage'
import { useThemedStyles } from '../ThemeContext'
import { font, radius, space, type ThemeColors } from '../theme'
import { BudgetProgressBar } from './BudgetProgressBar'

const SHOW_MS = 160
const HIDE_MS = 120
const SLIDE_PX = 8

type Props = {
  /** The screen flips this when the totals scroll out of view. No re-render. */
  shown: SharedValue<boolean>
  periodLabel: string
  totals: ActivityTotals
  /** False while the rows reload. The totals text goes with them, as in `TotalsHeader`. */
  ready: boolean
  /** Search or filters narrow the totals. */
  filtered: boolean
  /** Set when Activity is filtered to one budget. Its progress rides under the totals. */
  budget?: BudgetProgress | null
}

/** Slim period and spend / income strip that fades in over the list once the hero scrolls away. */
export function PinnedTotalsBar({ shown, periodLabel, totals, ready, filtered, budget }: Props) {
  const { styles } = useThemedStyles(makeStyles)
  // Only this bar re-renders when it flips. While shown it is opaque, so it
  // absorbs touches instead of passing them to the row underneath.
  const [interactive, setInteractive] = useState(false)
  useAnimatedReaction(
    () => shown.value,
    (on, prev) => {
      if (on !== prev) runOnJS(setInteractive)(on)
    },
  )
  const animatedStyle = useAnimatedStyle(() => {
    const on = shown.value
    const config = { duration: on ? SHOW_MS : HIDE_MS, easing: Easing.out(Easing.cubic) }
    return {
      opacity: withTiming(on ? 1 : 0, config),
      transform: [{ translateY: withTiming(on ? 0 : -SLIDE_PX, config) }],
    }
  })
  return (
    <Animated.View
      pointerEvents={interactive ? 'box-only' : 'none'}
      style={[styles.bar, animatedStyle]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.row}>
        <Text style={styles.period} numberOfLines={1}>
          {periodLabel}
          {filtered ? <Text style={styles.filtered}> · Filtered</Text> : null}
        </Text>
        {ready ? (
          <Text style={styles.totals} numberOfLines={1}>
            <Text style={styles.credit}>{formatPaiseCompact(totals.income)} income</Text>
            {' · '}
            <Text style={styles.debit}>{formatPaiseCompact(totals.spend)} spend</Text>
            {totals.transferred > 0 ? (
              <Text style={styles.moved}>
                {' · '}
                {formatPaiseCompact(totals.transferred)} moved
              </Text>
            ) : null}
          </Text>
        ) : null}
      </View>
      {budget ? <BudgetProgressBar item={budget} thin /> : null}
    </Animated.View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    bar: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 2,
      gap: space.xs,
      paddingHorizontal: space.lg,
      paddingVertical: space.sm,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      borderBottomLeftRadius: radius.md,
      borderBottomRightRadius: radius.md,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space.md,
    },
    period: {
      flexShrink: 1,
      minWidth: 0,
      fontSize: font.small,
      fontWeight: '700',
      color: colors.text,
    },
    totals: {
      flexShrink: 1,
      fontSize: font.small,
      fontWeight: '600',
      color: colors.textMuted,
    },
    filtered: { fontWeight: '600', color: colors.textMuted },
    moved: { color: colors.textMuted },
    debit: { color: colors.debit },
    credit: { color: colors.credit },
  })
}
