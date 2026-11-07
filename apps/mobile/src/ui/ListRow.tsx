import type { ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useThemedStyles } from '../ThemeContext'
import { font, opacity, space, touchMin, type ThemeColors } from '../theme'

type Props = {
  title: string
  subtitle?: string
  /** Right-aligned muted text. */
  value?: string
  leading?: ReactNode
  /**
   * Replaces the trailing icon. The default is a chevron when `onPress` is
   * set; pass `null` to show nothing.
   */
  trailing?: ReactNode
  onPress?: () => void
  disabled?: boolean
  accessibilityLabel?: string
  accessibilityHint?: string
  style?: StyleProp<ViewStyle>
  /** Hairline along the bottom, for a row stacked in a card. */
  divider?: boolean
}

/** Settings-style row. A chevron appears when it navigates. */
export function ListRow({
  title,
  subtitle,
  value,
  leading,
  trailing,
  onPress,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  style,
  divider = false,
}: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const glyph =
    trailing === undefined ? (
      onPress ? (
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      ) : null
    ) : (
      trailing
    )
  const chrome = (pressed: boolean) => [
    styles.row,
    divider && styles.divider,
    disabled && styles.disabled,
    pressed && !disabled && styles.pressed,
    style,
  ]
  const content = (
    <>
      {leading}
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {value ? (
        <Text style={styles.value} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {glyph}
    </>
  )
  if (!onPress) {
    return (
      <View
        style={chrome(false)}
        accessible={accessibilityLabel != null}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        accessibilityState={disabled ? { disabled } : undefined}
      >
        {content}
      </View>
    )
  }
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => chrome(pressed)}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
    >
      {content}
    </Pressable>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    row: {
      minHeight: touchMin + space.md,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
    },
    copy: { flex: 1, minWidth: '40%' },
    title: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    subtitle: {
      marginTop: space.xxs,
      fontSize: font.small,
      color: colors.textMuted,
    },
    value: {
      flexShrink: 1,
      maxWidth: '50%',
      fontSize: font.small,
      color: colors.textMuted,
      textAlign: 'right',
    },
    divider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    pressed: { opacity: opacity.pressed },
    disabled: { opacity: opacity.disabled },
  })
}
