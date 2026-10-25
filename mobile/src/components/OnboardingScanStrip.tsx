import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useOnboardingScan } from '../OnboardingScanContext'
import { scanDoneLabel, scanFraction, scanStripLabel } from '../gettingStarted'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { Button } from '../ui'

type Props = {
  /** Activity on this month (`YYYY-MM`), showing only texts to review. */
  onReview: (month: string | null) => void
}

/**
 * Sits in flow just above the tab bar, so it never covers a screen or a tour
 * spotlight. A thin bar while texts are read, then a one-line result.
 */
export function OnboardingScanStrip({ onReview }: Props) {
  const { scan, dismissed, dismiss } = useOnboardingScan()
  const { colors, styles } = useThemedStyles(makeStyles)

  if (scan.status === 'idle' || dismissed) return null

  if (scan.status === 'running') {
    const label = scanStripLabel(scan)
    return (
      <View
        style={styles.strip}
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: Math.max(scan.total, 1), now: Math.min(scan.done, scan.total) }}
      >
        <Text style={styles.stripText} numberOfLines={1}>{label}</Text>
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
    <View style={styles.card} accessibilityLiveRegion="polite">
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
            dismiss()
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
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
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
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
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
