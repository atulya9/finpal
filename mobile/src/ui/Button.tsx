import type { ComponentProps } from 'react'
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '../ThemeContext'
import { control, font, opacity, radius, space, touchMin } from '../theme'
import { buttonColors, hitSlopFor, type ButtonVariant } from './variants'

type Props = {
  label: string
  onPress: () => void
  variant?: ButtonVariant
  /** `md` is the full-width footer action. `sm` hugs its label. */
  size?: 'md' | 'sm'
  icon?: ComponentProps<typeof Ionicons>['name']
  /** `add` reads small at 20, so callers pass 22 for it. */
  iconSize?: number
  disabled?: boolean
  accessibilityLabel?: string
  accessibilityHint?: string
  /** Caps the label so a long name truncates instead of wrapping. */
  numberOfLines?: number
  /** Layout only (flex, margin). Overrides `alignSelf` on `size="sm"`. */
  style?: StyleProp<ViewStyle>
}

/**
 * Action at the foot of a screen: Save, New budget, Delete selected.
 * `secondary` is the outlined companion beside a filled one. `text` is a
 * quiet primary label. `size="sm"` is a compact inline action.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  iconSize = 20,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  numberOfLines,
  style,
}: Props) {
  const { colors } = useTheme()
  const { fill, text, border } = buttonColors(variant, colors)
  const compact = size === 'sm'
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={hitSlopFor(compact ? control.chip : control.button)}
      style={({ pressed }) => [
        styles.base,
        compact && styles.sm,
        { backgroundColor: fill },
        variant === 'secondary' && [styles.outlined, { borderColor: border }],
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
        style,
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
    >
      {icon ? <Ionicons name={icon} size={iconSize} color={text} /> : null}
      <Text
        numberOfLines={numberOfLines}
        style={[
          styles.label,
          compact && styles.labelSm,
          variant === 'text' && styles.labelText,
          { color: text },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    minHeight: control.button,
    paddingHorizontal: space.lg,
    borderRadius: radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  sm: {
    minHeight: control.chip,
    minWidth: touchMin,
    paddingHorizontal: space.md,
    alignSelf: 'flex-start',
  },
  label: {
    flexShrink: 1,
    textAlign: 'center',
    fontSize: font.body,
    fontWeight: '700',
  },
  labelSm: {
    fontSize: font.small,
  },
  labelText: {
    fontWeight: '600',
  },
  outlined: { borderWidth: 1 },
  pressed: { opacity: opacity.pressed },
  disabled: { opacity: opacity.disabled },
})
