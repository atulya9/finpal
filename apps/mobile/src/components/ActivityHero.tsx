import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react'
import { StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated'
import type { ActivityTotals } from '../activityTotals'
import { formatActivityNet, formatPaiseCompact } from '../format'
import {
  HERO_ACTIONS_SHIFT,
  HERO_FADE_SHIFT,
  HERO_MONTH_ROW_HEIGHT,
  HERO_MONTH_SCALE,
  HERO_MONTH_SHIFT,
  HERO_NET_SCALE,
  HERO_PAST,
  HERO_PINNED,
  compactTotals,
  compactTotalsLabel,
  heroBar,
  heroCollapseRange,
  heroFadeStops,
  heroFlags,
  heroInputRange,
  heroNetShift,
  type HeroBar,
  type HeroFadeName,
} from '../heroCollapse'
import type { BudgetProgress } from '../storage'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { control, font, space, type ThemeColors } from '../theme'
import { BudgetProgressBar } from './BudgetProgressBar'

type AnimatedStyleProp = ComponentProps<typeof Animated.View>['style']

/** Keeps the net's box while totals are hidden, so the rows landing does not shift the list. */
const BLANK = ' '

/** Before the first layout. Collapse is a function of the offset, so this only matters off-screen. */
const EXPANDED_ESTIMATE = 148
const NET_HEIGHT_ESTIMATE = 48

/**
 * What the hero's animation reads. They are shared values written by the
 * scroll handler (UI thread) and by layout callbacks (once), so a scroll
 * frame never re-renders anything.
 */
export type HeroCollapse = {
  scrollY: SharedValue<number>
  /** Height of the whole hero when open. Measured. */
  expandedHeight: SharedValue<number>
  /** Height of the bar. Grows by a progress row when one budget is in view. */
  collapsedHeight: SharedValue<number>
  /** Box of the net amount inside the open hero. Measured. */
  netTop: SharedValue<number>
  netHeight: SharedValue<number>
  /** Height of the bar's second line, which grows with the system font size. */
  line2Height: SharedValue<number>
  /** The bar's geometry for the current font size and budget, for styles and touch handling. */
  bar: HeroBar
}

export function useHeroCollapse(initialOffset: number, withBudget: boolean): HeroCollapse {
  const { fontScale } = useWindowDimensions()
  const bar = useMemo(() => heroBar(fontScale, withBudget), [fontScale, withBudget])
  const scrollY = useSharedValue(initialOffset)
  const expandedHeight = useSharedValue(EXPANDED_ESTIMATE)
  const collapsedHeight = useSharedValue(bar.height)
  const line2Height = useSharedValue(bar.line2Height)
  const netTop = useSharedValue(HERO_MONTH_ROW_HEIGHT + space.sm)
  const netHeight = useSharedValue(NET_HEIGHT_ESTIMATE)
  useEffect(() => {
    collapsedHeight.value = bar.height
    line2Height.value = bar.line2Height
  }, [bar, collapsedHeight, line2Height])
  return useMemo(
    () => ({ scrollY, expandedHeight, collapsedHeight, netTop, netHeight, line2Height, bar }),
    [bar, collapsedHeight, expandedHeight, line2Height, netHeight, netTop, scrollY],
  )
}

function rangeOf(collapse: HeroCollapse): number {
  'worklet'
  return heroCollapseRange(collapse.expandedHeight.value, collapse.collapsedHeight.value)
}

function fadeOut(offset: number, range: number, name: HeroFadeName) {
  'worklet'
  const stops = heroFadeStops(range, name)
  return {
    opacity: interpolate(offset, stops, [1, 0], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(offset, stops, [0, -HERO_FADE_SHIFT], Extrapolation.CLAMP) },
    ],
  }
}

function fadeIn(offset: number, range: number, name: HeroFadeName) {
  'worklet'
  const stops = heroFadeStops(range, name)
  return {
    opacity: interpolate(offset, stops, [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(offset, stops, [HERO_FADE_SHIFT / 2, 0], Extrapolation.CLAMP) },
    ],
  }
}

