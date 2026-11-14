import { memo, useCallback, useEffect, useMemo, useRef } from 'react'
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle } from 'react-native-reanimated'
import { ActivityBudgets } from './ActivityBudgets'
import { ACTIVITY_SEARCH_INSET } from './ActivitySearchBar'
import { ActivityHero, HeroSpacer, useHeroCollapse } from './ActivityHero'
import { RecurringBillsLine } from './RecurringBillsLine'
import { TransactionRow } from './TransactionRow'
import {
  budgetsPinned,
  cardDirectlyBefore,
  cardPrecedes,
  headerCards,
  totalsPinned,
  type ActivityCard,
} from '../activityCards'
import type { ActivityFilters } from '../activityFilters'
import { transactionMatchesFilters } from '../activityFilters'
import { transactionMatchesSearch } from '../activitySearch'
import type { ListCatalogs } from '../savedLists'
import type { SavedFilterRecord } from '../db/savedFilters'
import { rangeForMonthKey, shapeSortedMonthPreview } from '../monthPreview'
import { ActivityDataCard, isDataCard } from './ActivityDataCard'
import { decideHeroSnap, heroCollapseRange } from '../heroCollapse'
import { barBudget } from '../pinnedTotals'
import { clampScrollOffset, previewRowLimit } from '../scrollMemory'
import type { BudgetProgress, BudgetRecord } from '../db/budgets'
import { control, font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { IconButton } from '../ui'
import type { ManualTransaction } from '../types'

type Props = {
  rangeKey: number
  title: string
  /** `YYYY-MM`, for the bills line. */
  month: string
  /** Activity's ledger refresh, so the bills line reads the same cache. */
  refreshKey: number
  /** Activity's data-card refresh, so cards here read the same cache. */
  cardDataKey: number
  /** Null until this month is in the cache. Rows are newest-first. */
  rows: readonly ManualTransaction[] | null
  filters: ActivityFilters
  query: string
  /** This month's bars. Null until the cache has them — not the month on screen. */
  budgetActive: readonly BudgetProgress[] | null
  budgetInactive: readonly BudgetRecord[] | null
  budgetsExpanded: boolean
  /** Activity's layout. The preview draws the same cards in the same order. */
  cards: readonly ActivityCard[]
  /** Saved lists, for the cards that use one. */
  lists: readonly SavedFilterRecord[]
  listCatalogs: ListCatalogs | null
  /** Set for a past month, so the inactive copy matches Activity. */
  budgetPeriodLabel?: string
  caption: string | null
  showHint: boolean
  showTourLink: boolean
  /** Where this month was left in Activity (0 for the top). The preview paints from there. */
  scrollOffset: number
  /** Memo key. Styles still come from the theme context. */
  palette: ThemeColors
}

function noop() {}

function samePreview(prev: Props, next: Props): boolean {
  return (
    prev.rangeKey === next.rangeKey &&
    prev.title === next.title &&
    prev.month === next.month &&
    prev.refreshKey === next.refreshKey &&
    prev.cardDataKey === next.cardDataKey &&
    prev.rows === next.rows &&
    prev.filters === next.filters &&
    prev.query === next.query &&
    prev.budgetActive === next.budgetActive &&
    prev.budgetInactive === next.budgetInactive &&
    prev.budgetsExpanded === next.budgetsExpanded &&
    prev.cards === next.cards &&
    prev.lists === next.lists &&
    prev.listCatalogs === next.listCatalogs &&
    prev.budgetPeriodLabel === next.budgetPeriodLabel &&
    prev.caption === next.caption &&
    prev.showHint === next.showHint &&
    prev.showTourLink === next.showTourLink &&
    prev.scrollOffset === next.scrollOffset &&
    prev.palette === next.palette
  )
}

/**
 * Non-interactive neighbour month. Block order matches Activity's list header,
 * including that month's budgets, so a cached swap does not jump. It is drawn
 * at the offset that month was left at, with the same hero and bar Activity
 * would show there, and paints enough rows to reach it. Past
 * `PREVIEW_ROWS_CAP` rows (or the end of what it painted) it stops short.
 */
export const MonthPagePreview = memo(function MonthPagePreview({
  rangeKey,
  title,
  month,
  refreshKey,
  cardDataKey,
  rows,
  filters,
  query,
  budgetActive,
  budgetInactive,
  budgetsExpanded,
  cards,
  lists,
  listCatalogs,
  budgetPeriodLabel,
  caption,
  showHint,
  showTourLink,
  scrollOffset,
}: Props) {
  const { styles } = useThemedStyles(makeStyles)
  const filterBudgets = useMemo(() => {
    if (!budgetActive || !budgetInactive) return []
    return [...budgetActive.map((item) => item.budget), ...budgetInactive]
  }, [budgetActive, budgetInactive])
  const shaped = useMemo(
    () =>
      rows
        ? shapeSortedMonthPreview({
            rows,
            filters,
            query,
            budgets: filterBudgets,
            limit: previewRowLimit(scrollOffset),
          })
        : null,
    [rows, filters, query, filterBudgets, scrollOffset],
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
  const header = useMemo(() => headerCards(cards, true), [cards])
  const screenWindow = useMemo(() => {
    const range = rangeForMonthKey(rangeKey)
    return { from: range.from.getTime(), to: range.to.getTime() }
  }, [rangeKey])
  // What that month's data cards describe: every row its list will show, not just the ones painted.
  const shownRows = useMemo(
    () =>
      rows && header.some(isDataCard)
        ? rows.filter(
            (item) =>
              transactionMatchesFilters(item, filters, filterBudgets as BudgetRecord[]) &&
              transactionMatchesSearch(item, query),
          )
        : null,
    [rows, header, filters, filterBudgets, query],
  )
  const showBudgetChrome =
    header.some((card) => card.type === 'budgets') &&
    shownBudgets != null &&
    (shownBudgets.active.length > 0 || shownBudgets.inactive.length > 0)
  const detailAfterBudget = showBudgetChrome && cardPrecedes(header, 'budgets', 'monthDetail')
  // The budget card already leaves room below it.
  const billsAfterBudget = showBudgetChrome && cardDirectlyBefore(header, 'budgets', 'bills')
  const detail = title.replace(/ \d{4}$/, '')
  const budget = useMemo(
    () =>
      shownBudgets
        ? barBudget(filters.budgetIds, shownBudgets.active, budgetsPinned(header))
        : null,
    [filters.budgetIds, header, shownBudgets],
  )

  // The same collapse arithmetic as the live page, on a value that never moves:
  // the saved offset, clamped to what this preview painted and settled at an
  // end the way the live page settles a clamped restore. It starts at the saved
  // offset so the first frame is already the right bar.
  const collapse = useHeroCollapse(scrollOffset, budget !== null)
  const pinTotals = totalsPinned(cards)
  const sizes = useRef({ viewport: 0, content: 0 })
  const applyOffset = useCallback(() => {
    const { viewport, content } = sizes.current
    if (viewport <= 0 || content <= 0) return
    const clamped = clampScrollOffset(scrollOffset, content, viewport)
    const range = heroCollapseRange(collapse.expandedHeight.value, collapse.collapsedHeight.value)
    const snapped = pinTotals ? decideHeroSnap(clamped, range, content - viewport) : null
    collapse.scrollY.value = snapped ?? clamped
  }, [collapse.collapsedHeight, collapse.expandedHeight, collapse.scrollY, pinTotals, scrollOffset])
  useEffect(applyOffset, [applyOffset, shaped])
  // The hero measures itself after the first layout, which moves the end of its range.
  useAnimatedReaction(
    () => collapse.expandedHeight.value + collapse.collapsedHeight.value,
    () => runOnJS(applyOffset)(),
    [applyOffset],
  )
  const onRootLayout = (event: LayoutChangeEvent) => {
    sizes.current.viewport = event.nativeEvent.layout.height
    applyOffset()
  }
  const onContentLayout = (event: LayoutChangeEvent) => {
    sizes.current.content = event.nativeEvent.layout.height
    applyOffset()
  }
  const contentStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -collapse.scrollY.value }],
  }))

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.root}
      onLayout={onRootLayout}
    >
      <Animated.View onLayout={onContentLayout} style={[styles.content, contentStyle]}>
        <HeroSpacer totals={shaped?.totals ?? null} caption={shaped ? caption : null} />
        {shaped ? (
          <>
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
                      <Text style={styles.introLink}>Take a short tour</Text>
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
            {header.map((card) => {
              if (card.type === 'budgets') {
                return shownBudgets ? (
                  <ActivityBudgets
                    key={card.id}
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
                ) : null
              }
              if (isDataCard(card)) {
                return (
                  <ActivityDataCard
                    key={card.id}
                    card={card}
                    screen={screenWindow}
                    shown={shownRows}
                    lists={lists}
                    listCatalogs={listCatalogs}
                    screenFilter={filters.filter}
                    refreshKey={cardDataKey}
                  />
                )
              }
              if (card.type === 'bills') {
                return (
                  <View key={card.id} style={styles.billsLine}>
                    <RecurringBillsLine
                      month={month}
                      refreshKey={refreshKey}
                      afterBudget={billsAfterBudget}
                    />
                  </View>
                )
              }
              if (card.type === 'monthDetail') {
                return (
                  <View
                    key={card.id}
                    style={[styles.detailLink, detailAfterBudget && styles.detailLinkAfterBudget]}
                  >
                    <Text style={styles.detailLinkText}>{detail} in detail ›</Text>
                  </View>
                )
              }
              return null
            })}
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
      </Animated.View>
      <ActivityHero
        collapse={collapse}
        lead={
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
        }
        historyAction={
          <View style={styles.monthAction}>
            <Text style={styles.monthActionText}>History</Text>
          </View>
        }
        totals={shaped?.totals ?? null}
        caption={shaped ? caption : null}
        budget={budget}
        pinned={pinTotals}
      />
    </View>
  )
}, samePreview)

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    // Room under the last row, as the live list has, so the offsets clamp alike.
    content: { paddingBottom: ACTIVITY_SEARCH_INSET },
    root: {
      flex: 1,
      overflow: 'hidden',
      backgroundColor: colors.background,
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
    billsLine: { paddingHorizontal: space.lg },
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
