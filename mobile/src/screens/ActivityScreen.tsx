import { useCallback, useMemo, useState } from 'react'
import {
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
import { AccountIcon } from '../components/AccountIcon'
import { TourAnchor } from '../components/TourAnchor'
import { ActivityBudgets } from '../components/ActivityBudgets'
import { ActivityFilterSheet } from '../components/ActivityFilterSheet'
import {
  ACTIVITY_SEARCH_INSET,
  ActivitySearchBar,
} from '../components/ActivitySearchBar'
import {
  activeFilterCount,
  defaultFilters,
  filterRange,
  rangeCaption,
  transactionMatchesFilters,
  type ActivityFilters,
} from '../activityFilters'
import { transactionMatchesSearch } from '../activitySearch'
import { animateLayout } from '../layoutAnim'
import type { ActivityStackParamList, TabParamList } from '../navigation'
import { showActivityHint, showExploreTutorial } from '../onboarding'
import {
  formatAccountRoute,
  formatCategoryLabel,
  formatPaiseAsInr,
  formatPaiseCompact,
  formatTxnAccount,
  formatWhenRelative,
} from '../format'
import {
  deleteTransaction,
  deleteTransactions,
  loadAccountRecords,
  loadAllBudgetProgress,
  loadCategoryRecords,
  loadLabelRecords,
  loadSettings,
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
import {
  countsAsIncome,
  countsAsSpend,
  countsAsTransfer,
  purposeOf,
} from '../txnKind'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  /** Bump when a new txn is saved so the list reloads. */
  refreshKey?: number
}

function activityTitle(item: ManualTransaction): string {
  const note = item.note.trim()
  if (note) return note
  if (item.confirmed === false) return 'Review'
  if (item.category) return item.category
  const purpose = purposeOf(item)
  if (purpose === 'transfer') return 'Transfer'
  return purpose === 'income' ? 'Income' : 'Spend'
}

function activityMark(
  item: ManualTransaction,
):
  | { kind: 'emoji'; value: string }
  | { kind: 'tagged' }
  | { kind: 'transfer' }
  | { kind: 'uncategorised' } {
  if (item.categoryEmoji) return { kind: 'emoji', value: item.categoryEmoji }
  const purpose = purposeOf(item)
  if (purpose === 'transfer') return { kind: 'transfer' }
  if (item.category) return { kind: 'tagged' }
  return { kind: 'uncategorised' }
}

function amountPrefix(item: ManualTransaction): string {
  const purpose = purposeOf(item)
  if (purpose === 'transfer') return ''
  return item.direction === 'debit' ? '−' : '+'
}

export function ActivityScreen({ refreshKey = 0 }: Props) {
  const navigation =
    useNavigation<NativeStackNavigationProp<ActivityStackParamList>>()
  const { colors, styles } = useThemedStyles(makeStyles)
  const [rows, setRows] = useState<ManualTransaction[] | null>(null)
  const [budgetActive, setBudgetActive] = useState<BudgetProgress[]>([])
  const [budgetInactive, setBudgetInactive] = useState<BudgetRecord[]>([])
  const [budgetsExpanded, setBudgetsExpanded] = useState(false)
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<ActivityFilters>(() =>
    defaultFilters(),
  )
  const [filterOpen, setFilterOpen] = useState(false)
  const [categories, setCategories] = useState<CategoryRecord[]>([])
  const [labels, setLabels] = useState<LabelRecord[]>([])
  const [accounts, setAccounts] = useState<AccountRecord[]>([])
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [hints, setHints] = useState<AppSettings | null>(null)

  const range = useMemo(() => filterRange(filters), [filters])
  const rangeFrom = range.from.getTime()
  const rangeTo = range.to.getTime()

  const reload = useCallback(async () => {
    const [txns, budgets, nextCategories, nextLabels, nextAccounts, settings] =
      await Promise.all([
        loadTransactions({
          from: new Date(rangeFrom),
          to: new Date(rangeTo),
        }),
        loadAllBudgetProgress(),
        loadCategoryRecords(),
        loadLabelRecords(),
        loadAccountRecords(),
        loadSettings(),
      ])
    setRows(txns)
    setHints(settings)
    setBudgetActive(budgets.active)
    setBudgetInactive(budgets.inactive)
    setCategories(nextCategories)
    setLabels(nextLabels)
    setAccounts(nextAccounts)
  }, [rangeFrom, rangeTo])

  const refreshBudgets = useCallback(async () => {
    const budgets = await loadAllBudgetProgress()
    setBudgetActive(budgets.active)
    setBudgetInactive(budgets.inactive)
  }, [])

  useFocusEffect(
    useCallback(() => {
      void reload()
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

  const visible = useMemo(
    () => filtered.filter((item) => transactionMatchesSearch(item, query)),
    [filtered, query],
  )

  const monthTotals = useMemo(() => {
    let spend = 0
    let income = 0
    let transferred = 0
    for (const t of filtered) {
      if (countsAsSpend(t)) spend += t.amountPaise
      else if (countsAsIncome(t)) income += t.amountPaise
      if (countsAsTransfer(t)) transferred += t.amountPaise
    }
    return { spend, income, net: income - spend, transferred }
  }, [filtered])

  const searching = query.trim().length > 0
  const filterCount = activeFilterCount(filters)
  const periodLabel = rangeCaption(filters)

  const selectedCount = selected.size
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
  const showBudgetChrome =
    shownBudgetActive.length > 0 || shownBudgetInactive.length > 0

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
      return false
    }, [selecting]),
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

  function confirmDelete(item: ManualTransaction) {
    Alert.alert(
      'Delete transaction?',
      `${amountPrefix(item)}${formatPaiseAsInr(item.amountPaise)}${
        item.category
          ? ` · ${formatCategoryLabel(item.category, item.categoryEmoji)}`
          : ''
      } will be permanently deleted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await deleteTransaction(item.id)
              setRows((curr) =>
                (curr ?? []).filter((t) => t.id !== item.id),
              )
              await refreshBudgets()
            })()
          },
        },
      ],
    )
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
              setRows((curr) =>
                (curr ?? []).filter((t) => !gone.has(t.id)),
              )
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

  if (rows === null) {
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
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Text style={styles.heading}>Activity</Text>
          {visible.length > 0 ? (
            <Pressable
              onPress={() =>
                selecting ? exitSelectMode() : enterSelectMode()
              }
              style={styles.selectToggle}
              accessibilityRole="button"
              accessibilityLabel={
                selecting ? 'Cancel selection' : 'Select transactions'
              }
            >
              <Text style={styles.selectToggleText}>
                {selecting ? 'Cancel' : 'Select'}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <TourAnchor id="activity-month">
        <View style={styles.subheadingRow}>
          <Text style={styles.subheading}>{periodLabel}</Text>
          <Pressable
            onPress={() => navigation.navigate('History')}
            style={styles.historyBtn}
            accessibilityRole="button"
            accessibilityLabel="Open monthly history"
          >
            <Text style={styles.historyBtnText}>History</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.primary} />
          </Pressable>
        </View>
        <Pressable
          onPress={() => navigation.navigate('History')}
          style={styles.summaryRow}
          accessibilityRole="button"
          accessibilityLabel="Open monthly history"
        >
          <View style={styles.summaryItem}>
            <Text
              style={[
                styles.summaryNetValue,
                monthTotals.net > 0
                  ? styles.credit
                  : monthTotals.net < 0
                    ? styles.debit
                    : null,
              ]}
            >
              {formatPaiseCompact(monthTotals.net)}
            </Text>
            <Text style={styles.summaryLabel}>Net</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={[styles.summarySideValue, styles.credit]}>
              {formatPaiseCompact(monthTotals.income)}
            </Text>
            <Text style={styles.summaryLabel}>Income</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={[styles.summarySideValue, styles.debit]}>
              {formatPaiseCompact(monthTotals.spend)}
            </Text>
            <Text style={styles.summaryLabel}>Spends</Text>
          </View>
        </Pressable>
        </TourAnchor>
        {monthTotals.transferred > 0 ? (
          <View style={styles.summaryExtra}>
            <Text style={styles.summaryExtraText}>
              {formatPaiseCompact(monthTotals.transferred)}
              {' moved'}
            </Text>
          </View>
        ) : null}
        {showHint || showTourLink ? (
          <View style={styles.intro}>
            {showHint ? (
              <View style={styles.introRow}>
                <Text style={styles.introText}>
                  Activity is this month. History is earlier months.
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
      </View>

      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={
          visible.length === 0 && !showBudgetChrome
            ? [styles.listEmpty, !selecting && styles.listSearchPad]
            : [
                styles.list,
                !showBudgetChrome && styles.listSpaced,
                !selecting && styles.listSearchPad,
              ]
        }
        ListHeaderComponent={
          <ActivityBudgets
            active={shownBudgetActive}
            inactive={shownBudgetInactive}
            expanded={budgetsExpanded}
            fillCollapsed={filters.budgetIds.length > 0}
            onToggle={() => {
              animateLayout(200)
              setBudgetsExpanded((open) => !open)
            }}
          />
        }
        ListEmptyComponent={
          <View
            style={[
              styles.empty,
              showBudgetChrome && styles.emptyUnderHeader,
            ]}
          >
            <Text style={styles.emptyTitle}>
              {sorted.length === 0
                ? filters.datePreset === 'month'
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
        }
        renderItem={({ item }) => {
          const isOn = selected.has(item.id)
          const title = activityTitle(item)
          const mark = activityMark(item)
          const fromCaption = formatTxnAccount(
            {
              name: item.accountName,
              institution: item.accountInstitution,
              last4: item.accountLast4,
              type: item.accountType,
              iconKey: item.accountIconKey,
            },
            { fallback: 'bank' },
          )
          const toCaption = item.counterpartyAccountId
            ? formatTxnAccount(
                {
                  name: item.counterpartyAccountName,
                  institution: item.counterpartyAccountInstitution,
                  last4: item.counterpartyAccountLast4,
                  type: item.counterpartyAccountType,
                  iconKey: item.counterpartyAccountIconKey,
                },
                { fallback: 'bank' },
              )
            : null
          const purpose = purposeOf(item)
          const held = item.confirmed === false && !item.ignored
          const quiet = item.ignored || held
          const accountCaption =
            purpose === 'transfer'
              ? formatAccountRoute(fromCaption, toCaption)
              : fromCaption
          const showAccount = Boolean(
            item.accountId ||
              item.accountName ||
              item.accountLast4 ||
              item.counterpartyAccountId,
          )
          const accountMark = item.accountId
            ? {
                iconKey: item.accountIconKey,
                type: item.accountType,
                name: item.accountName,
              }
            : {
                iconKey: item.counterpartyAccountIconKey,
                type: item.counterpartyAccountType,
                name: item.counterpartyAccountName,
              }
          return (
            <Pressable
              onPress={() => {
                if (selecting) toggleSelected(item.id)
                else navigation.navigate('TransactionEditor', { transaction: item })
              }}
              onLongPress={() => {
                if (!selecting) enterSelectMode(item.id)
                else toggleSelected(item.id)
              }}
              delayLongPress={280}
              style={({ pressed }) => [
                styles.row,
                quiet && styles.rowIgnored,
                pressed && styles.rowPressed,
              ]}
              accessibilityRole={selecting ? 'checkbox' : 'button'}
              accessibilityState={selecting ? { checked: isOn } : undefined}
              accessibilityLabel={
                item.ignored ? `${title}, ignored` : held ? `${title}, needs review` : title
              }
              accessibilityHint={
                selecting ? undefined : 'Opens the transaction editor'
              }
            >
              <View style={styles.rowEmoji} accessibilityElementsHidden>
                {mark.kind === 'emoji' ? (
                  <Text style={styles.rowEmojiText}>{mark.value}</Text>
                ) : (
                  <Ionicons
                    name={
                      mark.kind === 'tagged'
                        ? 'pricetag-outline'
                        : mark.kind === 'transfer'
                          ? 'swap-horizontal-outline'
                          : 'alert-circle-outline'
                    }
                    size={22}
                    color={colors.textMuted}
                  />
                )}
              </View>
              <View style={styles.rowMain}>
                <Text
                  style={[
                    styles.rowTitle,
                    quiet && styles.rowTitleIgnored,
                  ]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {title}
                </Text>
                <View style={styles.rowMeta}>
                  <Text style={styles.rowMetaText} numberOfLines={1}>
                    {item.ignored ? 'Ignored · ' : held ? 'Review · ' : ''}
                    {formatWhenRelative(item.createdAt)}
                  </Text>
                  {showAccount ? (
                    <>
                      <Text style={styles.rowMetaText}> · </Text>
                      <AccountIcon
                        iconKey={accountMark.iconKey}
                        type={accountMark.type ?? 'other'}
                        name={accountMark.name}
                        size={16}
                      />
                      {accountCaption ? (
                        <Text style={styles.rowMetaText}> {accountCaption}</Text>
                      ) : null}
                    </>
                  ) : null}
                </View>
                {item.labels.length > 0 ? (
                  <View style={styles.rowLabelCloud}>
                    {item.labels.map((name) => (
                      <View key={name} style={styles.rowLabelChip}>
                        <Text style={styles.rowLabelChipText} numberOfLines={1}>
                          {name}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
              <Text
                style={[
                  styles.rowAmount,
                  quiet
                    ? styles.amountIgnored
                    : purpose === 'spend'
                      ? styles.debit
                      : purpose === 'income'
                        ? styles.credit
                        : styles.amountNeutral,
                ]}
              >
                {amountPrefix(item)}
                {formatPaiseAsInr(item.amountPaise)}
              </Text>
              <View
                style={[
                  styles.rowActions,
                  selecting && styles.rowActionsSelect,
                ]}
              >
                {selecting ? (
                  <View style={[styles.checkbox, isOn && styles.checkboxOn]}>
                    {isOn ? (
                      <Ionicons name="checkmark" size={16} color={colors.onPrimary} />
                    ) : null}
                  </View>
                ) : (
                  <Pressable
                    onPress={() => confirmDelete(item)}
                    style={styles.iconBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Delete transaction"
                  >
                    <Ionicons
                      name="trash-outline"
                      size={20}
                      color={colors.danger}
                    />
                  </Pressable>
                )}
              </View>
            </Pressable>
          )
        }}
      />

      {selecting ? (
        <View style={styles.footer}>
          <Pressable
            onPress={confirmDeleteSelected}
            disabled={selectedCount === 0}
            style={({ pressed }) => [
              styles.deleteBtn,
              selectedCount === 0 && styles.btnDisabled,
              pressed && selectedCount > 0 && styles.pressed,
            ]}
          >
            <Ionicons name="trash-outline" size={20} color={colors.onDanger} />
            <Text style={styles.deleteBtnText}>Delete selected</Text>
          </Pressable>
        </View>
      ) : (
        <ActivitySearchBar
          value={query}
          onChangeText={setQuery}
          filterCount={filterCount}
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
  selectToggle: {
    minHeight: touchMin - 8,
    justifyContent: 'center',
    paddingHorizontal: space.sm,
    marginRight: -space.sm,
  },
  selectToggleText: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.primary,
  },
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
  historyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchMin - 12,
    marginRight: -space.xs,
    paddingLeft: space.sm,
  },
  historyBtnText: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.primary,
  },
  summaryRow: {
    marginTop: space.sm,
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  summaryItem: {
    flex: 1,
    alignItems: 'flex-start',
  },
  summaryNetValue: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.4,
  },
  summarySideValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.3,
    paddingBottom: 2,
  },
  summaryLabel: {
    marginTop: 2,
    fontSize: font.caption,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  debit: { color: colors.debit },
  credit: { color: colors.credit },
  amountNeutral: { color: colors.text },
  summaryExtra: {
    marginTop: space.sm,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.md,
  },
  summaryExtraText: {
    fontSize: font.caption,
    color: colors.textMuted,
    fontWeight: '600',
  },
  intro: {
    marginTop: space.md,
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
  row: {
    minHeight: touchMin + 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: space.sm,
  },
  rowPressed: {
    opacity: 0.92,
  },
  rowIgnored: {
    backgroundColor: colors.surfaceMuted,
  },
  amountIgnored: {
    color: colors.textMuted,
  },
  rowEmoji: {
    width: 32,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowEmojiText: {
    fontSize: 22,
    lineHeight: 28,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    marginRight: space.sm,
  },
  rowTitle: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.text,
  },
  rowTitleIgnored: {
    color: colors.textMuted,
  },
  rowMeta: {
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
  },
  rowMetaText: {
    fontSize: font.caption,
    color: colors.textMuted,
  },
  rowLabelCloud: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 4,
  },
  rowLabelChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  rowLabelChipText: {
    fontSize: font.caption,
    fontWeight: '600',
    color: colors.textMuted,
  },
  rowAmount: {
    fontSize: font.body,
    fontWeight: '700',
  },
  rowActions: {
    width: touchMin,
    minHeight: touchMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  rowActionsSelect: {
    justifyContent: 'center',
  },
  iconBtn: {
    minWidth: touchMin,
    minHeight: touchMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  checkboxOn: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  footer: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  deleteBtn: {
    minHeight: touchMin + 4,
    borderRadius: radius.lg,
    backgroundColor: colors.danger,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  deleteBtnText: {
    color: colors.onDanger,
    fontSize: font.body,
    fontWeight: '700',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.88,
  },
})
}
