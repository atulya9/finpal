import type { ComponentProps } from 'react'
import { Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '../ThemeContext'
import { opacity, touchMin } from '../theme'

type Props = {
  icon: ComponentProps<typeof Ionicons>['name']
  /** Required: an icon alone says nothing to a screen reader. */
  accessibilityLabel: string
  onPress: () => void
  tone?: 'default' | 'muted' | 'primary' | 'danger'
  size?: number
  disabled?: boolean
}

/** A bare icon with a full 44pt touch target: row trash, header ⋯. */
export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  tone = 'default',
  size = 20,
  disabled = false,
}: Props) {
  const { colors } = useTheme()
  const color = {
    default: colors.text,
    muted: colors.textMuted,
    primary: colors.primary,
    danger: colors.danger,
  }[tone]
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.base,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
    >
      <Ionicons name={icon} size={size} color={color} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    minWidth: touchMin,
    minHeight: touchMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: opacity.pressed },
  disabled: { opacity: opacity.disabled },
})
