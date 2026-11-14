import { useMemo, type ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { PieChart } from 'react-native-gifted-charts'
import {
  breakdownBy,
  cardLoadWindow,
  cardWindow,
  cashFlow,
  monthTrend,
  rowsForCard,
  spendBreakdown,
  trendBuckets,
  trendMonths,
  type CardWindow,
} from '../activityCardData'
import {
  ACTIVITY_CARD_DEFS,
  CARD_PERIOD_LABELS,
  type ActivityCard,
  type ActivityCardPeriod,
} from '../activityCards'
import { activityTotals } from '../activityTotals'
import { categoryColor, toChartValue } from '../chartScale'
import type { SavedFilterRecord } from '../db/savedFilters'
import type { Filter } from '../filter'
import { listMatchesNothing, missingListRefsNote, type ListCatalogs } from '../savedLists'
import { formatActivityNet, formatPaiseAsInr, formatPaiseCompact } from '../format'
import { font, opacity, radius, space, touchMin, type ThemeColors } from '../theme'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { monthBucket } from '../monthSummary'
import type { ManualTransaction } from '../types'
import { useAccountBalanceRows, useLedgerRows } from '../useCardData'
import { AccountIcon } from './AccountIcon'

/** Accounts a balances card lists before it says how many more there are. */
const BALANCE_ROWS = 4
const DONUT_RADIUS = 46
const DONUT_INNER = 30
const TREND_HEIGHT = 72
const MIN_BAR = 3

export const DATA_CARD_TYPES = ['cashFlow', 'breakdown', 'trend', 'balances', 'list'] as const

export function isDataCard(card: ActivityCard): boolean {
  return (DATA_CARD_TYPES as readonly string[]).includes(card.type)
}

type Props = {
  card: ActivityCard
  /** The range Activity (or this neighbour month) shows. */
  screen: CardWindow
  /** That range's rows after Activity's filters and search. Null while they load. */
  shown: readonly ManualTransaction[] | null
  lists: readonly SavedFilterRecord[]
  /** Categories, labels and accounts, to tell a list that now matches nothing. Null while loading. */
  listCatalogs: ListCatalogs | null
  /** Activity's filter (its date is ignored), for a card with no list that reads its own window. */
  screenFilter: Filter
  refreshKey: number
  /** A saved-list card was tapped. Missing in the non-interactive preview. */
  onOpenList?: (list: SavedFilterRecord, period: ActivityCardPeriod) => void
}

/**
 * One of Activity's data cards (#115): net cash flow, spend breakdown, month
 * trend, account balances or a saved list. With no list and no period of its
 * own a card describes exactly the rows Activity shows; otherwise it reads its
 * own window from the ledger, narrowed by its list or else by Activity's
 * filters (not search, budgets or a bill's payments). Each keeps its height while loading, so a month
 * sliding in does not jump.
 */
export function ActivityDataCard({
  card,
  screen,
  shown,
  lists,
  listCatalogs,
  screenFilter,
  refreshKey,
  onOpenList,
}: Props) {
  const { styles } = useThemedStyles(makeStyles)
  const def = ACTIVITY_CARD_DEFS[card.type]
  const list = card.savedFilterId
    ? (lists.find((item) => item.id === card.savedFilterId) ?? null)
    : null
  const followsScreen = card.period === 'screen' && !list && card.type !== 'trend'
  // Periods and trends read the clock: a new month must move the window.
  const thisMonth = monthBucket(new Date()).key
  const loadWindow = useMemo(
    () => (thisMonth ? cardLoadWindow(card, screen) : null),
    [card, screen, thisMonth],
  )
  const loaded = useLedgerRows(followsScreen ? null : loadWindow, refreshKey)
  const rows = useMemo(() => {
    if (!loadWindow) return null
    if (followsScreen) return shown
    return loaded ? rowsForCard(loaded, loadWindow, list?.filter ?? screenFilter) : null
  }, [followsScreen, list, loadWindow, loaded, screenFilter, shown])
  const balances = useAccountBalanceRows(card.type === 'balances', refreshKey)

  const captionParts: string[] = []
  if (list && card.type !== 'list') captionParts.push(list.name)
  if (def.takesPeriod && card.period !== 'screen')
    captionParts.push(CARD_PERIOD_LABELS[card.period])
  const caption = captionParts.join(' · ')

  // A list whose category, label or account was deleted would read as ₹0: say why instead.
  const deadNote =
    list && listCatalogs && listMatchesNothing(list.filter, listCatalogs)
      ? missingListRefsNote(list.filter, listCatalogs)
      : null
  if (list && deadNote) {
    return (
      <Frame title={card.type === 'list' ? list.name : def.title} caption={caption}>
        <Text
          style={styles.muted}
        >{`${deadNote}. Pick another list in Customize → Activity cards.`}</Text>
      </Frame>
    )
  }

  if (card.type === 'list') {
    if (!list) {
      return (
        <Frame title={def.title} caption="">
          <Text style={styles.muted}>Pick a list for this card in Customize → Activity cards.</Text>
        </Frame>
      )
    }
    const totals = rows ? activityTotals(rows) : null
    const count = rows ? rows.filter((row) => row.confirmed !== false && !row.ignored).length : 0
    const body = (
      <View style={styles.listRow}>
        <View style={styles.listCopy}>
          <Text style={styles.listName} numberOfLines={1}>
            {list.name}
          </Text>
          <Text style={styles.muted} numberOfLines={1}>
            {totals
              ? `${count} transaction${count === 1 ? '' : 's'}${caption ? ` · ${caption}` : ''}`
              : ' '}
          </Text>
        </View>
        <Text
          style={[
            styles.listAmount,
            totals && totals.net > 0
              ? styles.credit
              : totals && totals.net < 0
                ? styles.debit
                : null,
          ]}
        >
          {totals ? formatActivityNet(totals.net) : ' '}
        </Text>
        {onOpenList ? <Text style={styles.chevron}>›</Text> : <View style={styles.chevronGap} />}
      </View>
    )
    return (
      <View style={styles.block}>
        {onOpenList ? (
          <Pressable
            onPress={() => onOpenList(list, card.period)}
            style={({ pressed }) => pressed && styles.pressed}
            accessibilityRole="button"
            accessibilityLabel={`Open ${list.name}`}
          >
            {body}
          </Pressable>
        ) : (
          body
        )}
      </View>
    )
  }

  if (card.type === 'cashFlow') {
    const flow = rows ? cashFlow(rows) : null
    return (
      <Frame title={def.title} caption={caption}>
        <View
          style={styles.flow}
          accessible
          accessibilityLabel={
            flow
              ? `Net ${formatActivityNet(flow.net)}, in ${formatPaiseAsInr(flow.income)}, out ${formatPaiseAsInr(flow.spend)}`
              : def.title
          }
        >
          <FlowBar label="In" share={flow?.incomeShare ?? 0} tone="credit" value={flow?.income} />
          <FlowBar label="Out" share={flow?.spendShare ?? 0} tone="debit" value={flow?.spend} />
          <Text
            style={[
              styles.flowNet,
              flow && flow.net > 0 ? styles.credit : flow && flow.net < 0 ? styles.debit : null,
            ]}
          >
            {flow ? `Net ${formatActivityNet(flow.net)}` : ' '}
          </Text>
        </View>
      </Frame>
    )
  }

  if (card.type === 'breakdown') {
    return (
      <Frame title={`Spend by ${breakdownBy(card)}`} caption={caption}>
        <Breakdown card={card} rows={rows} />
      </Frame>
    )
  }

  if (card.type === 'trend') {
    return (
      <Frame title={def.title} caption={caption}>
        <Trend card={card} rows={rows} screen={screen} thisMonth={thisMonth} />
      </Frame>
    )
  }

  // balances
  const listed = (balances ?? []).filter((row) => row.balance?.balancePaise != null)
  const top = listed.slice(0, BALANCE_ROWS)
  const more = listed.length - top.length
  return (
    <Frame title={def.title} caption="">
      {balances !== null && listed.length === 0 ? (
        <Text style={styles.muted}>
          Set an account balance in Customize → Accounts to see it here.
        </Text>
      ) : (
        <View style={styles.balances}>
          {top.map(({ account, balance }) => (
            <View key={account.id} style={styles.balanceRow}>
              <AccountIcon
                iconKey={account.icon_key}
                emoji={account.emoji}
                type={account.type}
                name={account.name}
                size={22}
              />
              <Text style={styles.balanceName} numberOfLines={1}>
                {account.name}
              </Text>
              <Text
                style={[
                  styles.balanceAmount,
                  balance!.owed || balance!.balancePaise! < 0 ? styles.debit : null,
                ]}
              >
                {formatPaiseAsInr(balance!.balancePaise!)}
                {balance!.owed ? ' owed' : ''}
              </Text>
            </View>
          ))}
          {more > 0 ? (
            <Text style={styles.muted}>+ {more} more in Customize → Accounts</Text>
          ) : null}
        </View>
      )}
    </Frame>
  )
}

function Frame({
  title,
  caption,
  children,
}: {
  title: string
  caption: string
  children: ReactNode
}) {
  const { styles } = useThemedStyles(makeStyles)
  return (
    <View style={styles.block}>
      <View style={styles.head}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {caption ? (
          <Text style={styles.caption} numberOfLines={1}>
            {caption}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  )
}

function FlowBar({
  label,
  share,
  tone,
  value,
}: {
  label: string
  share: number
  tone: 'credit' | 'debit'
  value: number | undefined
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  return (
    <View style={styles.flowRow}>
      <Text style={styles.flowLabel}>{label}</Text>
      <View style={styles.flowTrack}>
        <View
          style={[
            styles.flowFill,
            {
              width: `${Math.round(share * 100)}%`,
              minWidth: value ? MIN_BAR : 0,
              backgroundColor: tone === 'credit' ? colors.credit : colors.debit,
            },
          ]}
        />
      </View>
      <Text style={styles.flowValue}>{value === undefined ? ' ' : formatPaiseCompact(value)}</Text>
    </View>
  )
}

function Breakdown({
  card,
  rows,
}: {
  card: ActivityCard
  rows: readonly ManualTransaction[] | null
}) {
  const { scheme } = useTheme()
  const { colors, styles } = useThemedStyles(makeStyles)
  const parts = useMemo(() => (rows ? spendBreakdown(rows, breakdownBy(card)) : []), [card, rows])
  const colored = parts.map((part, index) => ({
    part,
    color: categoryColor(index, part.unknown, scheme),
  }))
  // From the rows, not the parts: a row with two labels sits in two parts.
  const total = rows ? activityTotals(rows).spend : 0
  return (
    <View style={styles.breakdown}>
      <View style={styles.donut}>
        {colored.length > 0 ? (
          <PieChart
            data={colored.map(({ part, color }) => ({
              value: toChartValue(part.spendPaise),
              color,
            }))}
            donut
            radius={DONUT_RADIUS}
            innerRadius={DONUT_INNER}
            backgroundColor={colors.background}
            innerCircleColor={colors.background}
            centerLabelComponent={() => (
              <Text style={styles.donutValue}>{formatPaiseCompact(total)}</Text>
            )}
          />
        ) : (
          <View style={styles.donutEmpty} />
        )}
      </View>
      <View style={styles.legend}>
        {rows !== null && colored.length === 0 ? (
          <Text style={styles.muted}>No spend in this period.</Text>
        ) : null}
        {colored.map(({ part, color }) => (
          <View key={`${part.unknown ? '?' : ''}${part.name}`} style={styles.legendRow}>
            <View style={[styles.swatch, { backgroundColor: color }]} />
            <Text style={styles.legendName} numberOfLines={1}>
              {part.name}
            </Text>
            <Text style={styles.legendValue}>{formatPaiseCompact(part.spendPaise)}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

function Trend({
  card,
  rows,
  screen,
  thisMonth,
}: {
  card: ActivityCard
  rows: readonly ManualTransaction[] | null
  screen: CardWindow
  /** `YYYY-MM` now, so the buckets move when the month does. */
  thisMonth: string
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const points = useMemo(() => {
    const buckets = trendBuckets(cardWindow(card.period, screen), trendMonths(card))
    return thisMonth ? monthTrend(rows ?? [], buckets) : []
  }, [card, rows, screen, thisMonth])
  const top = Math.max(1, ...points.map((point) => point.spendPaise))
  const compactLabels = points.length > 6
  return (
    <View
      style={styles.trend}
      accessible
      accessibilityLabel={points
        .map((point) => `${point.label} ${formatPaiseCompact(point.spendPaise)}`)
        .join(', ')}
    >
      {points.map((point, index) => {
        const last = index === points.length - 1
        const height =
          point.spendPaise > 0
            ? Math.max(MIN_BAR, Math.round((point.spendPaise / top) * TREND_HEIGHT))
            : 1
        return (
          <View key={point.key} style={styles.trendCol}>
            <Text style={styles.trendValue} numberOfLines={1}>
              {compactLabels && !last ? ' ' : rows ? formatPaiseCompact(point.spendPaise) : ' '}
            </Text>
            <View style={styles.trendTrack}>
              <View
                style={[
                  styles.trendBar,
                  { height, backgroundColor: last ? colors.debit : colors.debitMutedBorder },
                ]}
              />
            </View>
            <Text style={styles.trendLabel} numberOfLines={1}>
              {compactLabels ? point.label.slice(0, 1) : point.label}
            </Text>
          </View>
        )
      })}
    </View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    block: {
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      gap: space.sm,
    },
    head: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: space.sm,
    },
    title: {
      flexShrink: 1,
      fontSize: font.small,
      fontWeight: '700',
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    caption: {
      flexShrink: 1,
      fontSize: font.caption,
      color: colors.textMuted,
    },
    muted: {
      fontSize: font.small,
      color: colors.textMuted,
      lineHeight: 18,
    },
    credit: { color: colors.credit },
    debit: { color: colors.debit },
    pressed: { opacity: opacity.pressed },
    listRow: {
      minHeight: touchMin,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
    },
    listCopy: {
      flex: 1,
      minWidth: 0,
      gap: space.xxs,
    },
    listName: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    listAmount: {
      fontSize: font.body,
      fontWeight: '700',
      color: colors.text,
    },
    chevron: {
      width: space.md,
      fontSize: font.label,
      color: colors.textMuted,
      textAlign: 'right',
    },
    chevronGap: {
      width: space.md,
    },
    flow: {
      gap: space.sm,
    },
    flowRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
    },
    flowLabel: {
      width: 28,
      fontSize: font.small,
      color: colors.textMuted,
    },
    flowTrack: {
      flex: 1,
      height: 8,
      borderRadius: radius.xs,
      backgroundColor: colors.surfaceMuted,
      overflow: 'hidden',
    },
    flowFill: {
      height: 8,
      borderRadius: radius.xs,
    },
    flowValue: {
      width: 64,
      fontSize: font.small,
      fontWeight: '600',
      color: colors.text,
      textAlign: 'right',
    },
    flowNet: {
      fontSize: font.body,
      fontWeight: '700',
      color: colors.text,
    },
    breakdown: {
      minHeight: DONUT_RADIUS * 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.lg,
    },
    donut: {
      width: DONUT_RADIUS * 2,
      height: DONUT_RADIUS * 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    donutEmpty: {
      width: DONUT_RADIUS * 2,
      height: DONUT_RADIUS * 2,
      borderRadius: DONUT_RADIUS, // design-exempt: circle, half of the donut's width
      borderWidth: DONUT_RADIUS - DONUT_INNER,
      borderColor: colors.surfaceMuted,
    },
    donutValue: {
      fontSize: font.caption,
      fontWeight: '700',
      color: colors.text,
    },
    legend: {
      flex: 1,
      minWidth: 0,
      gap: space.xs,
    },
    legendRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
    },
    swatch: {
      width: 8,
      height: 8,
      borderRadius: radius.xs / 2,
    },
    legendName: {
      flex: 1,
      minWidth: 0,
      fontSize: font.small,
      fontWeight: '600',
      color: colors.text,
    },
    legendValue: {
      fontSize: font.small,
      fontWeight: '700',
      color: colors.text,
    },
    trend: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: space.xs,
    },
    trendCol: {
      flex: 1,
      minWidth: 0,
      alignItems: 'center',
      gap: space.xxs,
    },
    trendValue: {
      fontSize: font.caption - 1,
      color: colors.textMuted,
    },
    trendTrack: {
      height: TREND_HEIGHT,
      alignSelf: 'stretch',
      justifyContent: 'flex-end',
      alignItems: 'center',
    },
    trendBar: {
      width: '70%',
      maxWidth: 36,
      borderRadius: radius.xs,
    },
    trendLabel: {
      fontSize: font.caption,
      color: colors.textMuted,
    },
    balances: {
      gap: space.sm,
    },
    balanceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
    },
    balanceName: {
      flex: 1,
      minWidth: 0,
      fontSize: font.body,
      color: colors.text,
    },
    balanceAmount: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
  })
}
