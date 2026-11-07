import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { useThemedStyles } from '../ThemeContext'
import { control, font, opacity, radius, space, type ThemeColors } from '../theme'
import { hitSlopFor } from './variants'

type Option<T extends string> = {
  value: T
  label: string
  accessibilityLabel?: string
  /** Colours the selected label. Entry uses debit / credit for Expense / Income. */
  tint?: string
}

type Props<T extends string> = {
  options: readonly Option<T>[]
  value: T
  onChange: (value: T) => void
  /** `sm` uses `control.chipSm` segments for dense forms. */
  size?: 'md' | 'sm'
  style?: StyleProp<ViewStyle>
}

/** Pill switch for a few mutually exclusive options. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  style,
}: Props<T>) {
  const { styles } = useThemedStyles(makeStyles)
  return (
    <View style={[styles.track, style]}>
      {options.map((option) => {
        const selected = option.value === value
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            hitSlop={hitSlopFor(size === 'sm' ? control.chipSm : control.chip)}
            style={({ pressed }) => [
              styles.segment,
              size === 'sm' && styles.segmentSmall,
              selected && styles.segmentOn,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={option.accessibilityLabel ?? option.label}
          >
            <Text
              style={[
                styles.label,
                selected && styles.labelOn,
                selected && option.tint ? { color: option.tint } : null,
              ]}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    track: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.segmentTrack,
      borderRadius: radius.pill,
      paddingVertical: space.xxs,
      paddingHorizontal: space.xs,
    },
    segment: {
      flex: 1,
      minHeight: control.chip,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: space.sm,
    },
    segmentSmall: { minHeight: control.chipSm },
    segmentOn: {
      backgroundColor: colors.segmentFill,
    },
    label: {
      fontSize: font.small,
      fontWeight: '600',
      color: colors.textMuted,
    },
    labelOn: {
      color: colors.text,
    },
    pressed: { opacity: opacity.pressed },
  })
}