type TotalsBlockProps = {
  totals: ActivityTotals | null
  caption: string | null
  netStyle?: AnimatedStyleProp
  subStyle?: AnimatedStyleProp
  captionStyle?: AnimatedStyleProp
  /** The sub line is hidden from screen readers once the compact figures replace it. */
  subHidden?: boolean
  /** Same for the caption: the filter icon in the bar says it from then on. */
  captionHidden?: boolean
  onNetLayout?: (event: LayoutChangeEvent) => void
}

/**
 * Net, income / spend words, and the line naming what narrows them. The hero
 * and the invisible spacer in the list both render this, so they are always
 * the same height.
 */
function TotalsBlock({
  totals,
  caption,
  netStyle,
  subStyle,
  captionStyle,
  subHidden = false,
  captionHidden = false,
  onNetLayout,
}: TotalsBlockProps) {
  const { styles } = useThemedStyles(makeStyles)
  const tone =
    totals && totals.net > 0 ? styles.credit : totals && totals.net < 0 ? styles.debit : null
  return (
    <>
      <Animated.View pointerEvents="none" onLayout={onNetLayout} style={[styles.netWrap, netStyle]}>
        <Text
          style={[styles.net, tone]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.55}
        >
          {totals ? formatActivityNet(totals.net) : BLANK}
        </Text>
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        accessibilityElementsHidden={subHidden}
        importantForAccessibility={subHidden ? 'no-hide-descendants' : 'auto'}
        style={[styles.subWrap, subStyle]}
      >
        <Text style={styles.sub}>
          {totals ? (
            <>
              <Text style={styles.credit}>{formatPaiseCompact(totals.income)} income</Text>
              {' · '}
              <Text style={styles.debit}>{formatPaiseCompact(totals.spend)} spend</Text>
              {totals.transferred > 0 ? (
                <Text style={styles.moved}>
                  {' · '}
                  {formatPaiseCompact(totals.transferred)} moved
                </Text>
              ) : null}
            </>
          ) : (
            BLANK
          )}
        </Text>
      </Animated.View>
      {caption ? (
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden={captionHidden}
          importantForAccessibility={captionHidden ? 'no-hide-descendants' : 'auto'}
          style={[styles.captionWrap, captionStyle]}
        >
          <Text style={styles.caption} numberOfLines={1}>
            {caption}
          </Text>
        </Animated.View>
      ) : null}
    </>
  )
}

type SpacerProps = {
  totals: ActivityTotals | null
  caption: string | null
}

/**
 * First thing in the list header: an invisible copy of the open hero, so the
 * rows start under it. The real hero is an overlay that shrinks as this scrolls.
 */
export function HeroSpacer({ totals, caption }: SpacerProps) {
  const { styles } = useThemedStyles(makeStyles)
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.spacer}
    >
      <View style={styles.monthRow} />
      <TotalsBlock totals={totals} caption={caption} subHidden captionHidden />
    </View>
  )
}

export type ActivityHeroProps = {
  collapse: HeroCollapse
  /** Previous / month / next, or the plain period label. */
  lead: ReactNode
  /** Fades out as the hero collapses. */
  historyAction: ReactNode
  /** Stays put: it is the only way out of selecting on iOS. */
  cancelAction?: ReactNode
  /** Null while the rows load. */
  totals: ActivityTotals | null
  /** What narrows the totals (search or filters), or null. */
  caption: string | null
  /** The budget whose progress stays in view: the one Activity is filtered to, or a pinned budgets card's first. */
  budget: BudgetProgress | null
  /**
   * False when the totals card is not pinned (#115): the hero scrolls away
   * with the list instead of shrinking into a bar. Defaults to true.
   */
  pinned?: boolean
}

/** Activity's month row and totals: a bar that stays in view, or a block that scrolls away. */
export function ActivityHero(props: ActivityHeroProps) {
  return props.pinned === false ? <ScrollingHero {...props} /> : <PinnedHero {...props} />
}

/** Height of the bar an unpinned hero leaves behind for a pinned budget. */
export function budgetBarHeight(bar: HeroBar): number {
  return space.sm + bar.budgetHeight + space.sm
}

/**
 * The unpinned hero. It rides the list's scroll offset one for one, so it
 * leaves with the rows. If a budget is pinned, a slim bar with its progress
 * fades in at the top as the hero goes.
 */
