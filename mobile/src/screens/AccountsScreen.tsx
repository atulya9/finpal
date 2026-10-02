import { useCallback, useState } from 'react'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { AccountIcon } from '../components/AccountIcon'
import { TourAnchor } from '../components/TourAnchor'
import { animateLayout } from '../layoutAnim'
import type { SettingsStackParamList } from '../navigation'
import { formatAccountLabel, formatAccountSubtitle } from '../format'
import {
  deleteAccount,
  deleteAccounts,
  loadAccountRecords,
  type AccountRecord,
} from '../storage'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  onBack: () => void
}

/**
 * Create / edit / delete accounts. Multi-select only swaps row actions
 * and the footer button — list chrome stays put.
 */
export function AccountsScreen({ onBack }: Props) {
  const navigation =
    useNavigation<NativeStackNavigationProp<SettingsStackParamList>>()
  const { colors, styles } = useThemedStyles(makeStyles)
  const [accounts, setAccounts] = useState<AccountRecord[] | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())

  const reload = useCallback(async () => {
    setAccounts(await loadAccountRecords())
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
      if (selecting) {
        animateLayout(200)
        setSelecting(false)
        setSelected(new Set())
        return true
      }
      onBack()
      return true
    }, [onBack, selecting]),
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

  function confirmDelete(item: AccountRecord) {
    const label = formatAccountLabel(item.name)
    Alert.alert(
      'Delete account?',
      `"${label}" will be removed and cleared on past transactions. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteAccount(item.id).then(setAccounts)
          },
        },
      ],
    )
  }

  function confirmDeleteSelected() {
    const list = [...selected]
    if (list.length === 0) return
    const names = list.map((id) => {
      const row = (accounts ?? []).find((a) => a.id === id)
      return row?.name ?? id
    })
    const preview =
      names.length <= 3
        ? names.map((n) => `"${n}"`).join(', ')
        : `${names.length} accounts`
    Alert.alert(
      list.length === 1 ? 'Delete account?' : `Delete ${list.length} accounts?`,
      `${preview} will be removed and cleared on past transactions. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteAccounts(list).then((next) => {
              setAccounts(next)
              exitSelectMode()
            })
          },
        },
      ],
    )
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Pressable
            onPress={onBack}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Back to customize"
          >
            <Ionicons name="chevron-back" size={22} color={colors.primary} />
            <Text style={styles.backText}>Customize</Text>
          </Pressable>
          {accounts && accounts.length > 0 ? (
            <Pressable
              onPress={() =>
                selecting ? exitSelectMode() : enterSelectMode()
              }
              style={styles.selectToggle}
              accessibilityRole="button"
              accessibilityLabel={
                selecting ? 'Cancel selection' : 'Select accounts'
              }
            >
              <Text style={styles.selectToggleText}>
                {selecting ? 'Cancel' : 'Select'}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.heading}>Accounts</Text>
        <Text style={styles.subheading}>
          Banks, cards, wallets, and cash. Create, edit, or delete. Long-press
          to multi-select.
        </Text>
      </View>

      <FlatList
        data={accounts ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={
          accounts && accounts.length === 0 ? styles.listEmpty : styles.list
        }
        ListEmptyComponent={
          accounts === null ? null : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No accounts yet</Text>
              <Text style={styles.emptyBody}>
                Add a bank, card, wallet, or cash account.
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          const isOn = selected.has(item.id)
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
              accessibilityLabel={item.name}
              accessibilityHint={
                selecting ? undefined : 'Opens the account editor'
              }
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
                    accessibilityLabel={`Delete ${item.name}`}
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

      <View style={styles.footer}>
        {selecting ? (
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
        ) : (
          <TourAnchor id="accounts-add">
          <Pressable
            onPress={() => navigation.navigate('AccountEditor', { kind: 'create' })}
            style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}
          >
            <Ionicons name="add" size={22} color={colors.onPrimary} />
            <Text style={styles.addBtnText}>New account</Text>
          </Pressable>
          </TourAnchor>
        )}
      </View>
    </SafeAreaView>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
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
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: touchMin - 8,
    marginLeft: -space.sm,
    paddingRight: space.sm,
  },
  backText: {
    fontSize: font.body,
    color: colors.primary,
    fontWeight: '600',
  },
  selectToggle: {
    minHeight: touchMin - 8,
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  selectToggleText: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.primary,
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
    minHeight: touchMin + 8,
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
    opacity: 0.92,
  },
  rowCopy: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.text,
  },
  rowMeta: {
    fontSize: font.small,
    color: colors.textMuted,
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
  addBtn: {
    minHeight: touchMin + 4,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  addBtnText: {
    color: colors.onPrimary,
    fontSize: font.body,
    fontWeight: '700',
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
