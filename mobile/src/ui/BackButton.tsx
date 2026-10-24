import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '../ThemeContext'
import { control, font, space } from '../theme'
import { hitSlopFor } from './variants'

type Props = {
  /** Name of the screen this returns to, e.g. "Customize". */
  label: string
  onPress: () => void
  disabled?: boolean
  /** Layout only, e.g. a taller hit area in a dense header. */
  style?: StyleProp<ViewStyle>
}

/** "‹ Customize" link above a screen title. */
export function BackButton({ label, onPress, disabled = false, style }: Props) {
  const { colors } = useTheme()
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={hitSlopFor(control.back)}
      style={[styles.base, style]}
      accessibilityRole="button"
      accessibilityLabel={`Back to ${label.toLowerCase()}`}
      accessibilityState={{ disabled }}
    >
      <Ionicons name="chevron-back" size={22} color={colors.primary} />
      <Text style={[styles.label, { color: colors.primary }]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: control.back,
    marginLeft: -space.sm,
    paddingRight: space.sm,
  },
  label: {
    fontSize: font.body,
    fontWeight: '600',
  },
})
