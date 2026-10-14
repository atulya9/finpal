import { Pressable, StyleSheet } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { useTheme } from '../ThemeContext'

type Props = {
  direction: 'back' | 'forward'
  onPress: () => void
  disabled?: boolean
  accessibilityLabel: string
  /** Outer diameter. The month row uses 36; the year row uses 40. */
  size?: number
}

/**
 * Circular previous/next control.
 * The glyph is an SVG path centered in the view box. Text arrows (`‹` / `›`)
 * sit on the font's side bearings, so they look left of center in a circle.
 * A disabled control keeps its ring and draws the arrow in muted ink.
 * Fading the whole button (the old 0.28 opacity) drops the ring and the
 * arrow below contrast on AMOLED black.
 */
export function StepChevron({
  direction,
  onPress,
  disabled = false,
  accessibilityLabel,
  size = 36,
}: Props) {
  const { colors } = useTheme()
  const icon = Math.round(size * 0.5)
  const d =
    direction === 'back'
      ? 'M11.5 3.5 L6.5 9 L11.5 14.5'
      : 'M6.5 3.5 L11.5 9 L6.5 14.5'
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      style={[
        styles.hit,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.stepFill,
          borderColor: colors.stepBorder,
        },
      ]}
    >
      <Svg
        width={icon}
        height={icon}
        viewBox="0 0 18 18"
        pointerEvents="none"
      >
        <Path
          d={d}
          stroke={disabled ? colors.textMuted : colors.text}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </Svg>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  hit: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
})
