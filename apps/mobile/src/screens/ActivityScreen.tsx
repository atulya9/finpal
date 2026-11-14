import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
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
  type FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { MonthPagePreview } from '../components/MonthPagePreview'
import { MonthPager, type MonthPagerHandle } from '../components/MonthPager'
import { ActivityListPage } from '../components/ActivityListPage'
import { StepChevron } from '../components/StepChevron'
import { TourAnchor } from '../components/TourAnchor'
import { useTour } from '../TourContext'
import { useToast } from '../ToastContext'
import { ActivityBudgets } from '../components/ActivityBudgets'
import { RecurringBillsLine } from '../components/RecurringBillsLine'
import { loadSeriesById } from '../db/recurring'
import { refreshRecurringRows, seriesPayments } from '../recurringRows'
import { ActivityFilterSheet } from '../components/ActivityFilterSheet'
import { ACTIVITY_SEARCH_INSET, ActivitySearchBar } from '../components/ActivitySearchBar'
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
  monthRangeFromCursor,
  rangeCaption,
  shiftMonthCursor,
  transactionMatchesFilters,
  pruneMissingIds,
  withCurrentMonth,
  withinForwardLimit,
  type ActivityFilters,
  type HistoryFacet,
} from '../activityFilters'
import { transactionMatchesSearch } from '../activitySearch'
import { activityTotals, totalsCaption } from '../activityTotals'
import {
  budgetsPinned,
  cardDirectlyBefore,
  cardPrecedes,
  headerCards,
  totalsPinned,
  type ActivityCardPeriod,
} from '../activityCards'
import { useActivityLayout } from '../useActivityLayout'
import { animateLayout } from '../layoutAnim'
import {
  budgetViewedMonthForKey,
  neighbourMonthRangeKeys,
  rangeForMonthKey,
  readMonthEntry,
} from '../monthPreview'
import { clampedMonthDelta, type MonthShiftResult } from '../monthSwipe'
import { activityListKey, barBudget, pinnedBudgetFitsPeriod } from '../pinnedTotals'
import { createSavedFilter, loadSavedFilters, type SavedFilterRecord } from '../db/savedFilters'
import {
  LIST_MATCHES_NOTHING,
  UNCATEGORIZED_LABEL,
  filtersForList,
  listMatchesNothing,
} from '../savedLists'
import { ActivityDataCard, isDataCard } from '../components/ActivityDataCard'
import {
  createScrollMemory,
  forgetMonthOffsets,
  monthStartMs,
  scrollContextKey,
  takeActivityScrollTopRequests,
  tourAnchorInList,
  type ScrollSnapshot,
} from '../scrollMemory'
import { useMonthPrefetch } from '../useMonthPrefetch'
import {
  subscribeNotificationDestination,
  takeNotificationDestination,
} from '../notifications/destination'
import { filtersCoveringWindow } from '../notifications/schedule'
import type { ActivityReturnTrip, ActivityStackParamList, TabParamList } from '../navigation'
import { showActivityHint, showExploreTours } from '../onboarding'
import { UNCATEGORIZED_ID, soleChoice } from '../filter/types'
import {
  decideReviewEffect,
  isPendingOnlyReviewFacet,
  withoutPendingReviewFacet,
} from '../reviewFilter'
import { formatAccountShort, formatBudgetTitle } from '../format'
import {
  deleteTransactions,
  setTransactionsConfirmed,
  setTransactionsIgnored,
  loadAccountRecords,
  loadAllBudgetProgress,
  loadCategoryRecords,
  loadLabelRecords,
  latestTransactionMonth,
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
import { font, opacity, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { Button, IconButton } from '../ui'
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
  /** Show only texts to review, after `month` lands. Taken once. */
  review?: boolean
  /** A recurring bill from its "Open in Activity": show its payments. Taken once. */
  series?: { id: string; name: string }
  /** A saved list from Customize → Lists: show its filter. Taken once. */
  list?: { id: string }
}

/** Activity's own view before "Open in Activity" replaced it. */
type ReturnTripState = ActivityReturnTrip & {
  before: {
    filters: ActivityFilters
    query: string
    reviewOnly: boolean
    /** Where each month's list was left, put back on the way home. */
    scroll: ScrollSnapshot
  }
  /** Filters as applied for the trip; any other filters mean the user moved on. */
  appliedKey: string | null
}

/** Past the push animation, so Activity changes while hidden. */
const RESTORE_AFTER_MS = 400

function filtersKey(filters: ActivityFilters): string {
  return JSON.stringify([
    filters.monthCursor,
    filters.filter,
    filters.budgetIds,
    filters.series?.id ?? null,
  ])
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
  review,
  series,
  list,
}: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<ActivityStackParamList>>()
  const { colors, styles } = useThemedStyles(makeStyles)
  const toast = useToast()
  // Rows and the range they were loaded for commit together, so a month
  // transition can tell a stale reload from the month it is entering.
  const [loaded, setLoaded] = useState<{
    rows: ManualTransaction[]
    rangeKey: number
    /** End of the range the rows were loaded for. */
    rangeTo: number
    /** Bumped only when a storage reload lands, not when a cache hit commits. */
    generation: number
  } | null>(null)
  const loadedGeneration = useRef(0)
  /** Latest month with a transaction. Navigation may go that far past this month. */
  const [latestTxnMonth, setLatestTxnMonth] = useState<string | null>(null)
  const latestTxnMonthRef = useRef(latestTxnMonth)
  latestTxnMonthRef.current = latestTxnMonth
  const rows = loaded?.rows ?? null
  const [budgetActive, setBudgetActive] = useState<BudgetProgress[]>([])
  const [budgetInactive, setBudgetInactive] = useState<BudgetRecord[]>([])
  /** Which budget window `budgetActive` was loaded for. Rows can commit sooner. */
  const [budgetLoadedFor, setBudgetLoadedFor] = useState<number | 'live' | null>(null)
  const [budgetsExpanded, setBudgetsExpanded] = useState(false)
  const layout = useActivityLayout(refreshKey)
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<ActivityFilters>(() => defaultFilters())
  const [filterOpen, setFilterOpen] = useState(false)
  const [categories, setCategories] = useState<CategoryRecord[]>([])
  const [labels, setLabels] = useState<LabelRecord[]>([])
  const [accounts, setAccounts] = useState<AccountRecord[]>([])
  const [catalogsReady, setCatalogsReady] = useState(false)
  const [lists, setLists] = useState<SavedFilterRecord[]>([])
  /** Bumped on every reload and bulk edit, so data cards read the ledger again. */
  const [cardDataKey, setCardDataKey] = useState(0)
  const appliedFacet = useRef<string | null>(null)
  const [selecting, setSelecting] = useState(false)
  const confirming = useRef(false)
  const [confirmingBusy, setConfirmingBusy] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [hints, setHints] = useState<AppSettings | null>(null)
  const [reviewOnly, setReviewOnly] = useState(false)
  const monthPagerRef = useRef<MonthPagerHandle>(null)
  const listRef = useRef<FlatList<ManualTransaction>>(null)
  // Where each month's list was left, for as long as this screen lives. A
  // different filter set, search or date preset drops them all; changing month
  // does not.
  const [scrollMemory] = useState(() => createScrollMemory())
  /** Bumped to open the mounted page at the top, even if it already is there. */
  const [topSignal, setTopSignal] = useState(0)
  const rangeRef = useRef({ from: 0, to: 0, listKey: '' })
  const filtersRef = useRef(filters)
  useLayoutEffect(() => {
    filtersRef.current = filters
  }, [filters])

  useEffect(() => {
    if (!month) return
    // A jump by route opens the month at its top, not where it was left.
    forgetMonthOffsets(scrollMemory, monthRangeFromCursor(month).from.getTime())
    setTopSignal((n) => n + 1)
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
  }, [month, navigation, scrollMemory])

  // After the month effect above, which clears the review toggle.
  useEffect(() => {
    if (!review) return
    // With a month param the month effect has already seen to its offset.
    if (!month) {
      scrollMemory.forget(rangeRef.current.listKey)
      setTopSignal((n) => n + 1)
    }
    setReviewOnly(true)
    navigation.setParams({ review: undefined })
  }, [review, month, navigation, scrollMemory])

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
    // The offsets are copied before the trip's filters clear them.
    const before = returnTripRef.current?.before ?? {
      ...viewBefore.current,
      scroll: scrollMemory.snapshot(),
    }
    pendingTrip.current = { ...returnTo, before, appliedKey: null }
    navigation.setParams({ returnTo: undefined })
  }, [navigation, returnTo, scrollMemory])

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

  useEffect(() => {
    if (!series) return
    // Cleared at once; the load below still lands, so a second tap reopens it.
    navigation.setParams({ series: undefined })
    void seriesPayments(series.id).then((payments) => {
      const now = new Date()
      const from = payments.first ? `${payments.first}T00:00:00` : now.toISOString()
      const next = filtersCoveringWindow(new Date(from).toISOString(), now.toISOString(), now)
      if (!next) return
      setFilters({ ...next, series: { id: series.id, name: series.name, txnIds: payments.ids } })
      setQuery('')
      setReviewOnly(false)
      setSelecting(false)
      setSelected(new Set())
      setFilterOpen(false)
      setTopSignal((n) => n + 1)
      setReturnTrip(pendingTrip.current)
      pendingTrip.current = null
    })
  }, [navigation, series])

  useEffect(() => {
    if (!list) return
    navigation.setParams({ list: undefined })
    void loadSavedFilters().then((all) => {
      const hit = all.find((item) => item.id === list.id)
      if (!hit) return
      if (listMatchesNothing(hit.filter, { categories, labels, accounts })) {
        Alert.alert(hit.name, LIST_MATCHES_NOTHING)
        return
      }
      // A clean view of the list, opened at the top, with no way back to rebuild.
      scrollMemory.clear()
      setFilters(filtersForList(hit.filter))
      setQuery('')
      setReviewOnly(false)
      setSelecting(false)
      setSelected(new Set())
      setFilterOpen(false)
      setTopSignal((n) => n + 1)
      setReturnTrip(null)
      pendingTrip.current = null
    })
  }, [accounts, categories, labels, list, navigation, scrollMemory])

  // Ledger reloads can add payments: keep the repeat icons current.
  useEffect(() => {
    void refreshRecurringRows()
  }, [refreshKey])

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
    const restore = () => {
      setReturnTrip(null)
      scrollMemory.restore(before.scroll)
      setFilters(before.filters)
      setQuery(before.query)
      setReviewOnly(before.reviewOnly)
      setSelecting(false)
      setSelected(new Set())
      setFilterOpen(false)
    }
    if (routes.length === 0) {
      restore()
      return
    }
    // Restore Activity's own view only once the drill-down covers it, so the
    // unfiltered list never flashes before the screens come back.
    const unsubscribe = navigation.addListener('blur', () => {
      unsubscribe()
      setTimeout(restore, RESTORE_AFTER_MS)
    })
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
  }, [navigation, returnTrip, scrollMemory])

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
      if (destination.kind === 'series') {
        // Loaded first, like a transaction: opening it after Activity settles keeps it on
        // top, and a bill deleted since the alert opens nothing.
        void loadSeriesById(destination.id).then((series) => {
          if (series) navigation.navigate('RecurringSeries', { seriesId: series.id })
        })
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
      scrollMemory.restore(returnTrip.before.scroll)
    } else if (!isCurrentMonthView(filters)) {
      setFilterOpen(false)
      setReviewOnly(false)
      setSelecting(false)
      setSelected(new Set())
      setFilters(withCurrentMonth(filters))
    }
    // A second tap opens this month at its top. Forgetting is idempotent, so a
    // render that React throws away and repeats does no harm.
    forgetMonthOffsets(scrollMemory, monthStartMs(Date.now()))
    setTopSignal((n) => n + 1)
  }

  const range = useMemo(() => filterRange(filters), [filters])
  const rangeFrom = range.from.getTime()
  const rangeTo = range.to.getTime()
  const datePreset = filters.filter.date?.preset
  const listKey = activityListKey(datePreset, rangeFrom, rangeTo)

  rangeRef.current = { from: rangeFrom, to: rangeTo, listKey }
  // What the saved offsets belong to. Pages read and write through a view of
  // this context, so a page rendered for new filters never sees the old ones'
  // offsets; the memory itself is only cleared once that render commits.
  const memoryContext = scrollContextKey(filters, query)
  const memoryView = useMemo(() => scrollMemory.view(memoryContext), [scrollMemory, memoryContext])
  useLayoutEffect(() => {
    scrollMemory.sync(memoryContext)
  }, [scrollMemory, memoryContext])

  // Toggling the review list rewrites the rows under the same key, so the
  // offset left in it means nothing. A swipe clears it too, but that is a new key.
  const reviewScroll = useRef({ reviewOnly, listKey })
  useEffect(() => {
    const before = reviewScroll.current
    reviewScroll.current = { reviewOnly, listKey }
    if (before.reviewOnly !== reviewOnly && before.listKey === listKey) scrollMemory.forget(listKey)
  }, [listKey, reviewOnly, scrollMemory])

  // A manual add asked for the month it landed in to open at the top. The Add
  // tab queues the request; the first focus after it takes it.
  useFocusEffect(
    useCallback(() => {
      for (const at of takeActivityScrollTopRequests()) {
        forgetMonthOffsets(scrollMemory, monthStartMs(at))
        const shown = rangeRef.current
        if (at >= shown.from && at < shown.to) {
          scrollMemory.forget(shown.listKey)
          setTopSignal((n) => n + 1)
        }
      }
    }, [scrollMemory]),
  )
  const budgetMonthFrom =
    (datePreset === 'month' && !isCurrentMonthView(filters)) || datePreset === 'lastMonth'
      ? rangeFrom
      : null

  // The limit can shrink under the open month (its only later row was deleted or
  // re-dated), so a month past the new limit steps back to it.
  const applyLatestMonth = useCallback((latest: string | null) => {
    setLatestTxnMonth(latest)
    setFilters((prev) => withinForwardLimit(prev, latest))
  }, [])

  const reload = useCallback(
    async (isActive: () => boolean) => {
      const requestedKey = rangeFrom
      const [
        txns,
        budgets,
        nextCategories,
        nextLabels,
        nextAccounts,
        settings,
        latestMonth,
        nextLists,
      ] = await Promise.all([
        loadTransactions({
          from: new Date(requestedKey),
          to: new Date(rangeTo),
        }),
        loadAllBudgetProgress(
          undefined,
          budgetMonthFrom === null ? undefined : new Date(budgetMonthFrom),
        ),
        loadCategoryRecords(),
        loadLabelRecords(),
        loadAccountRecords(),
        loadSettings(),
        latestTransactionMonth(),
        loadSavedFilters(),
      ])
      if (!isActive()) return
      setLists(nextLists)
      setCardDataKey((n) => n + 1)
      loadedGeneration.current += 1
      setLoaded({
        rows: txns,
        rangeKey: requestedKey,
        rangeTo,
        generation: loadedGeneration.current,
      })
      setHints(settings)
      applyLatestMonth(latestMonth)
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
    },
    [applyLatestMonth, rangeFrom, rangeTo, budgetMonthFrom],
  )

  const refreshBudgets = useCallback(async () => {
    const budgets = await loadAllBudgetProgress(
      undefined,
      budgetMonthFrom === null ? undefined : new Date(budgetMonthFrom),
    )
    setBudgetActive(budgets.active)
    setBudgetInactive(budgets.inactive)
  }, [budgetMonthFrom])

  useFocusEffect(
    useCallback(() => {
      let active = true
      void reload(() => active)
      return () => {
        active = false
      }
    }, [reload, refreshKey]),
  )

  const budgetRecords = useMemo(
    () => [...budgetActive.map((item) => item.budget), ...budgetInactive],
    [budgetActive, budgetInactive],
  )

  const sorted = useMemo(() => {
    if (!rows) return []
    return [...rows].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
  }, [rows])

  const filtered = useMemo(
    () => sorted.filter((item) => transactionMatchesFilters(item, filters, budgetRecords)),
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
      reviewOnly ? searched.filter((item) => item.confirmed === false && !item.ignored) : searched,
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
      const name = id === UNCATEGORIZED_ID ? UNCATEGORIZED_LABEL : categoryById.get(id)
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
    if (filters.series) names.push(filters.series.name)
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
  const canClearFilters = reviewOnly || filtersKey(clearedFilters(filters)) !== filtersKey(filters)
  const periodLabel = rangeCaption(filters)
  const monthCursor = activeMonthCursor(filters)
  const monthMode = datePreset === 'month'
  // The forward limit: this month, or a later month that holds a transaction.
  const atForwardLimit = clampedMonthDelta(monthCursor, 1, new Date(), latestTxnMonth) <= 0
  // Cap can reveal the new month before its reload lands. Until the committed
  // rows are for this range, keep the month label and don't paint the old rows.
  // Other range changes (filter sheet, presets) keep the old rows until the reload.
  const rowsReady = !monthMode || (loaded?.rangeKey === rangeFrom && loaded.rangeTo === rangeTo)

  // A Getting started step waits for one review to leave the queue. Counts
  // from another month or filter are not a confirm.
  const { notify: notifyTour, step: tourStep } = useTour()
  // A tour step on something in the list header needs the header in view, so
  // no restored offset may hide it, and one already in place scrolls back up.
  const tourListAnchor = tourAnchorInList(tourStep?.anchor)
  useEffect(() => {
    if (tourListAnchor) setTopSignal((n) => n + 1)
  }, [tourListAnchor])
  const reviewCount = useRef<{ key: string; n: number } | null>(null)
  const shownCount = filtered.length
  const pendingFacet = isPendingOnlyReviewFacet(filters.filter)
  const reviewKey = `${loaded?.rangeKey ?? ''}-${loaded?.rangeTo ?? ''}|${rangeFrom}-${rangeTo}|${filtersKey(filters)}`
  useEffect(() => {
    if (!rowsReady) return
    const before = reviewCount.current
    reviewCount.current = { key: reviewKey, n: reviewRows.length }
    const effect = decideReviewEffect({
      before,
      key: reviewKey,
      reviewCount: reviewRows.length,
      shownCount,
      reviewOnly,
      pendingFacet,
    })
    if (effect.notify) notifyTour('review-confirmed')
    // The toggle banner goes with the last review, and it never stays on over
    // none (the review param can switch it on for a month without any).
    if (effect.clearReviewOnly) setReviewOnly(false)
    // Same for a lone "pending" facet once nothing it matches is left in view.
    // Picking pending over a range that has none is left as chosen.
    if (effect.stripPending) {
      setFilters((prev) => {
        const filter = withoutPendingReviewFacet(prev.filter)
        return filter === prev.filter ? prev : { ...prev, filter }
      })
    }
  }, [notifyTour, pendingFacet, reviewKey, reviewOnly, reviewRows.length, rowsReady, shownCount])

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
  const confirmableSelected = useMemo(() => {
    if (selectedCount === 0 || !rows) return []
    return rows
      .filter((row) => selected.has(row.id) && row.confirmed === false && !row.ignored)
      .map((row) => row.id)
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
  const budgetsReady = budgetLoadedFor === (budgetMonthFrom === null ? 'live' : budgetMonthFrom)
  const cards = useMemo(() => headerCards(layout, monthMode), [layout, monthMode])
  const listCatalogs = useMemo(
    () => (catalogsReady ? { categories, labels, accounts } : null),
    [accounts, catalogsReady, categories, labels],
  )
  const screenWindow = useMemo(() => ({ from: rangeFrom, to: rangeTo }), [rangeFrom, rangeTo])
  const openListCard = useCallback(
    (item: SavedFilterRecord, period: ActivityCardPeriod) => {
      if (listMatchesNothing(item.filter, { categories, labels, accounts })) {
        Alert.alert(item.name, LIST_MATCHES_NOTHING)
        return
      }
      // Open the window the card totals, not the list's own period.
      const base = filtersForList(item.filter)
      const next: ActivityFilters =
        period === 'screen'
          ? {
              ...base,
              filter: { ...base.filter, date: filters.filter.date },
              monthCursor: filters.monthCursor,
            }
          : { ...base, filter: { ...base.filter, date: { preset: period } }, monthCursor: null }
      scrollMemory.clear()
      setFilters(next)
      setQuery('')
      setReviewOnly(false)
      setSelecting(false)
      setSelected(new Set())
      setReturnTrip(null)
      pendingTrip.current = null
      setTopSignal((n) => n + 1)
    },
    [accounts, categories, filters.filter.date, filters.monthCursor, labels, scrollMemory],
  )
  const showBudgetChrome =
    cards.some((card) => card.type === 'budgets') &&
    rowsReady &&
    budgetsReady &&
    (shownBudgetActive.length > 0 || shownBudgetInactive.length > 0)
  const detailAfterBudget = showBudgetChrome && cardPrecedes(cards, 'budgets', 'monthDetail')
  // The budget card already leaves room below it.
  const billsAfterBudget = showBudgetChrome && cardDirectlyBefore(cards, 'budgets', 'bills')

  const prefetchBudgets = useMemo(
    () => (monthMode && budgetsReady ? { active: budgetActive, inactive: budgetInactive } : null),
    [budgetActive, budgetInactive, budgetsReady, monthMode],
  )
  const monthPrefetch = useMonthPrefetch({
    enabled: monthMode,
    cursor: monthCursor,
    currentKey: rangeFrom,
    maxCursor: latestTxnMonth,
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
        rangeTo: rangeForMonthKey(rangeKey).to.getTime(),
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
    const allowed = clampedMonthDelta(cursor, delta, new Date(), latestTxnMonthRef.current)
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
              rows: curr.rows.map((row) => (chosen.has(row.id) ? { ...row, ignored } : row)),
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
      setCardDataKey((k) => k + 1)
      await refreshBudgets()
      exitSelectMode()
    })()
  }

  function applySelectedConfirm() {
    const ids = confirmableSelected
    if (ids.length === 0 || confirming.current) return
    confirming.current = true
    setConfirmingBusy(true)
    void (async () => {
      try {
        const done = await setTransactionsConfirmed(ids)
        const chosen = new Set(done)
        setLoaded((curr) =>
          curr
            ? {
                ...curr,
                rows: curr.rows.map((row) =>
                  chosen.has(row.id) ? { ...row, confirmed: true } : row,
                ),
              }
            : curr,
        )
        monthPrefetch.patch((existing) => {
          let touched = false
          const next = existing.map((row) => {
            if (!chosen.has(row.id)) return row
            touched = true
            return { ...row, confirmed: true }
          })
          return touched ? next : existing
        })
        setCardDataKey((k) => k + 1)
        await refreshBudgets()
        exitSelectMode()
        toast.show({
          message: `Confirmed ${done.length} text${done.length === 1 ? '' : 's'}`,
          durationMs: 2000,
        })
      } catch {
        toast.show({ message: "Couldn't confirm those transactions." })
      } finally {
        confirming.current = false
        setConfirmingBusy(false)
      }
    })()
  }

  function confirmDeleteSelected() {
    const ids = [...selected]
    if (ids.length === 0) return
    Alert.alert(
      ids.length === 1 ? 'Delete transaction?' : `Delete ${ids.length} transactions?`,
      'They will be permanently deleted. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await deleteTransactions(ids)
              applyLatestMonth(await latestTransactionMonth())
              const gone = new Set(ids)
              setLoaded((curr) =>
                curr ? { ...curr, rows: curr.rows.filter((t) => !gone.has(t.id)) } : curr,
              )
              monthPrefetch.patch((existing) => {
                const next = existing.filter((row) => !gone.has(row.id))
                return next.length === existing.length ? existing : next
              })
              setCardDataKey((k) => k + 1)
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

  async function dismissExploreTours() {
    animateLayout(200)
    setHints(await updateSettings({ exploreToursDismissed: true }))
  }

  async function openTours() {
    const next = await updateSettings({ tourSeen: true })
    setHints(next)
    navigation.getParent<NavigationProp<TabParamList>>()?.navigate('Settings', { screen: 'Tours' })
  }

  const showHint = hints != null && showActivityHint(hints) && !selecting
  const showTourLink = hints != null && showExploreTours(hints) && !selecting

  const neighbourKeys = neighbourMonthRangeKeys(monthCursor, undefined, latestTxnMonth)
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
      const month = shiftMonthCursor(monthCursor, direction)
      const title = monthCursorTitle(month)
      const live = budgetViewedMonthForKey(key) == null
      return (
        <MonthPagePreview
          rangeKey={key}
          title={title}
          month={month}
          refreshKey={refreshKey}
          rows={entry?.rows ?? null}
          filters={filters}
          query={deferredQuery}
          budgetActive={entry?.budgets.active ?? null}
          budgetInactive={entry?.budgets.inactive ?? null}
          budgetsExpanded={budgetsExpanded}
          cards={layout}
          lists={lists}
          listCatalogs={listCatalogs}
          cardDataKey={cardDataKey}
          budgetPeriodLabel={live ? undefined : title}
          caption={totalsNarrow}
          showHint={showHint}
          showTourLink={showTourLink}
          scrollOffset={memoryView.read(
            activityListKey('month', key, rangeForMonthKey(key).to.getTime()),
          )}
          palette={colors}
        />
      )
    },
    [
      budgetsExpanded,
      colors,
      layout,
      lists,
      listCatalogs,
      cardDataKey,
      deferredQuery,
      filters,
      monthCache,
      monthCursor,
      monthMode,
      nextKey,
      previousKey,
      memoryView,
      refreshKey,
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

  const monthLead = monthMode ? (
    <TourAnchor id="activity-month" style={styles.monthSwitcher} pointerEvents="box-none">
      <StepChevron
        direction="back"
        onPress={() => monthPagerRef.current?.shift(-1)}
        accessibilityLabel="Previous month"
      />
      <Text style={styles.monthName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
        {periodLabel}
      </Text>
      <StepChevron
        direction="forward"
        onPress={() => monthPagerRef.current?.shift(1)}
        disabled={atForwardLimit}
        accessibilityLabel="Next month"
      />
    </TourAnchor>
  ) : (
    <TourAnchor id="activity-month" style={styles.monthLead} pointerEvents="box-none">
      <Text style={styles.monthNamePlain} numberOfLines={1}>
        {periodLabel}
      </Text>
    </TourAnchor>
  )
  const historyAction = (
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
  )
  const cancelAction = selecting ? (
    <Pressable
      onPress={exitSelectMode}
      style={styles.monthAction}
      hitSlop={{ top: 6, bottom: 6, right: space.lg }}
      accessibilityRole="button"
      accessibilityLabel="Cancel selection"
    >
      <Text style={styles.monthActionText}>Cancel</Text>
    </Pressable>
  ) : null

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {returnTrip ? (
        <Pressable
          onPress={takeReturnTrip}
          style={({ pressed }) => [styles.returnTrip, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`Back to ${returnTrip.label}`}
        >
          <Text style={styles.returnTripText} numberOfLines={1}>
            ‹ {returnTrip.label}
          </Text>
        </Pressable>
      ) : null}
      <View style={styles.listWrap}>
        <MonthPager
          ref={monthPagerRef}
          enabled={monthMode && !selecting}
          atForwardLimit={atForwardLimit}
          rowsKey={loaded.rangeKey}
          onShift={shiftMonth}
          renderPreview={renderPreview}
        >
          <ActivityListPage
            key={listKey}
            listKey={listKey}
            memory={memoryView}
            topSignal={topSignal}
            skipRestore={tourListAnchor}
            listRef={listRef}
            rowsReady={rowsReady}
            hero={{
              lead: monthLead,
              historyAction,
              cancelAction,
              totals: rowsReady ? monthTotals : null,
              caption: totalsNarrow,
              budget:
                rowsReady && budgetsReady && pinnedBudgetFitsPeriod(datePreset)
                  ? barBudget(filters.budgetIds, shownBudgetActive, budgetsPinned(cards))
                  : null,
              // Selecting keeps the hero, and its cancel button, in view.
              pinned: selecting || totalsPinned(layout),
            }}
            data={rowsReady ? visible : []}
            contentContainerStyle={[
              styles.list,
              !selecting && styles.listSearchPad,
              rowsReady && visible.length === 0 && styles.listGrow,
            ]}
            header={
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
                          onPress={() => void dismissActivityHint()}
                        />
                      </View>
                    ) : null}
                    {showTourLink ? (
                      <View style={styles.introRow}>
                        <Pressable
                          onPress={() => void openTours()}
                          style={styles.introLinkHit}
                          accessibilityRole="button"
                          accessibilityLabel="Take a short tour"
                        >
                          <Text style={styles.introLink}>Take a short tour</Text>
                        </Pressable>
                        <IconButton
                          icon="close"
                          tone="muted"
                          size={18}
                          accessibilityLabel="Dismiss tour link"
                          onPress={() => void dismissExploreTours()}
                        />
                      </View>
                    ) : null}
                  </View>
                ) : null}
                {rowsReady && reviewRows.length > 0 ? (
                  <TourAnchor id="activity-review">
                    <Pressable
                      onPress={() => {
                        // The tour asked to show them: never toggle them away.
                        if (tourStep?.advanceOn === 'review-opened') {
                          setReviewOnly(true)
                          notifyTour('review-opened')
                          return
                        }
                        setReviewOnly(!reviewOnly)
                      }}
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
                  </TourAnchor>
                ) : null}
                {cards.map((card) => {
                  if (card.type === 'budgets') {
                    return (
                      <ActivityBudgets
                        key={card.id}
                        active={rowsReady && budgetsReady ? shownBudgetActive : []}
                        inactive={rowsReady && budgetsReady ? shownBudgetInactive : []}
                        expanded={budgetsExpanded}
                        periodLabel={budgetMonthFrom === null ? undefined : periodLabel}
                        fillCollapsed={
                          filters.budgetIds.length > 0 ||
                          (budgetMonthFrom !== null && shownBudgetActive.length === 0)
                        }
                        onToggle={() => {
                          animateLayout(200)
                          setBudgetsExpanded((open) => !open)
                        }}
                      />
                    )
                  }
                  if (isDataCard(card)) {
                    return (
                      <ActivityDataCard
                        key={card.id}
                        card={card}
                        screen={screenWindow}
                        shown={rowsReady ? searched : null}
                        lists={lists}
                        listCatalogs={listCatalogs}
                        screenFilter={filters.filter}
                        refreshKey={cardDataKey}
                        onOpenList={openListCard}
                      />
                    )
                  }
                  if (card.type === 'bills') {
                    return (
                      <View key={card.id} style={styles.billsLine}>
                        <RecurringBillsLine
                          month={monthCursor}
                          refreshKey={refreshKey}
                          afterBudget={billsAfterBudget}
                          onPress={() => navigation.push('Recurring', { month: monthCursor })}
                        />
                      </View>
                    )
                  }
                  if (card.type === 'monthDetail') {
                    return (
                      <Pressable
                        key={card.id}
                        onPress={() => navigation.push('HistoryMonth', { month: monthCursor })}
                        style={[
                          styles.detailLink,
                          detailAfterBudget && styles.detailLinkAfterBudget,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`${periodLabel} in detail`}
                      >
                        <Text style={styles.detailLinkText}>
                          {periodLabel.replace(/ \d{4}$/, '')} in detail ›
                        </Text>
                      </Pressable>
                    )
                  }
                  return null
                })}
              </>
            }
            empty={
              !rowsReady ? (
                <View style={[styles.empty, styles.emptyUnderHeader]}>
                  <ActivityIndicator color={colors.primary} />
                </View>
              ) : (
                <View
                  style={[
                    styles.empty,
                    styles.emptyCentered,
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
            renderItem={({ item, index }) => (
              <TransactionRow
                item={item}
                first={index === 0}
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
            {/* Shown only when this view has texts to review, so it never appears mid-selection. */}
            {reviewRows.length > 0 ? (
              <Button
                variant="secondary"
                icon="checkmark-done-outline"
                iconSize={18}
                label="Confirm"
                disabled={confirmableSelected.length === 0 || confirmingBusy}
                accessibilityLabel="Confirm selected"
                onPress={applySelectedConfirm}
                numberOfLines={1}
                style={styles.footerAction}
              />
            ) : null}
            <Button
              variant="secondary"
              icon={unignoreSelected ? 'eye-outline' : 'eye-off-outline'}
              iconSize={18}
              label={unignoreSelected ? 'Unignore' : 'Ignore'}
              disabled={selectedCount === 0}
              accessibilityLabel={unignoreSelected ? 'Unignore selected' : 'Ignore selected'}
              onPress={applySelectedIgnore}
              numberOfLines={1}
              style={styles.footerAction}
            />
            <Button
              variant="danger"
              icon="trash-outline"
              iconSize={18}
              label="Delete"
              disabled={selectedCount === 0}
              accessibilityLabel="Delete selected"
              onPress={confirmDeleteSelected}
              numberOfLines={1}
              style={styles.footerAction}
            />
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
        lists={lists}
        onSaveList={async (name, filter) => {
          const saved = await createSavedFilter(name, filter)
          setLists((prev) => [...prev, saved])
          toast.show({ message: `Saved “${saved.name}”. Find it in Customize → Lists.` })
        }}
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
      minHeight: touchMin - space.sm,
      justifyContent: 'center',
      paddingLeft: space.sm,
    },
    monthActionText: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.primary,
    },
    monthLead: { flexShrink: 1, minWidth: 0 },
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
      // The label is not a control: a drag that starts on it scrolls the list.
      pointerEvents: 'none',
    },
    monthNamePlain: {
      fontSize: font.body,
      fontWeight: '700',
      color: colors.text,
      pointerEvents: 'none',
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
    billsLine: {
      paddingHorizontal: space.lg,
    },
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
      minHeight: touchMin - space.sm,
      justifyContent: 'center',
    },
    introLink: {
      fontSize: font.small,
      fontWeight: '600',
      color: colors.primary,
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
    listGrow: {
      flexGrow: 1,
    },
    /** Fills the space under the header so the message sits in the middle. */
    emptyCentered: {
      flex: 1,
      justifyContent: 'center',
      paddingBottom: space.xl * 2,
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
    // Three actions share the row, so they trade side padding for label room.
    footerAction: {
      flex: 1,
      paddingHorizontal: space.sm,
    },
    pressed: {
      opacity: opacity.pressed,
    },
  })
}