function ScrollingHero({
  collapse,
  lead,
  historyAction,
  cancelAction,
  totals,
  caption,
  budget,
}: ActivityHeroProps) {
  const { styles } = useThemedStyles(makeStyles)
  const [barShown, setBarShown] = useState(false)
  // Scrolled fully off the top: screen readers should skip it like the eye does.
  const [offScreen, setOffScreen] = useState(false)
  const barHeight = budgetBarHeight(collapse.bar)
  const withBar = budget !== null

  useAnimatedReaction(
    () =>
      collapse.expandedHeight.value > 0 && collapse.scrollY.value >= collapse.expandedHeight.value,
    (next, prev) => {
      if (next !== prev) runOnJS(setOffScreen)(next)
    },
    [],
  )

  useAnimatedReaction(
    () => withBar && collapse.scrollY.value >= collapse.expandedHeight.value - barHeight,
    (next, prev) => {
      if (next !== prev) runOnJS(setBarShown)(next)
    },
    [withBar, barHeight],
  )
  const rootStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -collapse.scrollY.value }],
  }))
  const barStyle = useAnimatedStyle(() => {
    const end = Math.max(barHeight, collapse.expandedHeight.value)
    return {
      opacity: interpolate(
        collapse.scrollY.value,
        [end - barHeight, end],
        [0, 1],
        Extrapolation.CLAMP,
      ),
    }
  })
  const onContentLayout = (event: LayoutChangeEvent) => {
    collapse.expandedHeight.value = event.nativeEvent.layout.height
  }
  const onNetLayout = (event: LayoutChangeEvent) => {
    collapse.netTop.value = event.nativeEvent.layout.y
    collapse.netHeight.value = event.nativeEvent.layout.height
  }

  return (
    <>
      <Animated.View
        pointerEvents="box-none"
        style={[styles.root, rootStyle]}
        accessibilityElementsHidden={offScreen}
        importantForAccessibility={offScreen ? 'no-hide-descendants' : 'auto'}
      >
        <View pointerEvents="box-none" onLayout={onContentLayout}>
          <View pointerEvents="box-none" style={styles.monthRow}>
            <View pointerEvents="box-none" style={styles.monthInner}>
              {lead}
            </View>
            <View pointerEvents="box-none" style={styles.monthActions}>
              {historyAction}
              {cancelAction}
            </View>
          </View>
          <TotalsBlock totals={totals} caption={caption} onNetLayout={onNetLayout} />
        </View>
      </Animated.View>
      {budget ? (
        <Animated.View
          // Rows scroll under the bar once it shows. Until then it must not take their taps.
          pointerEvents={barShown ? 'auto' : 'none'}
          accessibilityElementsHidden={!barShown}
          importantForAccessibility={barShown ? 'yes' : 'no-hide-descendants'}
          style={[styles.budgetBar, { height: barHeight }, barStyle]}
        >
          <BudgetProgressBar item={budget} thin />
        </Animated.View>
      ) : null}
    </>
  )
}

/**
 * Activity's month row and totals. It sits over the list rather than in it:
 * the list has an invisible spacer of the same height, and as that scrolls the
 * hero's pieces glide to a compact two-line bar pinned at the top.
 *
 * Every piece is a transform or opacity driven by `collapse.scrollY` on the UI
 * thread. Only two coarse flags (past halfway, fully collapsed) reach React,
 * to switch off the faded controls and to make the bar catch taps.
 *
 * It does not intercept touches while open (`box-none`), so a drag that starts
 * on the amount still scrolls the list.
 */
