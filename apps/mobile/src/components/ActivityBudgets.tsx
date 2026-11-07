import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { BudgetProgressBar } from './BudgetProgressBar'
import { budgetGlance } from '../activityFilters'
import { formatBudgetTitle, formatPaiseAsInr } from '../format'
import type { BudgetProgress, BudgetRecord } from '../storage'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { displayAccent, font, opacity, space, touchMin, type ThemeColors } from '../theme'

type Props = {
  active: BudgetProgress[]
  inactive: BudgetRecord[]
  expanded: boolean
  /** Historical month shown by Activity, when different from this month. */
  periodLabel?: string
  /** Fill leftover glance slots with unpinned / selected budgets. */
  fillCollapsed?: boolean
  onToggle: () => void
}

export function ActivityBudgets({
  active,
  inactive,
  expanded,
  periodLabel,
  fillCollapsed = false,
  onToggle,
}: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const pinned = active
    .filter((item) => item.budget.pinOrder !== null)
    .sort((a, b) => (a.budget.pinOrder ?? 0) - (b.budget.pinOrder ?? 0))
  const more = active.filter((item) => item.budget.pinOrder === null)
  const glance = budgetGlance(pinned, more, inactive, fillCollapsed)
  const visible = expanded ? active : glance.active
  const visibleInactive = expanded ? inactive : glance.inactive
  const extra = glance.extra
  const totalCount = active.length + inactive.length
  const inactiveMessage = periodLabel ? `Not active in ${periodLabel}` : 'Not in a current period'

  if (totalCount === 0) return null

  return (
    <View style={styles.block}>
      {visible.map((item) => (
        <BudgetProgressBar key={item.budget.id} item={item} />
      ))}
      {visibleInactive.length > 0 ? (
        <View style={styles.inactiveSection}>
          <Text style={styles.sectionTitle}>{inactiveMessage}</Text>
          {visibleInactive.map((item) => (
            <InactiveRow key={item.id} item={item} message={inactiveMessage} />
          ))}
        </View>
      ) : null}
      {extra ? (
        <Pressable
          onPress={onToggle}
          style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={toggleLabel(expanded, totalCount)}
        >
          <Text style={styles.toggleText}>{toggleLabel(expanded, totalCount)}</Text>
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={colors.primary}
          />
        </Pressable>
      ) : null}
    </View>
  )
}

function InactiveRow({ item, message }: { item: BudgetRecord; message: string }) {
  const { scheme } = useTheme()
  const { styles } = useThemedStyles(makeStyles)
  const title = formatBudgetTitle(item)
  const accent = displayAccent(item.color, scheme)
  return (
    <View
      style={styles.inactiveRow}
      accessibilityRole="text"
      accessibilityLabel={`${title}, ${message}`}
    >
      <View style={[styles.dot, { backgroundColor: accent }]} />
      <View style={styles.inactiveMain}>
        <Text style={styles.inactiveTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.inactiveMeta}>{message}</Text>
      </View>
      <Text style={styles.inactiveAmount}>{formatPaiseAsInr(item.amountPaise)}</Text>
    </View>
  )
}

function toggleLabel(expanded: boolean, totalCount: number): string {
  if (expanded) return 'Show less'
  if (totalCount === 1) return 'See budget'
  return `See all ${totalCount} budgets`
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    block: {
      marginTop: space.md,
      marginBottom: space.md,
      paddingHorizontal: space.lg,
      paddingTop: space.md,
      paddingBottom: space.md,
      gap: space.md,
    },
    inactiveSection: {
      gap: space.sm,
      marginHorizontal: -space.lg,
    },
    sectionTitle: {
      paddingHorizontal: space.lg,
      paddingTop: space.sm,
      fontSize: font.small,
      fontWeight: '700',
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    inactiveRow: {
      minHeight: touchMin,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.lg,
      gap: space.sm,
    },
    dot: {
      width: 10,
      height: 10,
      borderRadius: 5, // design-exempt: circle, half of the 10px dot; radius.xs would square it
    },
    inactiveMain: {
      flex: 1,
      minWidth: 0,
    },
    inactiveTitle: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    inactiveMeta: {
      marginTop: space.xxs,
      fontSize: font.caption,
      color: colors.textMuted,
    },
    inactiveAmount: {
      fontSize: font.body,
      fontWeight: '700',
      color: colors.textMuted,
    },
    toggle: {
      minHeight: touchMin,
      marginHorizontal: -space.sm,
      paddingHorizontal: space.sm,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    toggleText: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.primary,
    },
    pressed: {
      opacity: opacity.pressed,
    },
  })
}
