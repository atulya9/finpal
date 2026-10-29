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
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useTour, type TourRect } from '../TourContext'
import { useToast } from '../ToastContext'
import { TOURS, stepBlocksScreen, tourWaitHint } from '../tour'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'

const HOLE_PAD = 6
const CARD_GAP = 12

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
  const { width: windowW, height: windowH } = useWindowDimensions()
  const [keyboard, setKeyboard] = useState(0)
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
  // parent, so subtract wherever that parent starts in the window.
  const rootRef = useRef<View>(null)
  const [origin, setOrigin] = useState({ x: 0, y: 0 })
  const measureRoot = () => {
    rootRef.current?.measureInWindow((x, y) => {
      setOrigin((prev) => (prev.x === x && prev.y === y ? prev : { x, y }))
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

  const hole = anchorRect
    ? clampHole(
        { ...anchorRect, x: anchorRect.x - origin.x, y: anchorRect.y - origin.y },
        windowW,
        windowH,
      )
    : null
  // Wide enough that the frame's border covers the screen from any hole.
  const frame = Math.max(windowW, windowH) * 2
  const blocks = stepBlocksScreen(step)
  const waiting = step.advanceOn != null
  const nextId = !waiting && tourId != null && index + 1 === count ? TOURS[tourId].next : undefined
  const nextTitle = nextId ? TOURS[nextId].title : null
  const cardPosition =
    !hole && !stepBlocksScreen(step)
      ? { left: space.lg, right: space.lg, top: insets.top + space.lg }
      : placeCard(hole, windowH, Math.max(insets.bottom, keyboard))

  return (
    <View ref={rootRef} onLayout={measureRoot} style={styles.root} pointerEvents="box-none">
      {hole ? (
        <>
          <View style={[styles.block, { top: 0, left: 0, right: 0, height: hole.y }]} />
          <View
            style={[
              styles.block,
              {
                top: hole.y,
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
                top: hole.y,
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
                top: hole.y + hole.height,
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
                top: hole.y - frame,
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
                top: hole.y,
                left: hole.x,
                width: hole.width,
                height: hole.height,
                borderColor: colors.primary,
              },
            ]}
          />
        </>
      ) : blocks ? (
        <View style={[styles.dim, { top: 0, left: 0, right: 0, bottom: 0 }]} />
      ) : null}
      <View style={[styles.card, cardPosition]}>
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
          {waiting ? (
            <Text style={styles.waitText} accessibilityLiveRegion="polite">
              {tourWaitHint(step)}
            </Text>
          ) : (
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
      </View>
    </View>
  )
}

function clampHole(rect: TourRect, windowW: number, windowH: number): TourRect {
  const x = Math.max(4, rect.x - HOLE_PAD)
  const y = Math.max(4, rect.y - HOLE_PAD)
  const right = Math.min(windowW - 4, rect.x + rect.width + HOLE_PAD)
  const bottom = Math.min(windowH - 4, rect.y + rect.height + HOLE_PAD)
  return {
    x,
    y,
    width: Math.max(0, right - x),
    height: Math.max(0, bottom - y),
  }
}

function placeCard(
  hole: TourRect | null,
  windowH: number,
  bottomInset: number,
): { top?: number; bottom?: number; left: number; right: number } {
  const side = { left: space.lg, right: space.lg }
  if (!hole) return { ...side, bottom: bottomInset + space.lg }
  const belowTop = hole.y + hole.height + CARD_GAP
  const spaceBelow = windowH - belowTop - bottomInset
  const spaceAbove = hole.y
  if (spaceBelow >= 160 || spaceBelow >= spaceAbove) {
    return { ...side, top: belowTop }
  }
  return {
    ...side,
    bottom: Math.max(windowH - hole.y + CARD_GAP, bottomInset + space.sm),
  }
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
    waitText: {
      fontSize: font.small,
      color: colors.textMuted,
    },
  })
}
