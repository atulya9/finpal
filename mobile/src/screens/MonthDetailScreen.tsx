import { useCallback, useMemo, useState } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { historyFacetResolves, type HistoryFacet } from '../activityFilters'
import { activityTotals } from '../activityTotals'
import { TotalsHeader } from '../components/TotalsHeader'
import { TransactionRow } from '../components/TransactionRow'
import { animateLayout } from '../layoutAnim'
import {
  monthDetailBackLabel,
  monthDetailEmptyCopy,
  monthDetailFacetName,
  monthDetailRange,
  monthDetailRows,
  monthDetailTitle,
  monthDetailUnavailableCopy,
  type MonthDetailCatalogs,
} from '../monthDetail'
import {
  loadAccountRecords,
  loadCategoryRecords,
  loadLabelRecords,
  loadTransactions,
  setTransactionsIgnored,
  type AccountRecord,
  type CategoryRecord,
  type LabelRecord,
} from '../storage'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { useToast } from '../ToastContext'
import type { ManualTransaction } from '../types'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Loaded = {
  month: string
  rows: ManualTransaction[]
  categories: CategoryRecord[]
  labels: LabelRecord[]
  accounts: AccountRecord[]
}

type Props = {
  month: string
  facet: HistoryFacet
  /** Bump to reload while this screen stays focused (a save on another tab). */
  refreshKey?: number
  onBack: () => void
  /** `label` names this slice, e.g. "Groceries · October 2026", for Activity's way back. */
  onOpenInActivity: (label: string) => void
  onOpenTransaction: (transaction: ManualTransaction) => void
}

export function MonthDetailScreen({
  month,
  facet,
  refreshKey = 0,
  onBack,
  onOpenInActivity,
  onOpenTransaction,
}: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const toast = useToast()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const scopeKey = `${month}:${facet.kind}:${facet.id}`
  const [scope, setScope] = useState(scopeKey)
  if (scope !== scopeKey) {
    setScope(scopeKey)
    setSelecting(false)
    setSelected(new Set())
  }

  const ready = loaded?.month === month ? loaded : null

  useAndroidBackPress(
    useCallback(() => {
      if (!selecting) return false
      animateLayout(200)
      setSelecting(false)
      setSelected(new Set())
      return true
    }, [selecting]),
  )

  useFocusEffect(
    useCallback(() => {
      let alive = true
      const range = monthDetailRange(month)
      void Promise.all([
        loadTransactions({ from: range.from, to: range.to }),
        loadCategoryRecords(),
        loadLabelRecords(),
        loadAccountRecords(),
      ])
        .then(([rows, categories, labels, accounts]) => {
          if (!alive) return
          setLoaded({ month, rows, categories, labels, accounts })
        })
        .catch(() => {
          if (!alive) return
          setLoaded((prev) =>
            prev?.month === month
              ? prev
              : {
                  month,
                  rows: [],
                  categories: [],
                  labels: [],
                  accounts: [],
                },
          )
        })
      return () => {
        alive = false
      }
    }, [month, refreshKey]),
  )

  const catalogs = useMemo(
    () => (ready ? toCatalogs(ready) : null),
    [ready],
  )
  const name = catalogs ? monthDetailFacetName(facet, catalogs) : ''
  const rows = useMemo(
    () => (catalogs ? monthDetailRows(ready?.rows ?? [], facet, catalogs) : []),
    [catalogs, facet, ready?.rows],
  )
  const totals = useMemo(() => activityTotals(rows), [rows])
  const available = catalogs != null && historyFacetResolves(facet, catalogs)

  // A reload (edit elsewhere, ignore, merge) can drop selected rows.
  const shownIds = useMemo(() => new Set(rows.map((row) => row.id)), [rows])
  const [prunedFor, setPrunedFor] = useState(shownIds)
  if (prunedFor !== shownIds) {
    setPrunedFor(shownIds)
    if (selecting) {
      const kept = new Set([...selected].filter((id) => shownIds.has(id)))
      if (kept.size !== selected.size) {
        setSelected(kept)
        if (kept.size === 0) setSelecting(false)
      }
    }
  }
  const backLabel = monthDetailBackLabel(month)
  const selectedCount = selected.size
  const unignoreSelected = useMemo(() => {
    if (selectedCount === 0) return false
    let matched = 0
    for (const row of rows) {
      if (!selected.has(row.id)) continue
      if (!row.ignored) return false
      matched += 1
    }
    return matched === selectedCount
  }, [rows, selected, selectedCount])

  function exitSelectMode() {
    animateLayout(200)
    setSelecting(false)
    setSelected(new Set())
  }

  function enterSelectMode(initial?: string) {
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

  function applySelectedIgnore() {
    const ids = [...selected]
    if (ids.length === 0) return
    const ignored = !unignoreSelected
    void (async () => {
      try {
        await setTransactionsIgnored(ids, ignored)
      } catch {
        toast.show({ message: "Couldn't update those transactions." })
        exitSelectMode()
        return
      }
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
      exitSelectMode()
    })()
  }

  const back = (
    <Pressable
      onPress={onBack}
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`Back to ${backLabel}`}
    >
      <Text style={styles.backText}>‹ {backLabel}</Text>
    </Pressable>
  )

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {ready == null || catalogs == null ? (
        <>
          {back}
          <View style={styles.centered}>
            <ActivityIndicator color={colors.primary} />
          </View>
        </>
      ) : (
        <>
          <FlatList
            data={rows}
            extraData={selected}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            ListHeaderComponent={
              <View>
                {back}
                <Text style={styles.title}>{monthDetailTitle(name, month)}</Text>
                {available ? <TotalsHeader totals={totals} /> : null}
                {available ? (
                  <Pressable
                    onPress={() => onOpenInActivity(monthDetailTitle(name, month))}
                    style={({ pressed }) => [styles.openLink, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel="Open in Activity"
                  >
                    <Text style={styles.openLinkText}>Open in Activity ›</Text>
                  </Pressable>
                ) : null}
              </View>
            }
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={styles.emptyText}>
                  {available
                    ? monthDetailEmptyCopy(name, month)
                    : monthDetailUnavailableCopy(facet.kind)}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <TransactionRow
                item={item}
                selecting={selecting}
                selected={selected.has(item.id)}
                onPress={() => {
                  if (selecting) toggleSelected(item.id)
                  else onOpenTransaction(item)
                }}
                onLongPress={() => {
                  if (!selecting) enterSelectMode(item.id)
                  else toggleSelected(item.id)
                }}
              />
            )}
          />
          {selecting ? (
            <View style={styles.bar}>
              <Text style={styles.count}>{selectedCount} selected</Text>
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
                accessibilityLabel={
                  unignoreSelected ? 'Unignore selected' : 'Ignore selected'
                }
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
                onPress={exitSelectMode}
                style={styles.cancel}
                accessibilityRole="button"
                accessibilityLabel="Cancel selection"
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
            </View>
          ) : null}
        </>
      )}
    </SafeAreaView>
  )
}

