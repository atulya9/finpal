import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { ActivityBudgets } from '../components/ActivityBudgets'
import { TransactionEditorScreen } from './TransactionEditorScreen'
import {
  formatCategoryLabel,
  formatPaiseAsInr,
  formatPaiseCompact,
  formatWhenRelative,
} from '../format'
import {
  ignoreTransaction,
  ignoreTransactions,
  loadDisplayedBudgetProgress,
  loadTransactions,
  localMonthRange,
  type BudgetProgress,
} from '../storage'
import { colors, font, space, touchMin } from '../theme'
import type { ManualTransaction } from '../types'

type Props = {
  /** Bump when a new txn is saved so the list reloads. */
  refreshKey?: number
}

function activityTitle(item: ManualTransaction): string {
  const note = item.note.trim()
  if (note) return note
  if (item.category) return item.category
  return item.direction === 'debit' ? 'Spend' : 'Income'
}

function activityMark(
  item: ManualTransaction,
):
  | { kind: 'emoji'; value: string }
  | { kind: 'tagged' }
  | { kind: 'uncategorised' } {
  if (item.categoryEmoji) return { kind: 'emoji', value: item.categoryEmoji }
  if (item.category) return { kind: 'tagged' }
  return { kind: 'uncategorised' }
}

export function ActivityScreen({ refreshKey = 0 }: Props) {
  const [rows, setRows] = useState<ManualTransaction[] | null>(null)
  const [budgetItems, setBudgetItems] = useState<BudgetProgress[]>([])
  const [editing, setEditing] = useState<ManualTransaction | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())

  const reload = useCallback(async () => {
    const [txns, progress] = await Promise.all([
      loadTransactions(localMonthRange()),
      loadDisplayedBudgetProgress(),
    ])
    setRows(txns)
    setBudgetItems(progress)
  }, [])

  useEffect(() => {
    void reload()
  }, [reload, refreshKey])

  const monthTotals = useMemo(() => {
    let spend = 0
    let income = 0
    if (rows) {
      for (const t of rows) {
        if (t.direction === 'debit') spend += t.amountPaise
        else income += t.amountPaise
      }
    }
    return { spend, income, net: income - spend }
  }, [rows])

  const sorted = useMemo(() => {
    if (!rows) return []
    return [...rows].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
  }, [rows])

  const selectedCount = selected.size

  function exitSelectMode() {
    setSelecting(false)
    setSelected(new Set())
  }

  function enterSelectMode(initial?: string) {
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
      `${item.direction === 'debit' ? '−' : '+'}${formatPaiseAsInr(item.amountPaise)}${
        item.category
          ? ` · ${formatCategoryLabel(item.category, item.categoryEmoji)}`
          : ''
      }`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await ignoreTransaction(item.id)
              setRows((curr) =>
                (curr ?? []).filter((t) => t.id !== item.id),
              )
              setBudgetItems(await loadDisplayedBudgetProgress())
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
      'They will be hidden from Activity. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await ignoreTransactions(ids)
              const gone = new Set(ids)
              setRows((curr) =>
                (curr ?? []).filter((t) => !gone.has(t.id)),
              )
              setBudgetItems(await loadDisplayedBudgetProgress())
              exitSelectMode()
            })()
          },
        },
      ],
    )
  }

  if (editing) {
    return (
      <TransactionEditorScreen
        transaction={editing}
        onBack={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          void reload()
        }}
      />
    )
  }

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
          {sorted.length > 0 ? (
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
        <Text style={styles.subheading}>This month</Text>
        <View style={styles.summaryRow}>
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
        </View>
      </View>

      <FlatList
        data={sorted}
        keyExtractor={(item) => item.id}
        contentContainerStyle={
          sorted.length === 0
            ? styles.listEmpty
            : [
                styles.list,
                budgetItems.length === 0 && styles.listSpaced,
              ]
        }
        ListHeaderComponent={
          budgetItems.length > 0 ? (
            <ActivityBudgets items={budgetItems} />
          ) : null
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No transactions this month</Text>
            <Text style={styles.emptyBody}>
              Open the Add tab and save an expense or income.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const isOn = selected.has(item.id)
          const title = activityTitle(item)
          const mark = activityMark(item)
          return (
            <Pressable
              onPress={() => {
                if (selecting) toggleSelected(item.id)
                else setEditing(item)
              }}
              onLongPress={() => {
                if (!selecting) enterSelectMode(item.id)
                else toggleSelected(item.id)
              }}
              delayLongPress={280}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              accessibilityRole={selecting ? 'checkbox' : 'button'}
              accessibilityState={selecting ? { checked: isOn } : undefined}
              accessibilityLabel={title}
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
                        : 'alert-circle-outline'
                    }
                    size={22}
                    color={colors.textMuted}
                  />
                )}
              </View>
              <View style={styles.rowMain}>
                <Text
                  style={styles.rowTitle}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {title}
                </Text>
                <Text style={styles.rowMeta}>
                  {formatWhenRelative(item.createdAt)}
                </Text>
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
                  item.direction === 'debit' ? styles.debit : styles.credit,
                ]}
              >
                {item.direction === 'debit' ? '−' : '+'}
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
                      <Ionicons name="checkmark" size={16} color="#fff" />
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
            <Ionicons name="trash-outline" size={20} color="#fff" />
            <Text style={styles.deleteBtnText}>Delete selected</Text>
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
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
  subheading: {
    marginTop: space.sm,
    fontSize: font.caption,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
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
  list: {
    paddingBottom: space.xl,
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
  rowMeta: {
    marginTop: 2,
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
    borderRadius: 6,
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
    borderRadius: 6,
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
    borderRadius: 12,
    backgroundColor: colors.danger,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  deleteBtnText: {
    color: '#fff',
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
