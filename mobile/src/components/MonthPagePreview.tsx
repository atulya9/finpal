import { memo, useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { ActivityBudgets } from './ActivityBudgets'
import { TotalsHeader } from './TotalsHeader'
import { TransactionRow } from './TransactionRow'
import type { ActivityFilters } from '../activityFilters'
import { shapeSortedMonthPreview } from '../monthPreview'
import type { BudgetProgress, BudgetRecord } from '../db/budgets'
import { control, font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { IconButton } from '../ui'
import type { ManualTransaction } from '../types'

type Props = {
  rangeKey: number
  title: string
  /** Null until this month is in the cache. Rows are newest-first. */
  rows: readonly ManualTransaction[] | null
  filters: ActivityFilters
  query: string
  /** This month's bars. Null until the cache has them — not the month on screen. */
  budgetActive: readonly BudgetProgress[] | null
  budgetInactive: readonly BudgetRecord[] | null
  budgetsExpanded: boolean
  /** Set for a past month, so the inactive copy matches Activity. */
  budgetPeriodLabel?: string
  caption: string | null
  showHint: boolean
  showTourLink: boolean
  /** Memo key. Styles still come from the theme context. */
  palette: ThemeColors
}

function noop() {}

function samePreview(prev: Props, next: Props): boolean {
  return (
    prev.rangeKey === next.rangeKey &&
    prev.title === next.title &&
    prev.rows === next.rows &&
    prev.filters === next.filters &&
    prev.query === next.query &&
    prev.budgetActive === next.budgetActive &&
    prev.budgetInactive === next.budgetInactive &&
    prev.budgetsExpanded === next.budgetsExpanded &&
    prev.budgetPeriodLabel === next.budgetPeriodLabel &&
    prev.caption === next.caption &&
    prev.showHint === next.showHint &&
    prev.showTourLink === next.showTourLink &&
    prev.palette === next.palette
  )
}

/**
 * Non-interactive top of a neighbour month. Block order matches Activity's list
 * header, including that month's budgets, so a cached swap at scroll 0 does not jump.
 */
export const MonthPagePreview = memo(function MonthPagePreview({
  title,
  rows,
  filters,
  query,
  budgetActive,
  budgetInactive,
  budgetsExpanded,
  budgetPeriodLabel,
  caption,
  showHint,
  showTourLink,
}: Props) {
  const { styles } = useThemedStyles(makeStyles)
  const filterBudgets = useMemo(() => {
    if (!budgetActive || !budgetInactive) return []
    return [...budgetActive.map((item) => item.budget), ...budgetInactive]
  }, [budgetActive, budgetInactive])
  const shaped = useMemo(
    () => (rows ? shapeSortedMonthPreview({ rows, filters, query, budgets: filterBudgets }) : null),
    [rows, filters, query, filterBudgets],
  )
  const shownBudgets = useMemo(() => {
    if (!budgetActive || !budgetInactive) return null
    if (filters.budgetIds.length === 0) {
      return { active: budgetActive, inactive: budgetInactive }
    }
    const picked = new Set(filters.budgetIds)
    return {
      active: budgetActive.filter((item) => picked.has(item.budget.id)),
      inactive: budgetInactive.filter((item) => picked.has(item.id)),
    }
  }, [budgetActive, budgetInactive, filters.budgetIds])
  const showBudgetChrome =
    shownBudgets != null && (shownBudgets.active.length > 0 || shownBudgets.inactive.length > 0)
  const detail = title.replace(/ \d{4}$/, '')
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.root}
    >
      <View style={styles.monthRow}>
        <View style={styles.monthSwitcher}>
          <View style={styles.chevronSpacer} />
          <Text
            style={styles.monthName}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {title}
          </Text>
          <View style={styles.chevronSpacer} />
        </View>
        <View style={styles.monthActions}>
          <View style={styles.monthAction}>
            <Text style={styles.monthActionText}>History</Text>
          </View>
        </View>
      </View>
      {shaped ? (
        <>
          <TotalsHeader totals={shaped.totals} caption={caption} />
          {showHint || showTourLink ? (
            <View style={styles.intro}>
              {showHint ? (
                <View style={styles.introRow}>
                  <Text style={styles.introText}>
                    Activity is this month. History is the whole year.
                  </Text>
                  <IconButton
                    icon="close"
                    tone="muted"
                    size={18}
                    accessibilityLabel="Dismiss"
                    onPress={noop}
                  />
                </View>
              ) : null}
              {showTourLink ? (
                <View style={styles.introRow}>
                  <View style={styles.introLinkHit}>
                    <Text style={styles.introLink}>Explore the tutorial</Text>
                  </View>
                  <IconButton
                    icon="close"
                    tone="muted"
                    size={18}
                    accessibilityLabel="Dismiss"
                    onPress={noop}
                  />
                </View>
              ) : null}
            </View>
          ) : null}
          {shaped.reviewCount > 0 ? (
            <View style={styles.review}>
              <View style={styles.reviewCopy}>
                <Text style={styles.reviewTitle}>
                  {`${shaped.reviewCount} text${shaped.reviewCount === 1 ? '' : 's'} to review`}
                </Text>
                <Text style={styles.reviewBody}>
                  Confirm or ignore. They are not in the totals.
                </Text>
              </View>
              <Text style={styles.reviewMore}>›</Text>
            </View>
          ) : null}
          {shownBudgets ? (
            <ActivityBudgets
              active={shownBudgets.active as BudgetProgress[]}
              inactive={shownBudgets.inactive as BudgetRecord[]}
              expanded={budgetsExpanded}
              periodLabel={budgetPeriodLabel}
              fillCollapsed={
                filters.budgetIds.length > 0 ||
                (budgetPeriodLabel != null && shownBudgets.active.length === 0)
              }
              onToggle={noop}
            />
          ) : null}
          <View style={[styles.detailLink, showBudgetChrome && styles.detailLinkAfterBudget]}>
            <Text style={styles.detailLinkText}>{detail} in detail ›</Text>
          </View>
          {shaped.rows.length > 0 ? (
            shaped.rows.map((item) => (
              <TransactionRow
                key={item.id}
                item={item}
                selecting={false}
                selected={false}
                onPress={noop}
                onLongPress={noop}
              />
            ))
          ) : (
            <View style={[styles.empty, showBudgetChrome && styles.emptyUnderHeader]}>
              <Text style={styles.emptyTitle}>
                {rows == null || rows.length === 0
                  ? 'No transactions this month'
                  : 'No matching transactions'}
              </Text>
              <Text style={styles.emptyBody}>
                {rows == null || rows.length === 0
                  ? 'Open the Add tab and save a transaction.'
                  : query.trim().length > 0
                    ? 'Try a note, category, account, label, or amount.'
                    : 'Try different filters.'}
              </Text>
            </View>
          )}
        </>
      ) : (
        <View style={styles.placeholder}>
          <View style={styles.bar} />
          <View style={styles.barShort} />
        </View>
      )}
    </View>
  )
}, samePreview)

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },
    monthRow: {
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-start',
    },
    monthSwitcher: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 1,
      minWidth: 0,
      gap: space.xs,
    },
    chevronSpacer: {
      width: control.back,
      height: control.back,
    },
    monthName: {
      width: 148,
      flexShrink: 1,
      textAlign: 'center',
      fontSize: font.body,
      fontWeight: '700',
      color: colors.text,
    },
    monthActions: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 0,
      marginLeft: 'auto',
    },
    monthAction: {
      flexShrink: 0,
      minHeight: touchMin - space.sm,
      justifyContent: 'center',
      paddingLeft: space.sm,
    },
    monthActionText: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.primary,
    },
    intro: {
      marginTop: space.md,
      paddingHorizontal: space.lg,
      gap: space.xs,
    },
    introRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
    },
    introText: {
      flex: 1,
      fontSize: font.small,
      lineHeight: 18,
      color: colors.textMuted,
    },
    introLinkHit: {
      flex: 1,
      minHeight: touchMin - space.sm,
      justifyContent: 'center',
    },
    introLink: {
      fontSize: font.small,
      fontWeight: '600',
      color: colors.primary,
    },
    review: {
      marginTop: space.md,
      marginHorizontal: space.lg,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      paddingHorizontal: space.md,
      paddingVertical: space.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
    },
    reviewCopy: { flex: 1 },
    reviewTitle: { fontSize: font.body, fontWeight: '700', color: colors.text },
    reviewBody: { marginTop: space.xxs, fontSize: font.caption, color: colors.textMuted },
    reviewMore: { color: colors.textMuted, fontSize: font.label, fontWeight: '600' },
    detailLink: {
      paddingHorizontal: space.lg,
      paddingTop: space.md,
      paddingBottom: space.sm,
      alignSelf: 'flex-start',
    },
    detailLinkText: { color: colors.primary, fontSize: font.small, fontWeight: '700' },
    detailLinkAfterBudget: { paddingTop: 0 },
    empty: {
      alignItems: 'center',
      gap: space.sm,
    },
    emptyUnderHeader: {
      paddingHorizontal: space.xl,
      paddingVertical: space.xl,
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
    placeholder: {
      paddingHorizontal: space.lg,
      paddingTop: space.xl,
      gap: space.md,
    },
    bar: {
      height: 12,
      width: '46%',
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
    },
    barShort: {
      height: 10,
      width: '28%',
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
    },
  })
}