function toCatalogs(loaded: Loaded): MonthDetailCatalogs {
  return {
    categories: loaded.categories,
    labels: loaded.labels,
    accounts: loaded.accounts.map((account) => ({
      id: account.id,
      name: account.name,
      institution: account.institution,
      last4: account.last4,
      type: account.type,
      iconKey: account.icon_key,
    })),
  }
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    back: {
      minHeight: touchMin,
      justifyContent: 'center',
      alignSelf: 'flex-start',
      paddingHorizontal: space.lg,
    },
    backText: { color: colors.primary, fontSize: font.body, fontWeight: '700' },
    title: {
      marginTop: space.sm,
      paddingHorizontal: space.lg,
      fontSize: 28,
      fontWeight: '700',
      color: colors.text,
      letterSpacing: -0.4,
    },
    list: { paddingBottom: space.xl },
    empty: {
      paddingHorizontal: space.lg,
      paddingVertical: space.xl,
    },
    emptyText: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    openLink: {
      marginTop: space.xs,
      marginHorizontal: space.lg,
      minHeight: touchMin,
      justifyContent: 'center',
      alignSelf: 'flex-start',
    },
    openLinkText: {
      color: colors.primary,
      fontSize: font.body,
      fontWeight: '700',
    },
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
    },
    count: {
      fontSize: font.small,
      fontWeight: '700',
      color: colors.text,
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
    btnDisabled: { opacity: 0.45 },
    pressed: { opacity: 0.88 },
    cancel: {
      minHeight: touchMin,
      justifyContent: 'center',
      paddingLeft: space.xs,
    },
    cancelText: {
      color: colors.primary,
      fontSize: font.body,
      fontWeight: '700',
    },
  })
}
