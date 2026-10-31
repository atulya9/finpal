import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { useThemedStyles } from '../ThemeContext'
import { control, font, opacity, radius, space, type ThemeColors } from '../theme'
import { hitSlopFor } from './variants'

type Props = {
  /** The formatted date and time. */
  value: string
  onPress: () => void
  accessibilityLabel?: string
  style?: StyleProp<ViewStyle>
}

/** Compact date-and-time field that opens a picker. An input, so it keeps the neutral field look. */
export function DateField({ value, onPress, accessibilityLabel = value, style }: Props) {
  const { styles } = useThemedStyles(makeStyles)
  return (
    <Pressable
      onPress={onPress}
      hitSlop={hitSlopFor(control.chipSm)}
      style={({ pressed }) => [styles.field, pressed && styles.pressed, style]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint="Opens the date and time picker"
    >
      <Text style={styles.text} numberOfLines={1}>
        {value}
      </Text>
    </Pressable>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    field: {
      alignSelf: 'center',
      minHeight: control.chipSm,
      paddingHorizontal: space.md,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 1,
    },
    text: { fontSize: font.body, color: colors.text, fontWeight: '500', flexShrink: 1 },
    pressed: { opacity: opacity.pressed },
  })
}
