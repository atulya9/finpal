import { StyleSheet, Text, View } from 'react-native'
import { formatCategoryLabel, formatPaiseCompact } from '../format'
import type { BudgetProgress } from '../storage'
import { colors, font, space } from '../theme'

type Props = {
  items: BudgetProgress[]
}

export function ActivityBudgets({ items }: Props) {
  if (items.length === 0) return null

  return (
    <View style={styles.block}>
      {items.map((item) => (
        <BudgetBar key={item.budget.id} item={item} />
      ))}
    </View>
  )
}

function BudgetBar({ item }: { item: BudgetProgress }) {
  const title = budgetTitle(item)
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
        <View style={[styles.dot, { backgroundColor: item.budget.color }]} />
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
              backgroundColor: item.budget.color,
            },
          ]}
        />
      </View>
      <Text style={styles.caption}>{caption}</Text>
    </View>
  )
}

function budgetTitle(item: BudgetProgress): string {
  if (item.budget.categoryName) {
    return formatCategoryLabel(
      item.budget.categoryName,
      item.budget.categoryEmoji,
    )
  }
  return 'Overall'
}

const styles = StyleSheet.create({
  block: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.lg,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: space.md,
  },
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
