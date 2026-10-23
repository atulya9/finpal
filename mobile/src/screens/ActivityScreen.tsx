import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  CommonActions,
  useFocusEffect,
  useNavigation,
  type NavigationProp,
} from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { MonthPagePreview } from '../components/MonthPagePreview'
import { MonthPager, type MonthPagerHandle } from '../components/MonthPager'
import { StepChevron } from '../components/StepChevron'
import { TourAnchor } from '../components/TourAnchor'
import { ActivityBudgets } from '../components/ActivityBudgets'
import { ActivityFilterSheet } from '../components/ActivityFilterSheet'
import {
  ACTIVITY_SEARCH_INSET,
  ActivitySearchBar,
} from '../components/ActivitySearchBar'
import { TotalsHeader } from '../components/TotalsHeader'
import { TransactionRow } from '../components/TransactionRow'
import {
  activeFilterCount,
  activeMonthCursor,
  defaultFilters,
  filterRange,
  filtersForOpenInActivity,
  clearedFilters,
  historyFacetResolves,
  isCurrentMonthCursor,
  isCurrentMonthView,
  monthCursorTitle,
  rangeCaption,
  shiftMonthCursor,
  transactionMatchesFilters,
  pruneMissingIds,
  withCurrentMonth,
  type ActivityFilters,
  type HistoryFacet,
} from '../activityFilters'
import { transactionMatchesSearch } from '../activitySearch'
import { activityTotals, totalsCaption } from '../activityTotals'
import { animateLayout } from '../layoutAnim'
import { budgetViewedMonthForKey, neighbourMonthRangeKeys, readMonthEntry } from '../monthPreview'
import { clampedMonthDelta, type MonthShiftResult } from '../monthSwipe'
import { useMonthPrefetch } from '../useMonthPrefetch'
import {
  subscribeNotificationDestination,
  takeNotificationDestination,
} from '../notifications/destination'
import { filtersCoveringWindow } from '../notifications/schedule'
import type { ActivityReturnTrip, ActivityStackParamList, TabParamList } from '../navigation'
import { showActivityHint, showExploreTutorial } from '../onboarding'
import { soleChoice } from '../filter/types'
import {
  formatAccountShort,
  formatBudgetTitle,
} from '../format'
import {
  deleteTransactions,
  setTransactionsIgnored,
  loadAccountRecords,
  loadAllBudgetProgress,
  loadCategoryRecords,
  loadLabelRecords,
  loadSettings,
  loadTransactionById,
  loadTransactions,
  updateSettings,
  type AccountRecord,
  type AppSettings,
  type BudgetProgress,
  type BudgetRecord,
  type CategoryRecord,
  type LabelRecord,
} from '../storage'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import type { ManualTransaction } from '../types'
import { purposeLabel } from '../txnKind'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  /** Bump when a new txn is saved so the list reloads. */
  refreshKey?: number
  /** Bump to leave a past month and show the current month. */
  resetKey?: number
  /** `YYYY-MM` asked for by History. Applied once, then cleared. */
  month?: string
  /** Category, label, or account from month detail. Applied once catalogs load, then cleared. */
  facet?: HistoryFacet
  /** Set by "Open in Activity": how to get back to the drill-down. Taken once. */
  returnTo?: ActivityReturnTrip
}

/** Activity's own view before "Open in Activity" replaced it. */
type ReturnTripState = ActivityReturnTrip & {
  before: { filters: ActivityFilters; query: string; reviewOnly: boolean }
  /** Filters as applied for the trip; any other filters mean the user moved on. */
  appliedKey: string | null
}

function filtersKey(filters: ActivityFilters): string {
  return JSON.stringify([filters.monthCursor, filters.filter, filters.budgetIds])
}

function historyFacetToken(facet: HistoryFacet): string {
  return `${facet.kind}:${facet.id}`
}

