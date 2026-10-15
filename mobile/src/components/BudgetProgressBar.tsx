import { StyleSheet, Text, View } from 'react-native'
import { formatBudgetScope, formatPaiseCompact } from '../format'
import type { BudgetProgress } from '../storage'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { displayAccent, font, space, type ThemeColors } from '../theme'

/** Light red accent for a full bar. `displayAccent` swaps in the dark twin. */
const OVER_ACCENT = '#dc2626'

export function BudgetProgressBar({ item }: { item: BudgetProgress }) {
  const { scheme } = useTheme()
  const { styles } = useThemedStyles(makeStyles)
  const accent = displayAccent(item.budget.color, scheme)
  const barColor = item.over ? displayAccent(OVER_ACCENT, scheme) : accent
  const title = formatBudgetScope(item.budget)
  const remaining = formatPaiseCompact(Math.abs(item.remainingPaise))
  const hero = item.over ? `over by ${remaining}` : `${remaining} left`
  const caption = `${formatPaiseCompact(item.spentPaise)} / ${formatPaiseCompact(item.budget.amountPaise)} · ${item.window.label}`

  return (
    <View
      style={styles.item}
      accessibilityRole="summary"
      accessibilityLabel={`${title}, ${hero}, ${caption}`}
    >
      <View style={styles.top}>
        <View style={[styles.dot, { backgroundColor: accent }]} />
        <Text style={styles.name} numberOfLines={1}>
          {title}
        </Text>
        <Text
          style={[styles.hero, item.over && styles.heroOver]}
          numberOfLines={1}
        >
          {hero}
        </Text>
      </View>
      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            {
              width: `${Math.round(item.ratio * 100)}%`,
              backgroundColor: barColor,
            },
          ]}
        />
      </View>
      <Text style={styles.caption}>{caption}</Text>
    </View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
  item: {
    gap: 6,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  name: {
    flex: 1,
    minWidth: 0,
    fontSize: font.body,
    fontWeight: '600',
    color: colors.text,
  },
  hero: {
    flexShrink: 0,
    fontSize: font.body,
    fontWeight: '700',
    color: colors.text,
  },
  heroOver: {
    color: colors.debit,
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  fill: {
    height: 6,
    borderRadius: 3,
  },
  caption: {
    fontSize: font.caption,
    color: colors.textMuted,
  },
  })
}
