import { useCallback, useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AccountIcon } from './AccountIcon'
import {
  formatAccountRoute,
  formatPaiseAsInr,
  formatTxnAccount,
  formatWhenRelative,
} from '../format'
import { font, opacity, radius, space, touchMin, type ThemeColors } from '../theme'
import { useTheme } from '../ThemeContext'
import type { ManualTransaction } from '../types'
import { purposeOf } from '../txnKind'
import { fitLabelChips, rowLabelChips, rowLabelsA11y } from '../rowLabels'
import { labelChipBox, labelChipTextStyle } from '../labelChipStyle'
import { useLabelChipWidths } from '../useLabelChipWidths'

/** Narrowest the title gets before labels fold into +N or truncate. */
const TITLE_MIN_WIDTH = 72
/** Space between the title and chips on the title line. */
const TITLE_LINE_GAP = space.xs

type Props = {
  item: ManualTransaction
  selecting: boolean
  selected: boolean
  onPress: () => void
  onLongPress: () => void
  /** First row in its list: draws the divider above it too. */
  first?: boolean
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
  first = false,
}: Props) {
  const { colors } = useTheme()
  const styles = rowStyles(colors)
  const title = activityTitle(item)
  const mark = activityMark(item)
  const [lineWidth, setLineWidth] = useState(0)
  const onTitleLineLayout = useCallback((e: LayoutChangeEvent) => {
    const width = Math.floor(e.nativeEvent.layout.width)
    setLineWidth((prev) => (prev === width ? prev : width))
  }, [])
  const measured = useLabelChipWidths(item.labels)
  // Widths fit the chips once measured; until then (first frame) count characters.
  const chips = useMemo(() => {
    if (measured && lineWidth > 0) {
      const fit = fitLabelChips({
        available: lineWidth,
        titleMin: TITLE_MIN_WIDTH,
        gap: TITLE_LINE_GAP,
        chipWidths: measured.chipWidths,
        moreWidth: measured.moreWidth,
      })
      return {
        shown: item.labels.slice(0, fit.shown),
        hidden: fit.hidden,
        firstMaxWidth: fit.firstMaxWidth,
        measured: true,
      }
    }
    return {
      ...rowLabelChips(item.labels, title.length),
      firstMaxWidth: undefined,
      measured: false,
    }
  }, [measured, lineWidth, item.labels, title.length])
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
    purpose === 'transfer' ? formatAccountRoute(fromCaption, toCaption) : fromCaption
  const showAccount = Boolean(
    item.accountId || item.accountName || item.accountLast4 || item.counterpartyAccountId,
  )
  // A transfer between two known accounts shows both marks: [from] 5544 → [to] 6321.
  const transferRoute =
    purpose === 'transfer' &&
    item.accountId &&
    item.counterpartyAccountId &&
    fromCaption &&
    toCaption
      ? {
          from: fromCaption,
          to: toCaption,
          toMark: {
            iconKey: item.counterpartyAccountIconKey,
            type: item.counterpartyAccountType,
            name: item.counterpartyAccountName,
          },
        }
      : null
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
        first && styles.rowFirst,
        quiet && styles.rowIgnored,
        pressed && styles.rowPressed,
      ]}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked: selected } : undefined}
      accessibilityLabel={
        (item.ignored ? `${title}, ignored` : held ? `${title}, needs review` : title) +
        rowLabelsA11y(item.labels)
      }
      accessibilityHint={selecting ? undefined : 'Opens the transaction. Hold to select.'}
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
        <View style={styles.rowTitleLine} onLayout={onTitleLineLayout}>
          <Text
            style={[
              styles.rowTitle,
              !chips.measured && styles.rowTitleMin,
              quiet && styles.rowTitleIgnored,
            ]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {title}
          </Text>
          {/* The title shrinks first, to a minimum. Chips keep their full width; trailing labels
              fold into +N, and only a lone first chip that still won't fit ellipsizes. */}
          {chips.shown.map((name, index) => (
            <View
              key={name}
              style={[
                styles.rowLabelChip,
                chips.measured ? styles.rowLabelChipFixed : styles.rowLabelChipFlex,
                index === 0 &&
                  chips.firstMaxWidth !== undefined && { maxWidth: chips.firstMaxWidth },
                quiet && styles.rowLabelChipQuiet,
              ]}
            >
              <Text style={styles.rowLabelChipText} numberOfLines={1} ellipsizeMode="tail">
                {name}
              </Text>
            </View>
          ))}
          {chips.hidden > 0 ? (
            <View
              style={[styles.rowLabelChip, styles.rowLabelMore, quiet && styles.rowLabelChipQuiet]}
            >
              <Text style={styles.rowLabelChipText} numberOfLines={1}>
                +{chips.hidden}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={styles.rowMeta}>
          {held ? <Text style={[styles.rowMetaText, styles.rowMetaFixed]}>Review · </Text> : null}
          {showAccount ? (
            <>
              <AccountIcon
                iconKey={accountMark.iconKey}
                type={accountMark.type ?? 'other'}
                name={accountMark.name}
                size={16}
              />
              {transferRoute ? (
                <>
                  <View style={styles.rowMetaAccount}>
                    <Text style={styles.rowMetaText} numberOfLines={1} ellipsizeMode="tail">
                      {' '}
                      {transferRoute.from}
                    </Text>
                  </View>
                  <Text style={[styles.rowMetaText, styles.rowMetaFixed]}> → </Text>
                  <AccountIcon
                    iconKey={transferRoute.toMark.iconKey}
                    type={transferRoute.toMark.type ?? 'other'}
                    name={transferRoute.toMark.name}
                    size={16}
                  />
                  <View style={styles.rowMetaAccount}>
                    <Text style={styles.rowMetaText} numberOfLines={1} ellipsizeMode="tail">
                      {' '}
                      {transferRoute.to}
                    </Text>
                  </View>
                </>
              ) : accountCaption ? (
                <View style={styles.rowMetaAccount}>
                  <Text style={styles.rowMetaText} numberOfLines={1} ellipsizeMode="tail">
                    {' '}
                    {accountCaption}
                  </Text>
                </View>
              ) : null}
              <Text style={[styles.rowMetaText, styles.rowMetaFixed]}> · </Text>
            </>
          ) : null}
          {/* The time gives way first, so the account stays readable. */}
          <Text
            style={[styles.rowMetaText, styles.rowMetaTime]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {formatWhenRelative(item.createdAt)}
          </Text>
        </View>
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
          item.ignored && styles.amountStruck,
        ]}
      >
        {amountPrefix(item)}
        {formatPaiseAsInr(item.amountPaise)}
      </Text>
      {selecting ? (
        <View style={[styles.checkbox, selected && styles.checkboxOn]}>
          {selected ? <Ionicons name="checkmark" size={16} color={colors.onPrimary} /> : null}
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
      minHeight: touchMin + space.sm,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      backgroundColor: colors.background,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: space.sm,
    },
    rowFirst: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    rowPressed: {
      opacity: opacity.pressed,
    },
    rowIgnored: {
      backgroundColor: colors.surfaceMuted,
    },
    amountIgnored: {
      color: colors.textMuted,
    },
    /** Struck through: an ignored row is left out of every total. */
    amountStruck: {
      textDecorationLine: 'line-through',
    },
    rowEmoji: {
      width: 32,
      height: 28,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowEmojiText: {
      fontSize: font.title,
      lineHeight: 28,
    },
    rowMain: {
      flex: 1,
      minWidth: 0,
      marginRight: space.sm,
    },
    rowTitleLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: TITLE_LINE_GAP,
      minWidth: 0,
    },
    rowTitle: {
      flexShrink: 1,
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    // Measured chips already leave TITLE_MIN_WIDTH free, so a short title keeps its
    // natural width; only the character-count fallback needs the floor.
    rowTitleMin: {
      minWidth: TITLE_MIN_WIDTH,
    },
    rowTitleIgnored: {
      color: colors.textMuted,
    },
    rowMeta: {
      marginTop: space.xxs,
      flexDirection: 'row',
      alignItems: 'center',
      minWidth: 0,
    },
    rowMetaAccount: {
      // Keeps its width while the time truncates; only a very long name is cut.
      flexShrink: 0,
      maxWidth: '70%',
      overflow: 'hidden',
    },
    rowMetaTime: {
      flexShrink: 1,
      minWidth: 0,
    },

    rowMetaText: {
      fontSize: font.caption,
      color: colors.textMuted,
    },
    rowMetaFixed: {
      flexShrink: 0,
    },
    // Small enough to sit on the title line without growing it.
    rowLabelChip: {
      ...labelChipBox,
      borderRadius: radius.sm,
      borderColor: colors.border,
      backgroundColor: colors.background,
    },
    // Measured: the chip is exactly as wide as its label.
    rowLabelChipFixed: { flexShrink: 0 },
    // First frame, before widths are known: chips may shrink.
    rowLabelChipFlex: { flexShrink: 1, minWidth: 0, maxWidth: 96 },
    rowLabelMore: { flexShrink: 0 },
    rowLabelChipQuiet: {
      backgroundColor: 'transparent',
      opacity: 0.8,
    },
    rowLabelChipText: {
      ...labelChipTextStyle,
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
