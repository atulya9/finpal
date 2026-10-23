import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AccountIcon } from './AccountIcon'
import {
  formatAccountRoute,
  formatPaiseAsInr,
  formatTxnAccount,
  formatWhenRelative,
} from '../format'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useTheme } from '../ThemeContext'
import type { ManualTransaction } from '../types'
import { purposeOf } from '../txnKind'

type Props = {
  item: ManualTransaction
  selecting: boolean
  selected: boolean
  onPress: () => void
  onLongPress: () => void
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

/** One Activity / month-detail row. The transaction already carries its labels. */
export function TransactionRow({
  item,
  selecting,
  selected,
  onPress,
  onLongPress,
}: Props) {
  const { colors } = useTheme()
  const styles = rowStyles(colors)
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
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={280}
      style={({ pressed }) => [
        styles.row,
        quiet && styles.rowIgnored,
        pressed && styles.rowPressed,
      ]}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked: selected } : undefined}
      accessibilityLabel={
        item.ignored ? `${title}, ignored` : held ? `${title}, needs review` : title
      }
      accessibilityHint={
        selecting ? undefined : 'Opens the transaction. Hold to select.'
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
          style={[styles.rowTitle, quiet && styles.rowTitleIgnored]}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {title}
        </Text>
        <View style={styles.rowMeta}>
          {item.ignored || held ? (
            <Text style={[styles.rowMetaText, styles.rowMetaFixed]}>
              {item.ignored ? 'Ignored · ' : 'Review · '}
            </Text>
          ) : null}
          {showAccount ? (
            <>
              <AccountIcon
                iconKey={accountMark.iconKey}
                type={accountMark.type ?? 'other'}
                name={accountMark.name}
                size={16}
              />
              {accountCaption ? (
                <View style={styles.rowMetaAccount}>
                  <Text
                    style={styles.rowMetaText}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {' '}{accountCaption}
                  </Text>
                </View>
              ) : null}
              <Text style={[styles.rowMetaText, styles.rowMetaFixed]}> · </Text>
            </>
          ) : null}
          <Text style={[styles.rowMetaText, styles.rowMetaFixed]} numberOfLines={1}>
            {formatWhenRelative(item.createdAt)}
          </Text>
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
      {selecting ? (
        <View style={[styles.checkbox, selected && styles.checkboxOn]}>
          {selected ? (
            <Ionicons name="checkmark" size={16} color={colors.onPrimary} />
          ) : null}
        </View>
      ) : null}
    </Pressable>
  )
}

// One StyleSheet per palette, shared by every row (not one per mounted row).
const stylesByColors = new WeakMap<ThemeColors, ReturnType<typeof makeStyles>>()
function rowStyles(colors: ThemeColors): ReturnType<typeof makeStyles> {
  let styles = stylesByColors.get(colors)
  if (!styles) {
    styles = makeStyles(colors)
    stylesByColors.set(colors, styles)
  }
  return styles
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    row: {
      minHeight: touchMin + 8,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      backgroundColor: colors.background,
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
    rowMetaAccount: {
      flexShrink: 1,
      minWidth: 0,
      overflow: 'hidden',
    },
    rowMetaText: {
      fontSize: font.caption,
      color: colors.textMuted,
    },
    rowMetaFixed: {
      flexShrink: 0,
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
    debit: { color: colors.debit },
    credit: { color: colors.credit },
    amountNeutral: { color: colors.text },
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
  })
}
