import { useCallback, useState } from 'react'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { AccountIcon } from '../components/AccountIcon'
import { FadeScaleModal } from '../components/FadeScaleModal'
import { TourAnchor } from '../components/TourAnchor'
import { TourHint } from '../components/TourHint'
import { animateLayout } from '../layoutAnim'
import type { SettingsStackParamList } from '../navigation'
import type { AccountBalance } from '../accountBalance'
import { formatAccountSubtitle, formatLastTxn, formatPaiseAsInr } from '../format'
import {
  deleteAccounts,
  loadAccountBalances,
  loadAccountRecords,
  mergeAccounts,
  type AccountRecord,
} from '../storage'
import { font, opacity, radius, space, touchMin, type ThemeColors } from '../theme'
import { BackButton, Button, Card } from '../ui'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

const CHECKBOX_SIZE = 24

type Props = {
  onBack: () => void
}

/**
 * Create / edit / delete accounts. Multi-select only swaps row actions
 * and the footer button — list chrome stays put.
 */
export function AccountsScreen({ onBack }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<SettingsStackParamList>>()
  const { colors, styles } = useThemedStyles(makeStyles)
  const [accounts, setAccounts] = useState<AccountRecord[] | null>(null)
  const [balances, setBalances] = useState<Map<string, AccountBalance>>(() => new Map())
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [mergeOpen, setMergeOpen] = useState(false)
  const [mergeTargetId, setMergeTargetId] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const [nextAccounts, nextBalances] = await Promise.all([
      loadAccountRecords(),
      loadAccountBalances(),
    ])
    setAccounts(nextAccounts)
    setBalances(nextBalances)
  }, [])

  useFocusEffect(
    useCallback(() => {
      void reload()
    }, [reload]),
  )

  const selectedCount = selected.size

  function exitSelectMode() {
    animateLayout(200)
    setSelecting(false)
    setSelected(new Set())
  }

  useAndroidBackPress(
    useCallback(() => {
      if (mergeOpen) {
        setMergeOpen(false)
        setMergeTargetId(null)
        return true
      }
      if (selecting) {
        animateLayout(200)
        setSelecting(false)
        setSelected(new Set())
        return true
      }
      onBack()
      return true
    }, [mergeOpen, onBack, selecting]),
  )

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

  function confirmDeleteSelected() {
    const list = [...selected]
    if (list.length === 0) return
    const names = list.map((id) => {
      const row = (accounts ?? []).find((a) => a.id === id)
      return row?.name ?? id
    })
    const preview =
      names.length <= 3 ? names.map((n) => `"${n}"`).join(', ') : `${names.length} accounts`
    Alert.alert(
      list.length === 1 ? 'Delete account?' : `Delete ${list.length} accounts?`,
      `${preview} will be removed from Accounts and cleared on past transactions. New texts will not add them back.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteAccounts(list).then(() => {
              exitSelectMode()
              return reload()
            })
          },
        },
      ],
    )
  }

  const selectedAccounts = (accounts ?? []).filter((account) => selected.has(account.id))
  const mergeTarget = selectedAccounts.find((account) => account.id === mergeTargetId) ?? null

  function openMerge() {
    if (selected.size < 2) return
    setMergeTargetId(null)
    setMergeOpen(true)
  }

  function runMerge() {
    if (!mergeTarget) return
    const others = selectedAccounts.filter((account) => account.id !== mergeTarget.id)
    if (others.length === 0) return
    setMergeOpen(false)
    setMergeTargetId(null)
    void mergeAccounts(
      others.map((account) => account.id),
      mergeTarget.id,
    ).then(() => {
      exitSelectMode()
      return reload()
    })
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <BackButton label="Customize" onPress={onBack} />
          {accounts && accounts.length > 0 ? (
            <Button
              variant="text"
              size="sm"
              label={selecting ? 'Cancel' : 'Select'}
              onPress={() => (selecting ? exitSelectMode() : enterSelectMode())}
              accessibilityLabel={selecting ? 'Cancel selection' : 'Select accounts'}
              style={styles.selectToggle}
            />
          ) : null}
        </View>
        <Text style={styles.heading}>Accounts</Text>
        <Text style={styles.subheading}>
          Banks, cards, wallets, and cash. Create, edit, delete, or merge. Long-press to
          multi-select.
        </Text>
      </View>

      <TourHint place="Settings:Accounts" />

      <FlatList
        style={styles.fill}
        data={accounts ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={accounts && accounts.length === 0 ? styles.listEmpty : styles.list}
        ListEmptyComponent={
          accounts === null ? null : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No accounts yet</Text>
              <Text style={styles.emptyBody}>Add a bank, card, wallet, or cash account.</Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          const isOn = selected.has(item.id)
          const balance = balances.get(item.id)
          const shown = balance?.balancePaise != null ? balance : null
          const lastTxn = shown?.lastTxnAt ? formatLastTxn(shown.lastTxnAt) : ''
          return (
            <Pressable
              onPress={() => {
                if (selecting) toggleSelected(item.id)
                else
                  navigation.navigate('AccountEditor', {
                    kind: 'edit',
                    account: item,
                  })
              }}
              onLongPress={() => {
                if (!selecting) enterSelectMode(item.id)
                else toggleSelected(item.id)
              }}
              delayLongPress={280}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              accessibilityRole={selecting ? 'checkbox' : 'button'}
              accessibilityState={selecting ? { checked: isOn } : undefined}
              accessibilityLabel={
                shown
                  ? `${item.name}, ${shown.owed ? 'owed' : 'balance'} ${formatPaiseAsInr(shown.balancePaise!)}${lastTxn ? `, ${lastTxn}` : ''}`
                  : item.name
              }
              accessibilityHint={selecting ? undefined : 'Opens the account editor'}
            >
              <AccountIcon
                iconKey={item.icon_key}
                emoji={item.emoji}
                type={item.type}
                name={item.name}
                size={32}
              />
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.rowMeta} numberOfLines={1}>
                  {formatAccountSubtitle(item)}
                </Text>
              </View>
              {shown ? (
                <View style={styles.rowBalance}>
                  <Text
                    style={[
                      styles.rowAmount,
                      shown.owed || shown.balancePaise! < 0 ? styles.amountOwed : null,
                    ]}
                    numberOfLines={1}
                  >
                    {formatPaiseAsInr(shown.balancePaise!)}
                  </Text>
                  {lastTxn ? (
                    <Text style={styles.rowMeta} numberOfLines={1}>
                      {lastTxn}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              {selecting ? (
                <View style={[styles.checkbox, isOn && styles.checkboxOn]}>
                  {isOn ? <Ionicons name="checkmark" size={16} color={colors.onPrimary} /> : null}
                </View>
              ) : null}
            </Pressable>
          )
        }}
      />

      <View style={styles.footer}>
        {selecting ? (
          <View style={styles.footerActions}>
            <Button
              variant="secondary"
              icon="git-merge-outline"
              label="Merge"
              disabled={selectedCount < 2}
              accessibilityLabel="Merge selected accounts"
              accessibilityHint="Choose the account to keep"
              style={styles.footerAction}
              onPress={openMerge}
            />
            <Button
              variant="danger"
              icon="trash-outline"
              label="Delete"
              disabled={selectedCount === 0}
              accessibilityLabel="Delete selected accounts"
              style={styles.footerAction}
              onPress={confirmDeleteSelected}
            />
          </View>
        ) : (
          <TourAnchor id="accounts-add">
            <Button
              label="New account"
              icon="add"
              iconSize={22}
              onPress={() => navigation.navigate('AccountEditor', { kind: 'create' })}
            />
          </TourAnchor>
        )}
      </View>

      <FadeScaleModal
        visible={mergeOpen}
        onRequestClose={() => {
          setMergeOpen(false)
          setMergeTargetId(null)
        }}
        accessibilityLabel="Close merge"
      >
        <Card padded={false} style={styles.modalCard}>
          <Text style={styles.modalTitle}>Keep which account?</Text>
          <Text style={styles.modalBody}>
            The others are hidden. New texts for them book on this one, and past transactions move
            there.
          </Text>
          <FlatList
            data={selectedAccounts}
            keyExtractor={(item) => item.id}
            style={styles.modalList}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const on = item.id === mergeTargetId
              return (
                <Pressable
                  onPress={() => setMergeTargetId(item.id)}
                  style={[styles.modalRow, on && styles.modalRowOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`Keep ${item.name}`}
                >
                  <AccountIcon
                    iconKey={item.icon_key}
                    emoji={item.emoji}
                    type={item.type}
                    name={item.name}
                    size={36}
                  />
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={styles.rowMeta} numberOfLines={1}>
                      {formatAccountSubtitle(item)}
                    </Text>
                  </View>
                  {on ? (
                    <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
                  ) : (
                    <View style={styles.modalCheckSpacer} />
                  )}
                </Pressable>
              )
            }}
          />
          <View style={styles.modalFooter}>
            <Button
              label={mergeTarget ? `Merge into ${mergeTarget.name}` : 'Merge'}
              numberOfLines={1}
              onPress={runMerge}
              disabled={!mergeTarget}
              accessibilityLabel={mergeTarget ? `Merge into ${mergeTarget.name}` : 'Merge'}
            />
          </View>
        </Card>
      </FadeScaleModal>
    </SafeAreaView>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    fill: { flex: 1 },
    header: {
      paddingHorizontal: space.lg,
      paddingTop: space.sm,
      paddingBottom: space.lg,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: space.xs,
    },
    headerTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    selectToggle: {
      alignSelf: 'center',
    },
    heading: {
      fontSize: font.title,
      fontWeight: '700',
      color: colors.text,
    },
    subheading: {
      fontSize: font.small,
      color: colors.textMuted,
      lineHeight: 18,
    },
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
    },
    row: {
      minHeight: touchMin + space.sm,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.lg,
      paddingVertical: space.sm,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: space.md,
    },
    rowPressed: {
      opacity: opacity.pressed,
    },
    rowCopy: {
      flex: 1,
      minWidth: 0,
      gap: space.xxs,
    },
    rowBalance: {
      alignItems: 'flex-end',
      gap: space.xxs,
    },
    rowTitle: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    rowMeta: {
      fontSize: font.caption,
      color: colors.textMuted,
    },
    rowAmount: {
      fontSize: font.body,
      fontWeight: '700',
      color: colors.text,
      fontVariant: ['tabular-nums'],
    },
    amountOwed: {
      color: colors.debit,
    },
    checkbox: {
      width: CHECKBOX_SIZE,
      height: CHECKBOX_SIZE,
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
    footerActions: {
      flexDirection: 'row',
      gap: space.sm,
    },
    footerAction: {
      flex: 1,
    },
    modalCard: {
      maxHeight: '70%',
      borderRadius: radius.xl,
    },
    modalTitle: {
      fontSize: font.body,
      fontWeight: '700',
      color: colors.text,
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
    },
    modalBody: {
      fontSize: font.small,
      color: colors.textMuted,
      lineHeight: 18,
      paddingHorizontal: space.lg,
      paddingTop: space.xs,
      paddingBottom: space.sm,
    },
    modalList: {
      flexGrow: 0,
      flexShrink: 1,
      maxHeight: 320,
    },
    modalRow: {
      minHeight: touchMin + space.sm,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.lg,
      paddingVertical: space.sm,
      gap: space.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    modalRowOn: {
      backgroundColor: colors.primaryMuted,
    },
    modalCheckSpacer: {
      // Matches the 20pt checkmark so the row does not jump when it appears.
      width: 20,
      height: 20,
    },
    modalFooter: {
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
  })
}