export function ActivityScreen({
  refreshKey = 0,
  resetKey = 0,
  month,
  facet,
  returnTo,
}: Props) {
  const navigation =
    useNavigation<NativeStackNavigationProp<ActivityStackParamList>>()
  const { colors, styles } = useThemedStyles(makeStyles)
  // Rows and the range they were loaded for commit together, so a month
  // transition can tell a stale reload from the month it is entering.
  const [loaded, setLoaded] = useState<{
    rows: ManualTransaction[]
    rangeKey: number
    /** Bumped only when a storage reload lands, not when a cache hit commits. */
    generation: number
  } | null>(null)
  const loadedGeneration = useRef(0)
  const rows = loaded?.rows ?? null
  const [budgetActive, setBudgetActive] = useState<BudgetProgress[]>([])
  const [budgetInactive, setBudgetInactive] = useState<BudgetRecord[]>([])
  /** Which budget window `budgetActive` was loaded for. Rows can commit sooner. */
  const [budgetLoadedFor, setBudgetLoadedFor] = useState<number | 'live' | null>(null)
  const [budgetsExpanded, setBudgetsExpanded] = useState(false)
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<ActivityFilters>(() =>
    defaultFilters(),
  )
  const [filterOpen, setFilterOpen] = useState(false)
  const [categories, setCategories] = useState<CategoryRecord[]>([])
  const [labels, setLabels] = useState<LabelRecord[]>([])
  const [accounts, setAccounts] = useState<AccountRecord[]>([])
  const [catalogsReady, setCatalogsReady] = useState(false)
  const appliedFacet = useRef<string | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [hints, setHints] = useState<AppSettings | null>(null)
  const [reviewOnly, setReviewOnly] = useState(false)
  const monthPagerRef = useRef<MonthPagerHandle>(null)
  const listRef = useRef<FlatList<ManualTransaction>>(null)
  const filtersRef = useRef(filters)
  useLayoutEffect(() => {
    filtersRef.current = filters
  }, [filters])

  useEffect(() => {
    if (!month) return
    setFilters((prev) => ({
      ...prev,
      monthCursor: month,
      filter: { ...prev.filter, date: { preset: 'month' } },
    }))
    setReviewOnly(false)
    // Arriving on a month some other way ends any trip. "Open in Activity"
    // sets a fresh one right after, in the facet effect.
    setReturnTrip(null)
    navigation.setParams({ month: undefined })
  }, [month, navigation])

  // Activity's view as of the last render, i.e. before any param effect below
  // changes it in this commit.
  const viewBefore = useRef({ filters, query, reviewOnly })
  viewBefore.current = { filters, query, reviewOnly }
  const pendingTrip = useRef<ReturnTripState | null>(null)
  const [returnTrip, setReturnTrip] = useState<ReturnTripState | null>(null)
  const returnTripRef = useRef(returnTrip)
  returnTripRef.current = returnTrip

  useEffect(() => {
    if (!returnTo) return
    // A trip opened from inside a trip still returns Activity to the view
    // from before the first one.
    const before = returnTripRef.current?.before ?? viewBefore.current
    pendingTrip.current = { ...returnTo, before, appliedKey: null }
    navigation.setParams({ returnTo: undefined })
  }, [navigation, returnTo])

  useEffect(() => {
    // Once per visit. A catalog reload while this param is still set must
    // not put the facet back after the user clears it. Clearing the param
    // ends the visit, so the next Open in Activity can apply the same facet.
    if (!facet) {
      appliedFacet.current = null
      return
    }
    if (!catalogsReady) return
    const token = historyFacetToken(facet)
    if (appliedFacet.current === token) return
    appliedFacet.current = token
    // A clean view: that month and this facet only. The month param effect
    // has already set the cursor in this same batch.
    setFilters((prev) =>
      filtersForOpenInActivity(prev.monthCursor, facet, { categories, labels, accounts }),
    )
    setQuery('')
    setReviewOnly(false)
    setSelecting(false)
    setSelected(new Set())
    setFilterOpen(false)
    // No chip over an unfiltered month when the facet is gone.
    setReturnTrip(
      historyFacetResolves(facet, { categories, labels, accounts }) ? pendingTrip.current : null,
    )
    pendingTrip.current = null
    navigation.setParams({ facet: undefined })
  }, [accounts, catalogsReady, categories, facet, labels, navigation])

  // Pin the trip to the filters it opened with; changing the month or any
  // filter means the user moved on, so the way back goes away.
  useEffect(() => {
    if (!returnTrip) return
    const key = filtersKey(filters)
    if (returnTrip.appliedKey === null) {
      setReturnTrip({ ...returnTrip, appliedKey: key })
    } else if (returnTrip.appliedKey !== key) {
      setReturnTrip(null)
    }
  }, [filters, returnTrip])

  const takeReturnTrip = useCallback(() => {
    if (!returnTrip) return
    const { before, routes } = returnTrip
    setReturnTrip(null)
    setFilters(before.filters)
    setQuery(before.query)
    setReviewOnly(before.reviewOnly)
    setSelecting(false)
    setSelected(new Set())
    setFilterOpen(false)
    // Keep this Activity route (same key, so it stays mounted) and rebuild the
    // screens above it. Keyless routes make the state stale, so the stack
    // rehydrates them as fresh screens.
    const root = navigation.getState().routes[0]!
    navigation.dispatch(
      CommonActions.reset({
        index: routes.length,
        routes: [
          { key: root.key, name: root.name },
          ...routes.map((r) =>
            r.name === 'MonthDetail' ? { ...r, params: { ...r.params, returning: true } } : r,
          ),
        ],
      }),
    )
  }, [navigation, returnTrip])

  useEffect(() => {
    function apply() {
      const destination = takeNotificationDestination()
      if (!destination) return
      if (destination.kind === 'range') {
        const next = filtersCoveringWindow(destination.from, destination.to)
        if (!next) return
        setReviewOnly(false)
        setSelecting(false)
        setSelected(new Set())
        setFilterOpen(false)
        setFilters(next)
        return
      }
      void loadTransactionById(destination.id).then((row) => {
        if (row) navigation.navigate('TransactionEditor', { transaction: row })
      })
    }
    apply()
    return subscribeNotificationDestination(apply)
  }, [navigation])

  const [appliedReset, setAppliedReset] = useState(resetKey)
  if (appliedReset !== resetKey) {
    setAppliedReset(resetKey)
    if (returnTrip) {
      // Leaving a trip this way restores Activity's own view, on this month.
      setReturnTrip(null)
      setQuery(returnTrip.before.query)
      setReviewOnly(false)
      setFilterOpen(false)
      setSelecting(false)
      setSelected(new Set())
      setFilters(withCurrentMonth(returnTrip.before.filters))
    } else if (!isCurrentMonthView(filters)) {
      setFilterOpen(false)
      setReviewOnly(false)
      setSelecting(false)
      setSelected(new Set())
      setFilters(withCurrentMonth(filters))
    }
  }

  const range = useMemo(() => filterRange(filters), [filters])
  const rangeFrom = range.from.getTime()
  const rangeTo = range.to.getTime()
  const datePreset = filters.filter.date?.preset
  const budgetMonthFrom =
    (datePreset === 'month' && !isCurrentMonthView(filters)) || datePreset === 'lastMonth'
      ? rangeFrom
      : null

  const reload = useCallback(async (isActive: () => boolean) => {
    const requestedKey = rangeFrom
    const [txns, budgets, nextCategories, nextLabels, nextAccounts, settings] =
      await Promise.all([
        loadTransactions({
          from: new Date(requestedKey),
          to: new Date(rangeTo),
        }),
        loadAllBudgetProgress(undefined, budgetMonthFrom === null ? undefined : new Date(budgetMonthFrom)),
        loadCategoryRecords(),
        loadLabelRecords(),
        loadAccountRecords(),
        loadSettings(),
      ])
    if (!isActive()) return
    loadedGeneration.current += 1
    setLoaded({ rows: txns, rangeKey: requestedKey, generation: loadedGeneration.current })
    setHints(settings)
    setBudgetActive(budgets.active)
    setBudgetInactive(budgets.inactive)
    setBudgetLoadedFor(budgetMonthFrom === null ? 'live' : budgetMonthFrom)
    setCategories(nextCategories)
    setLabels(nextLabels)
    setFilters((prev) =>
      pruneMissingIds(
        prev,
        new Set(nextCategories.map((item) => item.id)),
        new Set(nextLabels.map((item) => item.id)),
      ),
    )
    setAccounts(nextAccounts)
    setCatalogsReady(true)
  }, [rangeFrom, rangeTo, budgetMonthFrom])

  const refreshBudgets = useCallback(async () => {
    const budgets = await loadAllBudgetProgress(undefined, budgetMonthFrom === null ? undefined : new Date(budgetMonthFrom))
    setBudgetActive(budgets.active)
    setBudgetInactive(budgets.inactive)
  }, [budgetMonthFrom])

  useFocusEffect(
    useCallback(() => {
      let active = true
      void reload(() => active)
      return () => { active = false }
    }, [reload, refreshKey]),
  )

  const budgetRecords = useMemo(
    () => [...budgetActive.map((item) => item.budget), ...budgetInactive],
    [budgetActive, budgetInactive],
  )

  const sorted = useMemo(() => {
    if (!rows) return []
    return [...rows].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
  }, [rows])

  const filtered = useMemo(
    () =>
      sorted.filter((item) =>
        transactionMatchesFilters(item, filters, budgetRecords),
      ),
    [sorted, filters, budgetRecords],
  )

  const reviewRows = useMemo(
    () => filtered.filter((item) => item.confirmed === false && !item.ignored),
    [filtered],
  )

  const searched = useMemo(
    () => filtered.filter((item) => transactionMatchesSearch(item, query)),
    [filtered, query],
  )

  const visible = useMemo(
    () =>
      reviewOnly
        ? searched.filter((item) => item.confirmed === false && !item.ignored)
        : searched,
    [searched, reviewOnly],
  )

  // Totals follow the list: the filter facets, then the search. Review rows are
  // never in the totals, so the reviewOnly toggle stays untouched here.
  const monthTotals = useMemo(() => activityTotals(searched), [searched])

  // Names for the "what narrows the totals" caption; a date preset alone
  // is a period, not a narrowing, so it never joins the list.
  const facetNames = useMemo(() => {
    const categoryById = new Map(categories.map((item) => [item.id, item.name]))
    const labelById = new Map(labels.map((item) => [item.id, item.name]))
    const accountById = new Map(accounts.map((item) => [item.id, formatAccountShort(item)]))
    const budgetById = new Map(budgetRecords.map((item) => [item.id, item]))
    const names: string[] = []
    for (const id of filters.filter.categoryIds ?? []) {
      const name = categoryById.get(id)
      if (name) names.push(name)
    }
    for (const id of filters.filter.labelIds ?? []) {
      const name = labelById.get(id)
      if (name) names.push(name)
    }
    for (const id of filters.filter.accountIds ?? []) {
      const name = accountById.get(id)
      if (name) names.push(name)
    }
    for (const id of filters.budgetIds) {
      const budget = budgetById.get(id)
      if (budget) names.push(formatBudgetTitle(budget))
    }
    for (const kind of filters.filter.kinds ?? []) names.push(purposeLabel(kind))
    if (soleChoice(filters.filter.ignored) === 'ignored') names.push('Ignored')
    return names
  }, [accounts, budgetRecords, categories, filters, labels])
  const totalsNarrow = totalsCaption({
    facetNames,
    query,
    filtered: activeFilterCount(filters) > 0,
  })

  const searching = query.trim().length > 0
  const filterCount = activeFilterCount(filters)
  // A date preset alone counts as a filter, but Clear keeps the period.
  const canClearFilters =
    reviewOnly || filtersKey(clearedFilters(filters)) !== filtersKey(filters)
  const periodLabel = rangeCaption(filters)
  const monthCursor = activeMonthCursor(filters)
  const monthMode = datePreset === 'month'
  const atCurrentMonth = isCurrentMonthCursor(monthCursor)
  // Cap can reveal the new month before its reload lands. Until the committed
  // rows are for this range, keep the month label and don't paint the old rows.
  // Other range changes (filter sheet, presets) keep the old rows until the reload.
  const rowsReady = !monthMode || loaded?.rangeKey === rangeFrom

  const selectedCount = selected.size
  const unignoreSelected = useMemo(() => {
    if (selectedCount === 0 || !rows) return false
    let matched = 0
    for (const row of rows) {
      if (!selected.has(row.id)) continue
      if (!row.ignored) return false
      matched += 1
    }
    return matched === selectedCount
  }, [rows, selected, selectedCount])
  const shownBudgetActive = useMemo(() => {
    if (filters.budgetIds.length === 0) return budgetActive
    const picked = new Set(filters.budgetIds)
    return budgetActive.filter((item) => picked.has(item.budget.id))
  }, [budgetActive, filters.budgetIds])
  const shownBudgetInactive = useMemo(() => {
    if (filters.budgetIds.length === 0) return budgetInactive
    const picked = new Set(filters.budgetIds)
    return budgetInactive.filter((item) => picked.has(item.id))
  }, [budgetInactive, filters.budgetIds])
  // A cached month can paint before this month's budget reload. Keep the
  // previous window's bars off the new header.
  const budgetsReady =
    budgetLoadedFor === (budgetMonthFrom === null ? 'live' : budgetMonthFrom)
  const showBudgetChrome =
    rowsReady &&
    budgetsReady &&
    (shownBudgetActive.length > 0 || shownBudgetInactive.length > 0)

  const prefetchBudgets = useMemo(
    () =>
      monthMode && budgetsReady
        ? { active: budgetActive, inactive: budgetInactive }
        : null,
    [budgetActive, budgetInactive, budgetsReady, monthMode],
  )
  const monthPrefetch = useMonthPrefetch({
    enabled: monthMode,
    cursor: monthCursor,
    currentKey: rangeFrom,
    refreshKey,
    loaded,
    budgets: prefetchBudgets,
  })

  const commitCachedMonth = (rangeKey: number, liveBudget: boolean) => {
    const hit = monthPrefetch.read(rangeKey)
    if (!hit) return false
    setLoaded((curr) => {
      if (curr?.rangeKey === rangeKey) return curr
      return {
        rows: hit.rows as ManualTransaction[],
        rangeKey,
        generation: curr?.generation ?? loadedGeneration.current,
      }
    })
    const budgetKey = liveBudget ? 'live' : rangeKey
    setBudgetLoadedFor((curr) => (curr === budgetKey ? curr : budgetKey))
    setBudgetActive((curr) =>
      curr === hit.budgets.active ? curr : (hit.budgets.active as BudgetProgress[]),
    )
    setBudgetInactive((curr) =>
      curr === hit.budgets.inactive ? curr : (hit.budgets.inactive as BudgetRecord[]),
    )
    return true
  }

  // Only a month change (or a neighbour landing for the month we just moved
  // to) commits from the cache. Once this window's rows and budgets are on
  // screen, cache updates must not commit again: that re-seeds the cache from
  // the same budgets and loops.
  const committedKeys = useRef({ rows: loaded?.rangeKey, budgets: budgetLoadedFor })
  committedKeys.current = { rows: loaded?.rangeKey, budgets: budgetLoadedFor }
  useLayoutEffect(() => {
    if (!monthMode) return
    const liveBudget = budgetMonthFrom === null
    const done = committedKeys.current
    if (done.rows === rangeFrom && done.budgets === (liveBudget ? 'live' : rangeFrom)) return
    commitCachedMonth(rangeFrom, liveBudget)
  }, [budgetMonthFrom, monthMode, monthPrefetch.cache, monthPrefetch.read, rangeFrom])

  function exitSelectMode() {
    animateLayout(200)
    setSelecting(false)
    setSelected(new Set())
  }

  useAndroidBackPress(
    useCallback(() => {
      if (selecting) {
        animateLayout(200)
        setSelecting(false)
        setSelected(new Set())
        return true
      }
      if (filterOpen) {
        setFilterOpen(false)
        return true
      }
      if (returnTrip) {
        takeReturnTrip()
        return true
      }
      // A past month is not its own screen, so back must not leave the app.
      if (!isCurrentMonthView(filters)) {
        setReviewOnly(false)
        setFilters((prev) => withCurrentMonth(prev))
        return true
      }
      return false
    }, [filterOpen, filters, returnTrip, selecting, takeReturnTrip]),
  )

  function enterSelectMode(initial?: string) {
    Keyboard.dismiss()
    animateLayout(200)
    setSelecting(true)
    setSelected(initial ? new Set([initial]) : new Set())
  }

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function shiftMonth(delta: number): MonthShiftResult {
    const prev = filtersRef.current
    const currentKey = filterRange(prev).from.getTime()
    if (delta === 0 || prev.filter.date?.preset !== 'month') {
      return { applied: 0, rangeKey: currentKey }
    }
    const cursor = activeMonthCursor(prev)
    const allowed = clampedMonthDelta(cursor, delta)
    if (allowed === 0) return { applied: 0, rangeKey: currentKey }
    setReviewOnly(false)
    const nextCursor = shiftMonthCursor(cursor, allowed)
    // The ref updates before React paints so another step in this same
    // turn sees the month this step just landed on.
    const next: ActivityFilters = {
      ...prev,
      monthCursor: isCurrentMonthCursor(nextCursor) ? null : nextCursor,
      filter: { ...prev.filter, date: { preset: 'month' } },
    }
    filtersRef.current = next
    const rangeKey = filterRange(next).from.getTime()
    const cached = commitCachedMonth(rangeKey, isCurrentMonthCursor(nextCursor))
    setFilters(next)
    return { applied: allowed, rangeKey, cached }
  }

  function applySelectedIgnore() {
    const ids = [...selected]
    if (ids.length === 0) return
    const ignored = !unignoreSelected
    void (async () => {
      await setTransactionsIgnored(ids, ignored)
      const chosen = new Set(ids)
      setLoaded((curr) =>
        curr
          ? {
              ...curr,
              rows: curr.rows.map((row) =>
                chosen.has(row.id) ? { ...row, ignored } : row,
              ),
            }
          : curr,
      )
      monthPrefetch.patch((existing) => {
        let touched = false
        const next = existing.map((row) => {
          if (!chosen.has(row.id)) return row
          touched = true
          return { ...row, ignored }
        })
        return touched ? next : existing
      })
      await refreshBudgets()
      exitSelectMode()
    })()
  }

  function confirmDeleteSelected() {
    const ids = [...selected]
    if (ids.length === 0) return
    Alert.alert(
      ids.length === 1
        ? 'Delete transaction?'
        : `Delete ${ids.length} transactions?`,
      'They will be permanently deleted. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await deleteTransactions(ids)
              const gone = new Set(ids)
              setLoaded((curr) =>
                curr
                  ? { ...curr, rows: curr.rows.filter((t) => !gone.has(t.id)) }
                  : curr,
              )
              monthPrefetch.patch((existing) => {
                const next = existing.filter((row) => !gone.has(row.id))
                return next.length === existing.length ? existing : next
              })
              await refreshBudgets()
              exitSelectMode()
            })()
          },
        },
      ],
    )
  }

  async function dismissActivityHint() {
    animateLayout(200)
    setHints(await updateSettings({ activityHintPending: false }))
  }

  async function dismissExploreTutorial() {
    animateLayout(200)
    setHints(await updateSettings({ exploreTutorialDismissed: true }))
  }

  async function openTutorial() {
    const next = await updateSettings({ tutorialSeen: true })
    setHints(next)
    navigation
      .getParent<NavigationProp<TabParamList>>()
      ?.navigate('Settings', { screen: 'Tutorial' })
  }

  const showHint = hints != null && showActivityHint(hints) && !selecting
  const showTourLink =
    hints != null && showExploreTutorial(hints) && !selecting

  const neighbourKeys = neighbourMonthRangeKeys(monthCursor)
  const previousKey = neighbourKeys.previous
  const nextKey = neighbourKeys.next
  const monthCache = monthPrefetch.cache
  // Keystrokes stay on the real list. The preview follows a deferred query so a
  // drag does not reshape on every character, and it is not built while idle.
  const deferredQuery = useDeferredValue(query)
  const renderPreview = useCallback(
    (direction: -1 | 1) => {
      if (!monthMode || selecting) return null
      const key = direction < 0 ? previousKey : nextKey
      if (key == null) return null
      const entry = readMonthEntry(monthCache, key)
      const title = monthCursorTitle(shiftMonthCursor(monthCursor, direction))
      const live = budgetViewedMonthForKey(key) == null
      return (
        <MonthPagePreview
          rangeKey={key}
          title={title}
          rows={entry?.rows ?? null}
          filters={filters}
          query={deferredQuery}
          budgetActive={entry?.budgets.active ?? null}
          budgetInactive={entry?.budgets.inactive ?? null}
          budgetsExpanded={budgetsExpanded}
          budgetPeriodLabel={live ? undefined : title}
          caption={totalsNarrow}
          showHint={showHint}
          showTourLink={showTourLink}
          palette={colors}
        />
      )
    },
    [
      budgetsExpanded,
      colors,
      deferredQuery,
      filters,
      monthCache,
      monthCursor,
      monthMode,
      nextKey,
      previousKey,
      selecting,
      showHint,
      showTourLink,
      totalsNarrow,
    ],
  )

  if (loaded === null || rows === null) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {returnTrip ? (
        <Pressable
          onPress={takeReturnTrip}
          style={({ pressed }) => [styles.returnTrip, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`Back to ${returnTrip.label}`}
        >
          <Text style={styles.returnTripText} numberOfLines={1}>‹ {returnTrip.label}</Text>
        </Pressable>
      ) : null}
      <View style={styles.listWrap}>
      <MonthPager
        ref={monthPagerRef}
        enabled={monthMode && !selecting}
        atCurrentMonth={atCurrentMonth}
        rowsKey={loaded.rangeKey}
        onShift={shiftMonth}
        onEntered={() => listRef.current?.scrollToOffset({ offset: 0, animated: false })}
        renderPreview={renderPreview}
      >
      <FlatList
        key={monthMode ? String(rangeFrom) : 'span'}
        ref={listRef}
        data={rowsReady ? visible : []}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[
          styles.list,
          !selecting && styles.listSearchPad,
        ]}
        ListHeaderComponent={
          <View>
            <View style={styles.monthRow}>
              {monthMode ? (
                <TourAnchor id="activity-month" style={styles.monthSwitcher}>
                  <StepChevron
                    direction="back"
                    onPress={() => monthPagerRef.current?.shift(-1)}
                    accessibilityLabel="Previous month"
                  />
                  <Text
                    style={styles.monthName}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {periodLabel}
                  </Text>
                  <StepChevron
                    direction="forward"
                    onPress={() => monthPagerRef.current?.shift(1)}
                    disabled={atCurrentMonth}
                    accessibilityLabel="Next month"
                  />
                </TourAnchor>
              ) : (
                <TourAnchor id="activity-month" style={styles.monthLead}>
                  <Text style={styles.monthNamePlain} numberOfLines={1}>
                    {periodLabel}
                  </Text>
                </TourAnchor>
              )}
              <View style={styles.monthActions}>
                <Pressable
                  onPress={() =>
                    navigation.push('History', {
                      year: range.from.getFullYear(),
                    })
                  }
                  style={styles.monthAction}
                  hitSlop={{ top: 6, bottom: 6, right: space.lg }}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${range.from.getFullYear()} in History`}
                >
                  <Text style={styles.monthActionText}>History</Text>
                </Pressable>
                {selecting ? (
                  <Pressable
                    onPress={exitSelectMode}
                    style={styles.monthAction}
                    hitSlop={{ top: 6, bottom: 6, right: space.lg }}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel selection"
                  >
                    <Text style={styles.monthActionText}>Cancel</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
            {rowsReady ? (
              <TotalsHeader totals={monthTotals} caption={totalsNarrow} />
            ) : null}
            {showHint || showTourLink ? (
              <View style={styles.intro}>
                {showHint ? (
                  <View style={styles.introRow}>
                    <Text style={styles.introText}>
                      Activity is this month. History is the whole year.
                    </Text>
                    <Pressable
                      onPress={() => void dismissActivityHint()}
                      style={styles.introDismiss}
                      accessibilityRole="button"
                      accessibilityLabel="Dismiss"
                    >
                      <Ionicons name="close" size={18} color={colors.textMuted} />
                    </Pressable>
                  </View>
                ) : null}
                {showTourLink ? (
                  <View style={styles.introRow}>
                    <Pressable
                      onPress={() => void openTutorial()}
                      style={styles.introLinkHit}
                      accessibilityRole="button"
                      accessibilityLabel="Explore the tutorial"
                    >
                      <Text style={styles.introLink}>Explore the tutorial</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void dismissExploreTutorial()}
                      style={styles.introDismiss}
                      accessibilityRole="button"
                      accessibilityLabel="Dismiss tutorial link"
                    >
                      <Ionicons name="close" size={18} color={colors.textMuted} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : null}
            {rowsReady && reviewRows.length > 0 ? (
              <Pressable
                onPress={() => setReviewOnly((on) => !on)}
                style={styles.review}
                accessibilityRole="button"
                accessibilityState={{ selected: reviewOnly }}
                accessibilityLabel={
                  reviewOnly
                    ? 'Show every transaction'
                    : `${reviewRows.length} texts to review`
                }
              >
                <View style={styles.reviewCopy}>
                  <Text style={styles.reviewTitle}>
                    {reviewOnly
                      ? 'Showing texts to review'
                      : `${reviewRows.length} text${reviewRows.length === 1 ? '' : 's'} to review`}
                  </Text>
                  <Text style={styles.reviewBody}>
                    Confirm or ignore. They are not in the totals.
                  </Text>
                </View>
                <Text style={styles.reviewMore}>{reviewOnly ? 'All' : '›'}</Text>
              </Pressable>
            ) : null}
            <ActivityBudgets
              active={rowsReady && budgetsReady ? shownBudgetActive : []}
              inactive={rowsReady && budgetsReady ? shownBudgetInactive : []}
              expanded={budgetsExpanded}
              periodLabel={budgetMonthFrom === null ? undefined : periodLabel}
              fillCollapsed={filters.budgetIds.length > 0 || (budgetMonthFrom !== null && shownBudgetActive.length === 0)}
              onToggle={() => {
                animateLayout(200)
                setBudgetsExpanded((open) => !open)
              }}
            />
            {monthMode ? (
              <Pressable
                onPress={() =>
                  navigation.push('HistoryMonth', { month: monthCursor })
                }
                style={[styles.detailLink, showBudgetChrome && styles.detailLinkAfterBudget]}
                accessibilityRole="button"
                accessibilityLabel={`${periodLabel} in detail`}
              >
                <Text style={styles.detailLinkText}>
                  {periodLabel.replace(/ \d{4}$/, '')} in detail ›
                </Text>
              </Pressable>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          !rowsReady ? (
            <View style={[styles.empty, styles.emptyUnderHeader]}>
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : (
            <View
              style={[
                styles.empty,
                showBudgetChrome && styles.emptyUnderHeader,
              ]}
            >
              <Text style={styles.emptyTitle}>
                {sorted.length === 0
                  ? datePreset === 'month'
                    ? 'No transactions this month'
                    : 'No transactions in this period'
                  : 'No matching transactions'}
              </Text>
              <Text style={styles.emptyBody}>
                {sorted.length === 0
                  ? 'Open the Add tab and save a transaction.'
                  : searching
                    ? 'Try a note, category, account, label, or amount.'
                    : 'Try different filters.'}
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <TransactionRow
            item={item}
            selecting={selecting}
            selected={selected.has(item.id)}
            onPress={() => {
              if (selecting) toggleSelected(item.id)
              else navigation.navigate('TransactionEditor', { transaction: item })
            }}
            onLongPress={() => {
              if (!selecting) enterSelectMode(item.id)
              else toggleSelected(item.id)
            }}
          />
        )}
      />
      </MonthPager>
      </View>

      {selecting ? (
        <View style={styles.footer}>
          <View style={styles.footerActions}>
            <Pressable
              onPress={applySelectedIgnore}
              disabled={selectedCount === 0}
              style={({ pressed }) => [
                styles.ignoreBtn,
                selectedCount === 0 && styles.btnDisabled,
                pressed && selectedCount > 0 && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ disabled: selectedCount === 0 }}
              accessibilityLabel={unignoreSelected ? 'Unignore selected' : 'Ignore selected'}
            >
              <Ionicons
                name={unignoreSelected ? 'eye-outline' : 'eye-off-outline'}
                size={18}
                color={colors.primary}
              />
              <Text style={styles.ignoreBtnText}>
                {unignoreSelected ? 'Unignore selected' : 'Ignore selected'}
              </Text>
            </Pressable>
            <Pressable
              onPress={confirmDeleteSelected}
              disabled={selectedCount === 0}
              style={({ pressed }) => [
                styles.deleteBtn,
                selectedCount === 0 && styles.btnDisabled,
                pressed && selectedCount > 0 && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ disabled: selectedCount === 0 }}
              accessibilityLabel="Delete selected"
            >
              <Ionicons name="trash-outline" size={18} color={colors.onDanger} />
              <Text style={styles.deleteBtnText}>Delete selected</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <ActivitySearchBar
          value={query}
          onChangeText={setQuery}
          filterCount={filterCount}
          onClearFilters={
            canClearFilters
              ? () => {
                  setFilters((prev) => clearedFilters(prev))
                  setReviewOnly(false)
                }
              : undefined
          }
          onFilterPress={() => {
            Keyboard.dismiss()
            setFilterOpen(true)
          }}
        />
      )}
      <ActivityFilterSheet
        visible={filterOpen}
        value={filters}
        categories={categories}
        labels={labels}
        budgets={budgetRecords}
        accounts={accounts}
        onApply={setFilters}
        onClose={() => setFilterOpen(false)}
      />
    </SafeAreaView>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
  returnTrip: {
    minHeight: touchMin,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: space.lg,
    maxWidth: '100%',
  },
  returnTripText: { color: colors.primary, fontSize: font.body, fontWeight: '600' },
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.lg,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heading: {
    fontSize: font.title,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.3,
  },
  monthAction: {
    flexShrink: 0,
    minHeight: touchMin - 8,
    justifyContent: 'center',
    paddingLeft: space.sm,
  },
  monthActionText: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.primary,
  },
  monthRow: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    // Arrows start at the amount's inset. History stays on the trailing edge.
    justifyContent: 'flex-start',
  },
  monthLead: { flex: 1, minWidth: 0 },
  monthSwitcher: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    minWidth: 0,
    gap: space.xs,
  },
  monthName: {
    // Fits “September 2026”, the longest label, so shorter months
    // stay centered and the arrows do not move.
    width: 148,
    flexShrink: 1,
    textAlign: 'center',
    fontSize: font.body,
    fontWeight: '700',
    color: colors.text,
  },
  monthNamePlain: {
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
  reviewBody: { marginTop: 2, fontSize: font.caption, color: colors.textMuted },
  reviewMore: { color: colors.textMuted, fontSize: 18, fontWeight: '600' },
  detailLink: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.sm,
    alignSelf: 'flex-start',
  },
  detailLinkAfterBudget: {
    paddingTop: 0,
  },
  detailLinkText: { color: colors.primary, fontSize: font.small, fontWeight: '700' },
  subheadingRow: {
    marginTop: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  subheading: {
    fontSize: font.caption,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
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
    minHeight: touchMin - 8,
    justifyContent: 'center',
  },
  introLink: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.primary,
  },
  introDismiss: {
    minWidth: touchMin,
    minHeight: touchMin - 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listWrap: {
    flex: 1,
  },
  list: {
    paddingBottom: space.xl,
  },
  listSearchPad: {
    paddingBottom: ACTIVITY_SEARCH_INSET,
  },
  listSpaced: {
    paddingTop: space.sm,
  },
  listEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: space.xl,
  },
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
  footer: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  footerActions: {
    flexDirection: 'row',
    gap: space.sm,
  },
  ignoreBtn: {
    flex: 1,
    minHeight: touchMin + 4,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
  },
  ignoreBtnText: {
    color: colors.primary,
    fontSize: font.small,
    fontWeight: '700',
    textAlign: 'center',
    flexShrink: 1,
  },
  deleteBtn: {
    flex: 1,
    minHeight: touchMin + 4,
    borderRadius: radius.lg,
    backgroundColor: colors.danger,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
  },
  deleteBtnText: {
    color: colors.onDanger,
    fontSize: font.small,
    fontWeight: '700',
    textAlign: 'center',
    flexShrink: 1,
  },
  btnDisabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.88,
  },
})
}
