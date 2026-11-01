import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ReactNode } from 'react'
import { useOnboardingScan } from '../OnboardingScanContext'
import { TourAnchor } from './TourAnchor'
import { scanDoneLabel, scanFraction, scanStripLabel } from '../gettingStarted'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { Button } from '../ui'

type Props = {
  /** Activity on this month (`YYYY-MM`), showing only texts to review. */
  onReview: (month: string | null) => void
}

/**
 * The strip above `children` (the tabs). It sits in flow, so it never covers a
 * screen or a tour spotlight and the keyboard can't hide it. Screens pad the
 * full status-bar inset whatever is above them, so while the strip shows they
 * slide up under it by that much and the padding stays hidden.
 */
export function ScanStripFrame({ onReview, children }: Props & { children: ReactNode }) {
  const { scan, dismissed } = useOnboardingScan()
  const insets = useSafeAreaInsets()
  const top = insets.top
  const shown = scan.status !== 'idle' && !dismissed
  return (
    <>
      <View style={{ zIndex: 1, elevation: 1 }}>
        <TourAnchor id="scan-strip">
          <OnboardingScanStrip onReview={onReview} />
        </TourAnchor>
      </View>
      <View style={{ flex: 1, marginTop: shown ? -top : 0 }}>{children}</View>
    </>
  )
}

/** A thin bar while texts are read, then a one-line result. */
export function OnboardingScanStrip({ onReview }: Props) {
  const { scan, dismissed, dismiss, openReview } = useOnboardingScan()
  const { colors, styles } = useThemedStyles(makeStyles)
  const insets = useSafeAreaInsets()
  const top = insets.top

  if (scan.status === 'idle' || dismissed) return null

  if (scan.status === 'running') {
    const label = scanStripLabel(scan)
    return (
      <View
        style={[
          styles.strip,
          {
            paddingTop: top + space.sm,
            paddingLeft: space.lg + insets.left,
            paddingRight: space.lg + insets.right,
          },
        ]}
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityValue={{
          min: 0,
          max: Math.max(scan.total, 1),
          now: Math.min(scan.done, scan.total),
        }}
      >
        <Text style={styles.stripText} numberOfLines={1}>
          {label}
        </Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.round(scanFraction(scan) * 100)}%` }]} />
        </View>
      </View>
    )
  }

  const failed = scan.status === 'failed'
  const message = failed
    ? 'Could not read your texts. Try Reload texts in Customize.'
    : scanDoneLabel(scan)
  const review = !failed && scan.review > 0
  const reviewMonth = scan.status === 'done' ? scan.reviewMonth : null

  return (
    <View
      style={[
        styles.card,
        {
          paddingTop: top,
          minHeight: touchMin + top,
          paddingLeft: space.lg + insets.left,
          paddingRight: space.sm + insets.right,
        },
      ]}
      accessibilityLiveRegion="polite"
    >
      <Ionicons
        name={failed ? 'alert-circle-outline' : 'checkmark-circle-outline'}
        size={20}
        color={failed ? colors.danger : colors.primary}
      />
      <Text style={styles.cardText}>{message}</Text>
      {review ? (
        <Button
          variant="text"
          size="sm"
          label="Review"
          onPress={() => {
            openReview()
            onReview(reviewMonth)
          }}
          accessibilityLabel="Review texts"
        />
      ) : null}
      <Pressable
        onPress={dismiss}
        style={styles.close}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Dismiss"
      >
        <Ionicons name="close" size={18} color={colors.textMuted} />
      </Pressable>
    </View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    strip: {
      paddingHorizontal: space.lg,
      paddingTop: space.sm,
      paddingBottom: space.sm,
      gap: space.xs,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    stripText: {
      fontSize: font.caption,
      color: colors.textMuted,
    },
    track: {
      height: 3,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
      overflow: 'hidden',
    },
    fill: {
      height: 3,
      backgroundColor: colors.primary,
    },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      minHeight: touchMin,
      paddingLeft: space.lg,
      paddingRight: space.sm,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    cardText: {
      flex: 1,
      fontSize: font.small,
      color: colors.text,
    },
    close: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },
  })
}
