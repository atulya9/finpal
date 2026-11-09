import { useCallback, useMemo, useState } from 'react'
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type TextLayoutEvent,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AccountIcon } from './AccountIcon'
import { formatPaiseAsInr, formatTxnAccount, formatWhenRelative, NO_ACCOUNT_LABEL } from '../format'
import { font, opacity, radius, space, touchMin, type ThemeColors } from '../theme'
import { useTheme } from '../ThemeContext'
import type { ManualTransaction } from '../types'
import { purposeOf } from '../txnKind'
import { fitLabelChips, rowLabelChips, rowLabelsA11y } from '../rowLabels'
import { labelChipBox, labelChipTextStyle } from '../labelChipStyle'
import { useLabelChipWidths } from '../useLabelChipWidths'
import { useIsRecurringRow } from '../recurringRows'

/** Narrowest the title gets before labels fold into +N or truncate. */
const TITLE_MIN_WIDTH = 72
/** Space between the title and chips on the title line. */
const TITLE_LINE_GAP = space.xs
/** Last measured title line. Rows share it, so only the first one starts unmeasured. */
let lastTitleLineWidth = 0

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
  const { fontScale } = useWindowDimensions()
  const styles = rowStyles(colors)
  const title = activityTitle(item)
  const mark = activityMark(item)
  const recurring = useIsRecurringRow(item.id)
  const [lineWidth, setLineWidth] = useState(lastTitleLineWidth)
  const onTitleLineLayout = useCallback((e: LayoutChangeEvent) => {
    const width = Math.floor(e.nativeEvent.layout.width)
    if (!(width > 0)) return
    lastTitleLineWidth = width
    setLineWidth((prev) => (prev === width ? prev : width))
  }, [])
  // Natural width only matters under the minimum. The visible title is clipped by the
  // chips, so a hidden copy across the whole line reports it.
  const [titleMeasure, setTitleMeasure] = useState<{
    title: string
    scale: number
    width: number
  } | null>(null)
  const titleNatural =
    titleMeasure && titleMeasure.title === title && titleMeasure.scale === fontScale
      ? titleMeasure.width
      : undefined
  const onTitleTextLayout = useCallback(
    (e: TextLayoutEvent) => {
      const lines = e.nativeEvent.lines
      const line = lines[0]
      if (!line || lines.length !== 1 || line.text !== title || !(line.width > 0)) return
      const width = Math.ceil(line.width)
      // A line that fills the probe was clipped to it. At or over the minimum the reserve
      // doesn't change, so drop the measurement either way.
      const clipped = width >= TITLE_MIN_WIDTH || (lineWidth > 0 && width >= lineWidth - 1)
      setTitleMeasure((prev) => {
        if (clipped) return prev && prev.title === title && prev.scale === fontScale ? null : prev
        return prev && prev.title === title && prev.scale === fontScale && prev.width === width
          ? prev
          : { title, scale: fontScale, width }
      })
    },
    [fontScale, lineWidth, title],
  )
  const measured = useLabelChipWidths(item.labels)
  // Fitted once the line and chip widths are known. The character rule is only
  // for the first row, before any title line has been measured, or before the
  // first chip widths for this label set arrive.
  const chips = useMemo(() => {
    if (measured && lineWidth > 0) {
      const fit = fitLabelChips({
        available: lineWidth,
        titleMin: TITLE_MIN_WIDTH,
        titleNatural,
        gap: TITLE_LINE_GAP,
        chipWidths: measured.chipWidths,
        moreWidth: measured.moreWidth,
        pending: measured.pending,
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
  }, [measured, lineWidth, item.labels, title.length, titleNatural])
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
  const showAccount = Boolean(
    item.accountId || item.accountName || item.accountLast4 || item.counterpartyAccountId,
  )
  // A transfer shows its direction: [from] 5544 → [to] 6321. An unset side reads
  // "No account" without a mark, so the one account set never looks like both ends.
  const transferRoute =
    purpose === 'transfer' && (fromCaption || toCaption)
      ? {
          from: fromCaption ?? NO_ACCOUNT_LABEL,
          to: toCaption ?? NO_ACCOUNT_LABEL,
          fromMark: fromCaption
            ? { iconKey: item.accountIconKey, type: item.accountType, name: item.accountName }
            : null,
          toMark: toCaption
            ? {
                iconKey: item.counterpartyAccountIconKey,
                type: item.counterpartyAccountType,
                name: item.counterpartyAccountName,
              }
            : null,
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
        (recurring ? ', recurring bill' : '') +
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
          <View
            pointerEvents="none"
            collapsable={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.titleProbe}
          >
            <Text style={styles.titleProbeText} onTextLayout={onTitleTextLayout} numberOfLines={1}>
              {title}
            </Text>
          </View>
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
          {/* The title shrinks first, down to its natural width or the minimum. Chips keep
              their full width; trailing labels fold into +N. The first chip truncates only
              when that cap is still at least as wide as +N. */}
          {chips.shown.map((name, index) => (
            <View
              key={`${index}|${name}`}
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
          {recurring ? (
            <Ionicons
              name="repeat"
              size={14}
              color={colors.textMuted}
              style={styles.rowMetaRepeat}
              accessibilityElementsHidden
            />
          ) : null}
          {held ? <Text style={[styles.rowMetaText, styles.rowMetaFixed]}>Review · </Text> : null}
          {showAccount ? (
            <>
              {transferRoute ? (
                <>
                  {transferRoute.fromMark ? (
                    <AccountIcon
                      iconKey={transferRoute.fromMark.iconKey}
                      type={transferRoute.fromMark.type ?? 'other'}
                      name={transferRoute.fromMark.name}
                      size={16}
                    />
                  ) : null}
                  <View style={styles.rowMetaAccount}>
                    <Text style={styles.rowMetaText} numberOfLines={1} ellipsizeMode="tail">
                      {transferRoute.fromMark ? ' ' : ''}
                      {transferRoute.from}
                    </Text>
                  </View>
                  <Text style={[styles.rowMetaText, styles.rowMetaFixed]}> → </Text>
                  {transferRoute.toMark ? (
                    <AccountIcon
                      iconKey={transferRoute.toMark.iconKey}
                      type={transferRoute.toMark.type ?? 'other'}
                      name={transferRoute.toMark.name}
                      size={16}
                    />
                  ) : null}
                  <View style={styles.rowMetaAccount}>
                    <Text style={styles.rowMetaText} numberOfLines={1} ellipsizeMode="tail">
                      {transferRoute.toMark ? ' ' : ''}
                      {transferRoute.to}
                    </Text>
                  </View>
                </>
              ) : (
                <>
                  <AccountIcon
                    iconKey={accountMark.iconKey}
                    type={accountMark.type ?? 'other'}
                    name={accountMark.name}
                    size={16}
                  />
                  {fromCaption ? (
                    <View style={styles.rowMetaAccount}>
                      <Text style={styles.rowMetaText} numberOfLines={1} ellipsizeMode="tail">
                        {' '}
                        {fromCaption}
                      </Text>
                    </View>
                  ) : null}
                </>
              )}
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
    // Stretches to the title line, out of flow, so a short title can report its own width.
    titleProbe: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      opacity: 0,
    },
    titleProbeText: {
      fontSize: font.body,
      fontWeight: '600',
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
    rowMetaRepeat: { marginRight: space.xs },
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
