import type { ReactNode } from 'react'
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '../ThemeContext'
import { control, font, opacity, radius, space, touchMin } from '../theme'
import { chipAccessibility, hitSlopFor } from './variants'

type Props = {
  label: string
  /**
   * Omit for an action chip ("···", "+ Add"): a button with no selected state.
   * Pass a boolean for a choice chip.
   */
  selected?: boolean
  onPress: () => void
  /** True when several chips in the cloud can be on at once. */
  multiple?: boolean
  /** Icon or emoji before the label. */
  leading?: ReactNode
  /** Defaults to `label`; set it when the label alone is ambiguous ("All"). */
  accessibilityLabel?: string
  /** `sm` draws shorter (`control.chipSm`) for dense forms; the touch target stays 44. */
  size?: 'md' | 'sm'
  /** Layout only (flex, maxWidth) so a parent can let a long label truncate. */
  style?: StyleProp<ViewStyle>
}

/** Selectable option in a wrapping chip cloud, or an action chip when `selected` is omitted. */
export function Chip({
  label,
  selected,
  onPress,
  multiple = false,
  leading,
  accessibilityLabel = label,
  size = 'md',
  style,
}: Props) {
  const { colors } = useTheme()
  return (
    <Pressable
      onPress={onPress}
      hitSlop={hitSlopFor(size === 'sm' ? control.chipSm : control.chip)}
      style={({ pressed }) => [
        styles.base,
        size === 'sm' && styles.small,
        { borderColor: colors.border, backgroundColor: colors.surface },
        selected && { borderColor: colors.primary, backgroundColor: colors.primaryMuted },
        pressed && styles.pressed,
        style,
      ]}
      {...chipAccessibility(selected, multiple)}
      accessibilityLabel={accessibilityLabel}
    >
      {leading}
      {label !== '' ? (
        <Text
          numberOfLines={1}
          style={[styles.label, { color: selected ? colors.primary : colors.textMuted }]}
        >
          {label}
        </Text>
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    minHeight: control.chip,
    minWidth: touchMin,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    flexShrink: 1,
  },
  small: { minHeight: control.chipSm },
  label: {
    fontSize: font.small,
    fontWeight: '600',
    flexShrink: 1,
  },
  pressed: { opacity: opacity.pressed },
})