function PinnedHero({
  collapse,
  lead,
  historyAction,
  cancelAction,
  totals,
  caption,
  budget,
}: ActivityHeroProps) {
  const { colors } = useTheme()
  const { styles } = useThemedStyles(makeStyles)
  const [flags, setFlags] = useState(0)
  const past = (flags & HERO_PAST) !== 0
  const pinned = (flags & HERO_PINNED) !== 0
  const filtered = caption !== null

  useAnimatedReaction(
    () => heroFlags(collapse.scrollY.value, rangeOf(collapse)),
    (next, prev) => {
      if (next !== prev) runOnJS(setFlags)(next)
    },
  )

  const rootStyle = useAnimatedStyle(() => ({
    // Pulling the list down past the top carries the open hero with it.
    transform: [{ translateY: Math.max(0, -collapse.scrollY.value) }],
  }))
  const panelStyle = useAnimatedStyle(() => {
    const offset = collapse.scrollY.value
    const range = heroInputRange(rangeOf(collapse))
    return {
      opacity: interpolate(offset, [0, range], [0, 1], Extrapolation.CLAMP),
      // The panel's bottom edge follows the hero's, which is the spacer's.
      transform: [{ translateY: -Math.min(Math.max(offset, 0), range) }],
    }
  })
  const monthStyle = useAnimatedStyle(() => {
    const offset = collapse.scrollY.value
    const range = heroInputRange(rangeOf(collapse))
    return {
      transform: [
        { translateY: interpolate(offset, [0, range], [0, HERO_MONTH_SHIFT], Extrapolation.CLAMP) },
        { scale: interpolate(offset, [0, range], [1, HERO_MONTH_SCALE], Extrapolation.CLAMP) },
      ],
    }
  })
  const netStyle = useAnimatedStyle(() => {
    const offset = collapse.scrollY.value
    const range = heroInputRange(rangeOf(collapse))
    const shift = heroNetShift(
      collapse.netTop.value,
      collapse.netHeight.value,
      collapse.line2Height.value,
    )
    return {
      transform: [
        { translateY: interpolate(offset, [0, range], [0, shift], Extrapolation.CLAMP) },
        { scale: interpolate(offset, [0, range], [1, HERO_NET_SCALE], Extrapolation.CLAMP) },
      ],
    }
  })
  const subStyle = useAnimatedStyle(() => fadeOut(collapse.scrollY.value, rangeOf(collapse), 'sub'))
  const captionStyle = useAnimatedStyle(() =>
    fadeOut(collapse.scrollY.value, rangeOf(collapse), 'caption'),
  )
  const actionsStyle = useAnimatedStyle(() => {
    const offset = collapse.scrollY.value
    const range = heroInputRange(rangeOf(collapse))
    return {
      transform: [
        {
          translateY: interpolate(offset, [0, range], [0, HERO_ACTIONS_SHIFT], Extrapolation.CLAMP),
        },
      ],
    }
  })
  const historyStyle = useAnimatedStyle(() => ({
    opacity: fadeOut(collapse.scrollY.value, rangeOf(collapse), 'history').opacity,
  }))
  const compactStyle = useAnimatedStyle(() =>
    fadeIn(collapse.scrollY.value, rangeOf(collapse), 'compact'),
  )
  const filterStyle = useAnimatedStyle(() => ({
    opacity: fadeIn(collapse.scrollY.value, rangeOf(collapse), 'filter').opacity,
  }))
  const budgetStyle = useAnimatedStyle(() => ({
    opacity: fadeIn(collapse.scrollY.value, rangeOf(collapse), 'budget').opacity,
  }))

  const onContentLayout = (event: LayoutChangeEvent) => {
    collapse.expandedHeight.value = event.nativeEvent.layout.height
  }
  const onNetLayout = (event: LayoutChangeEvent) => {
    collapse.netTop.value = event.nativeEvent.layout.y
    collapse.netHeight.value = event.nativeEvent.layout.height
  }

  const compact = totals ? compactTotals(totals) : null

  return (
    <Animated.View pointerEvents="box-none" style={[styles.root, rootStyle]}>
      <Animated.View pointerEvents="none" style={[styles.panel, panelStyle]} />
      {pinned ? (
        // Rows scroll under the bar once it is whole. This keeps their taps from landing.
        <View style={[styles.catcher, { height: collapse.bar.height }]} />
      ) : null}
      <View pointerEvents="box-none" onLayout={onContentLayout}>
        <View pointerEvents="box-none" style={styles.monthRow}>
          <Animated.View pointerEvents="box-none" style={[styles.monthInner, monthStyle]}>
            {lead}
            {filtered ? (
              <Animated.View
                pointerEvents="none"
                accessible
                accessibilityLabel="Totals are filtered"
                accessibilityElementsHidden={!past}
                importantForAccessibility={past ? 'yes' : 'no-hide-descendants'}
                style={[styles.filterIcon, filterStyle]}
              >
                <Ionicons name="funnel-outline" size={font.small + 1} color={colors.textMuted} />
              </Animated.View>
            ) : null}
          </Animated.View>
          {/* Outside the scaled row, so Cancel keeps the trailing edge. */}
          <Animated.View pointerEvents="box-none" style={[styles.monthActions, actionsStyle]}>
            <Animated.View pointerEvents={past ? 'none' : 'auto'} style={historyStyle}>
              {historyAction}
            </Animated.View>
            {cancelAction}
          </Animated.View>
        </View>
        <TotalsBlock
          totals={totals}
          caption={caption}
          netStyle={netStyle}
          subStyle={subStyle}
          captionStyle={captionStyle}
          subHidden={past}
          captionHidden={past}
          onNetLayout={onNetLayout}
        />
      </View>
      {compact && totals ? (
        <Animated.View
          pointerEvents="none"
          accessible
          accessibilityLabel={compactTotalsLabel(totals)}
          accessibilityElementsHidden={!past}
          importantForAccessibility={past ? 'yes' : 'no-hide-descendants'}
          style={[
            styles.compact,
            { top: collapse.bar.line2Top, height: collapse.bar.line2Height },
            compactStyle,
          ]}
        >
          {compact.income ? (
            <Text style={[styles.compactText, styles.credit]} numberOfLines={1}>
              {compact.income}
            </Text>
          ) : null}
          {compact.spend ? (
            <Text style={[styles.compactText, styles.debit]} numberOfLines={1}>
              {compact.spend}
            </Text>
          ) : null}
          {compact.moved ? (
            <View style={styles.compactMoved}>
              <Ionicons
                name="swap-horizontal"
                size={styles.compactText.fontSize}
                color={colors.textMuted}
              />
              <Text style={styles.compactText} numberOfLines={1}>
                {compact.moved}
              </Text>
            </View>
          ) : null}
        </Animated.View>
      ) : null}
      {budget ? (
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden={!past}
          importantForAccessibility={past ? 'yes' : 'no-hide-descendants'}
          style={[styles.budget, { top: collapse.bar.budgetTop }, budgetStyle]}
        >
          <BudgetProgressBar item={budget} thin />
        </Animated.View>
      ) : null}
    </Animated.View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 2,
    },
    panel: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: colors.background,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    catcher: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
    },
    spacer: { opacity: 0 },
    monthRow: {
      height: HERO_MONTH_ROW_HEIGHT,
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
      flexDirection: 'row',
      alignItems: 'flex-start',
    },
    monthInner: {
      flex: 1,
      minWidth: 0,
      height: control.back,
      flexDirection: 'row',
      alignItems: 'center',
      // Scale about the row's own corner, so the arrows keep the amount's inset.
      transformOrigin: 'left top',
    },
    monthActions: {
      height: control.back,
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 0,
    },
    filterIcon: {
      marginLeft: space.xs,
    },
    netWrap: {
      marginTop: space.sm,
      marginHorizontal: space.lg,
      transformOrigin: 'left top',
    },
    net: {
      fontSize: font.hero,
      fontWeight: '600',
      letterSpacing: -0.8,
      color: colors.text,
    },
    subWrap: {
      marginTop: space.sm,
      marginHorizontal: space.lg,
    },
    sub: {
      fontSize: font.small,
      fontWeight: '600',
      color: colors.textMuted,
    },
    captionWrap: {
      marginTop: space.xxs,
      marginHorizontal: space.lg,
    },
    caption: {
      fontSize: font.caption,
      fontWeight: '600',
      color: colors.textMuted,
    },
    compact: {
      position: 'absolute',
      right: space.lg,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
    },
    compactMoved: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.xxs,
    },
    compactText: {
      // Between body and small: big enough to read at a glance, small enough to sit beside the net.
      fontSize: 15,
      fontWeight: '600',
      color: colors.textMuted,
    },
    budget: {
      position: 'absolute',
      left: space.lg,
      right: space.lg,
    },
    budgetBar: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 3,
      paddingHorizontal: space.lg,
      justifyContent: 'center',
      backgroundColor: colors.background,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    moved: { color: colors.textMuted, fontWeight: '600' },
    debit: { color: colors.debit },
    credit: { color: colors.credit },
  })
}
