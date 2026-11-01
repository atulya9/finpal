import { useEffect, useRef, useState } from 'react'
import {
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native'
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useTour } from '../TourContext'
import { useToast } from '../ToastContext'
import { TOURS, stepBlocksScreen } from '../tour'
import { clampHole, placeCard } from '../tourLayout'
import { contentMaxWidth, font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'

/** Dims the screen around the current step and lets taps through the highlighted control. */
export function TourOverlay() {
  const {
    step,
    tourId,
    title,
    index,
    count,
    anchorRect,
    onPlace,
    fromList,
    start,
    next,
    back,
    skip,
  } = useTour()
  const { colors, styles } = useThemedStyles(makeStyles)
  const insets = useSafeAreaInsets()
  // The frame the insets belong to, in window coordinates.
  const safeFrame = useSafeAreaFrame()
  const { width: windowW, height: windowH } = useWindowDimensions()
  const [keyboard, setKeyboard] = useState(0)
  const [cardHeight, setCardHeight] = useState(0)
  const toast = useToast()
  // From the list, closing returns there. Otherwise say where tours live.
  const skipTour = () => {
    skip()
    if (!fromList) {
      toast.show({
        message: 'You can take tours anytime in Customize → Tours.',
        durationMs: 4000,
      })
    }
  }
  // Anchors report window coordinates. The overlay is positioned inside its
  // parent, so subtract wherever that parent starts in the window. Layout
  // clamps to the root's own size: the window can count the nav bar or not.
  const rootRef = useRef<View>(null)
  const [origin, setOrigin] = useState({ x: 0, y: 0, width: 0, height: 0 })
  const measureRoot = () => {
    rootRef.current?.measureInWindow((x, y, width, height) => {
      setOrigin((prev) =>
        prev.x === x && prev.y === y && prev.width === width && prev.height === height
          ? prev
          : { x, y, width, height },
      )
    })
  }

  useEffect(() => {
    if (!step) return
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const show = Keyboard.addListener(showEvent, (e) => {
      setKeyboard(e.endCoordinates.height)
    })
    const hide = Keyboard.addListener(hideEvent, () => setKeyboard(0))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [step])

  useEffect(() => {
    if (!step || !onPlace) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (index === 0) skipTour()
      else back()
      return true
    })
    return () => sub.remove()
  })

  if (!step || !onPlace) return null

  const rootW = origin.width || windowW
  const rootH = origin.height || windowH
  // How far the status bar and gesture bar reach into the root. A root that
  // already starts below the status bar, or ends above the nav bar, needs less.
  const topInset = Math.max(0, safeFrame.y + insets.top - origin.y)
  const bottomInset = Math.max(
    0,
    origin.y + rootH - (safeFrame.y + safeFrame.height - insets.bottom),
  )
  const leftInset = Math.max(0, safeFrame.x + insets.left - origin.x)
  const rightInset = Math.max(
    0,
    origin.x + rootW - (safeFrame.x + safeFrame.width - insets.right),
  )
  const hole = anchorRect
    ? clampHole(
        { ...anchorRect, x: anchorRect.x - origin.x, y: anchorRect.y - origin.y },
        rootW,
        rootH,
        { top: topInset, bottom: bottomInset, left: leftInset, right: rightInset },
      )
    : null
  // Wide enough that the frame's border covers the screen from any hole.
  const frame = Math.max(rootW, rootH) * 2
  const blocks = stepBlocksScreen(step)
  const waiting = step.advanceOn != null
  const nextId = !waiting && tourId != null && index + 1 === count ? TOURS[tourId].next : undefined
  const nextTitle = nextId ? TOURS[nextId].title : null
  const cardPosition =
    !hole && !blocks
      ? { left: space.lg, right: space.lg, top: topInset + space.lg }
      : placeCard(hole, rootH, Math.max(bottomInset, keyboard), topInset, cardHeight)
  // Clear a side cutout, and keep the card in the readable column on a wide window.
  // On a phone the gutter stays space.lg, which is what placeCard already uses.
  const gutter = Math.max(
    space.lg + leftInset,
    space.lg + rightInset,
    (rootW - contentMaxWidth) / 2,
  )
  // Hole geometry is in root coordinates; the clip starts at the top inset.
  const holeTop = hole ? hole.y - topInset : 0

  return (
    <View ref={rootRef} onLayout={measureRoot} style={styles.root} pointerEvents="box-none">
      {blocks && topInset > 0 ? (
        // Catch taps on the undimmed status-bar strip so a blocking step stays put.
        <View style={[styles.block, { top: 0, left: 0, right: 0, height: topInset }]} />
      ) : null}
      {hole || blocks ? (
        <View pointerEvents="box-none" style={[styles.clip, { top: topInset }]}>
          {hole ? (
            <>
              <View style={[styles.block, { top: 0, left: 0, right: 0, height: holeTop }]} />
              <View
                style={[
                  styles.block,
                  {
                    top: holeTop,
                    left: 0,
                    width: hole.x,
                    height: hole.height,
                  },
                ]}
              />
              <View
                style={[
                  styles.block,
                  {
                    top: holeTop,
                    left: hole.x + hole.width,
                    right: 0,
                    height: hole.height,
                  },
                ]}
              />
              <View
                style={[
                  styles.block,
                  {
                    top: holeTop + hole.height,
                    left: 0,
                    right: 0,
                    bottom: 0,
                  },
                ]}
              />
              {/* One frame with a rounded opening, so the dim follows the ring's corners. */}
              <View
                pointerEvents="none"
                style={[
                  styles.frame,
                  {
                    top: holeTop - frame,
                    left: hole.x - frame,
                    width: hole.width + frame * 2,
                    height: hole.height + frame * 2,
                    borderWidth: frame,
                    borderRadius: frame + radius.lg,
                    borderColor: colors.overlay,
                  },
                ]}
              />
              <View
                pointerEvents="none"
                style={[
                  styles.ring,
                  {
                    top: holeTop,
                    left: hole.x,
                    width: hole.width,
                    height: hole.height,
                    borderColor: colors.primary,
                  },
                ]}
              />
            </>
          ) : (
            <View style={[styles.dim, { top: 0, left: 0, right: 0, bottom: 0 }]} />
          )}
        </View>
      ) : null}
      <View
        style={[styles.card, cardPosition, { left: gutter, right: gutter }]}
        onLayout={(e) => {
          const next = e.nativeEvent.layout.height
          setCardHeight((prev) => (prev === next ? prev : next))
        }}
      >
        <View style={styles.cardTop}>
          <Text style={styles.kicker}>{title}</Text>
          <Pressable
            onPress={skipTour}
            style={styles.close}
            accessibilityRole="button"
            accessibilityLabel={fromList ? 'Close tour' : 'Skip tour'}
          >
            <Ionicons name="close" size={20} color={colors.textMuted} />
          </Pressable>
        </View>
        <Text style={styles.count}>
          {index + 1} of {count}
        </Text>
        <Text style={styles.body} accessibilityLiveRegion="polite">
          {step.body}
        </Text>
        {/* Nothing to show on a first step that waits: no Back, no Next. */}
        {waiting && index === 0 ? null : (
          <View style={styles.actions}>
            {index > 0 ? (
              <Pressable
                onPress={back}
                style={styles.back}
                accessibilityRole="button"
                accessibilityLabel="Back"
              >
                <Text style={styles.backText}>Back</Text>
              </Pressable>
            ) : (
              <View />
            )}
            {/* A waiting step has no Next. Its body already says what to tap. */}
            {waiting ? null : (
              <View style={styles.trailing}>
                {nextTitle && nextId ? (
                  <Pressable
                    onPress={() => {
                      if (nextId) start(nextId, { fromList })
                    }}
                    style={styles.chain}
                    accessibilityRole="button"
                    accessibilityLabel={`Next: ${nextTitle}`}
                  >
                    <Text style={styles.chainText} numberOfLines={1}>
                      Next: {nextTitle} →
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={next}
                  style={styles.next}
                  accessibilityRole="button"
                  accessibilityLabel={index + 1 === count ? 'Done' : 'Next'}
                >
                  <Text style={[styles.nextText, { color: colors.onPrimary }]}>
                    {index + 1 === count ? 'Done' : 'Next'}
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
      </View>
    </View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 20,
      elevation: 24,
    },
    // Dim, frame and ring live here so overflow clips them off the status bar.
    clip: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      overflow: 'hidden',
    },
    dim: {
      position: 'absolute',
      backgroundColor: colors.overlay,
    },
    // Around the hole: catch taps; the frame draws the dim.
    block: {
      position: 'absolute',
    },
    frame: {
      position: 'absolute',
    },
    ring: {
      position: 'absolute',
      borderWidth: 2,
      borderRadius: radius.lg,
    },
    card: {
      position: 'absolute',
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: space.lg,
      gap: space.xs,
    },
    cardTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    kicker: {
      fontSize: font.body,
      fontWeight: '700',
      color: colors.text,
    },
    close: {
      width: touchMin,
      height: touchMin,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: -space.sm,
      marginTop: -space.sm,
    },
    count: {
      fontSize: font.caption,
      color: colors.textMuted,
    },
    body: {
      fontSize: font.body,
      lineHeight: 22,
      color: colors.text,
      marginTop: space.xs,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: space.sm,
      marginTop: space.sm,
    },
    trailing: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      flexWrap: 'wrap',
      gap: space.sm,
      marginLeft: 'auto',
    },
    chain: {
      minHeight: touchMin,
      justifyContent: 'center',
      paddingHorizontal: space.xs,
      flexShrink: 1,
    },
    chainText: {
      fontSize: font.small,
      fontWeight: '700',
      color: colors.primary,
    },
    back: {
      minHeight: touchMin,
      justifyContent: 'center',
      paddingRight: space.md,
    },
    backText: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.primary,
    },
    next: {
      minHeight: touchMin,
      paddingHorizontal: space.lg,
      borderRadius: radius.lg,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    nextText: {
      fontSize: font.body,
      fontWeight: '700',
    },
  })
}
