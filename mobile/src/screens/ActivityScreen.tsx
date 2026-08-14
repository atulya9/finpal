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
import { formatPaiseAsInr, formatWhen } from '../format'
import { loadTransactions, saveTransactions } from '../storage'
import { colors, font, space, touchMin } from '../theme'
import type { ManualTransaction } from '../types'

type Props = {
  /** Bump when a new txn is saved so the list reloads. */
  refreshKey?: number
}

export function ActivityScreen({ refreshKey = 0 }: Props) {
  const [rows, setRows] = useState<ManualTransaction[] | null>(null)

  const reload = useCallback(async () => {
    setRows(await loadTransactions())
  }, [])

  useEffect(() => {
    void reload()
  }, [reload, refreshKey])

  const persist = useCallback(async (next: ManualTransaction[]) => {
    setRows(next)
    await saveTransactions(next)
  }, [])

  const monthNetPaise = useMemo(() => {
    if (!rows) return 0
    const now = new Date()
    const y = now.getFullYear()
    const m = now.getMonth()
    return rows.reduce((sum, t) => {
      const d = new Date(t.createdAt)
      if (d.getFullYear() !== y || d.getMonth() !== m) return sum
      if (t.direction === 'debit') return sum + t.amountPaise
      return sum - t.amountPaise
    }, 0)
  }, [rows])

  const sorted = useMemo(() => {
    if (!rows) return []
    return [...rows].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
  }, [rows])

  function confirmDelete(item: ManualTransaction) {
    Alert.alert(
      'Delete transaction?',
      `${item.direction === 'debit' ? '−' : '+'}${formatPaiseAsInr(item.amountPaise)}${
        item.labels.length ? ` · ${item.labels.join(', ')}` : ''
      }`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void persist((rows ?? []).filter((t) => t.id !== item.id))
          },
        },
      ],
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
        <Text style={styles.heading}>Activity</Text>
        <Text style={styles.subheading}>This month (net)</Text>
        <Text
          style={[
            styles.monthTotal,
            monthNetPaise > 0
              ? styles.debit
              : monthNetPaise < 0
                ? styles.credit
                : null,
          ]}
        >
          {monthNetPaise > 0
            ? `−${formatPaiseAsInr(monthNetPaise)}`
            : monthNetPaise < 0
              ? `+${formatPaiseAsInr(-monthNetPaise)}`
              : formatPaiseAsInr(0)}
        </Text>
      </View>

      <FlatList
        data={sorted}
        keyExtractor={(item) => item.id}
        contentContainerStyle={
          sorted.length === 0 ? styles.listEmpty : styles.list
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No transactions yet</Text>
            <Text style={styles.emptyBody}>
              Open the Add tab and save an expense or income.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            onLongPress={() => confirmDelete(item)}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            accessibilityRole="button"
            accessibilityHint="Long press to delete"
          >
            <View style={styles.rowMain}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {item.labels.join(', ') || item.note || 'Transaction'}
              </Text>
              <Text style={styles.rowMeta}>{formatWhen(item.createdAt)}</Text>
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
          </Pressable>
        )}
      />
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
  heading: {
    fontSize: font.title,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.3,
  },
  subheading: {
    marginTop: space.sm,
    fontSize: font.caption,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  monthTotal: {
    marginTop: space.xs,
    fontSize: 28,
    fontWeight: '700',
    color: colors.text,
  },
  debit: { color: colors.debit },
  credit: { color: colors.credit },
  list: {
    paddingVertical: space.sm,
    paddingBottom: space.xl,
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
  },
  rowPressed: {
    backgroundColor: colors.primaryMuted,
  },
  rowMain: {
    flex: 1,
    marginRight: space.md,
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
  rowAmount: {
    fontSize: font.body,
    fontWeight: '700',
  },
})
