import { useEffect, useRef, useState } from 'react'
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useReportTourAnchor } from './TourAnchor'
import { useThemedStyles } from '../ThemeContext'
import { font, opacity, radius, space, touchMin, type ThemeColors } from '../theme'

type Props = {
  value: string
  onChangeText: (value: string) => void
  filterCount?: number
  onFilterPress: () => void
  /** Shown while set: pass it only when there is something to clear. */
  onClearFilters?: () => void
}

/** Space so the last list row can scroll above the floating controls. */
export const ACTIVITY_SEARCH_INSET = touchMin + space.sm * 2 + space.lg

export function ActivitySearchBar({
  value,
  onChangeText,
  filterCount = 0,
  onFilterPress,
  onClearFilters,
}: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const wrapRef = useRef<View>(null)
  const liftRef = useRef(0)
  const [keyboardLift, setKeyboardLift] = useState(0)
  useReportTourAnchor('activity-search', wrapRef, keyboardLift)

  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'

    function applyLift(next: number) {
      liftRef.current = next
      setKeyboardLift(next)
    }

    function liftToKeyboard(kbY: number) {
      wrapRef.current?.measureInWindow((_x, y, _w, h) => {
        applyLift(Math.max(0, y + h + liftRef.current - kbY))
      })
    }

    const show = Keyboard.addListener(showEvt, (e) => {
      const kbY = e.endCoordinates.screenY
      if (Platform.OS === 'ios') {
        liftToKeyboard(kbY)
        return
      }
      requestAnimationFrame(() => liftToKeyboard(kbY))
    })
    const hide = Keyboard.addListener(hideEvt, () => applyLift(0))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])

  const filled = value.length > 0

  return (
    <View
      ref={wrapRef}
      collapsable={false}
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: keyboardLift }]}
    >
      <View style={styles.field}>
        <Ionicons name="search" size={18} color={colors.textMuted} style={styles.searchIcon} />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder="Search"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={() => Keyboard.dismiss()}
          accessibilityLabel="Search notes, categories, labels, and amounts"
        />
        {filled ? (
          <Pressable
            onPress={() => onChangeText('')}
            style={styles.clearBtn}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={space.sm}
          >
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {onClearFilters ? (
        <Pressable
          onPress={onClearFilters}
          style={({ pressed }) => [styles.clearFiltersBtn, pressed && styles.filterPressed]}
          accessibilityRole="button"
          accessibilityLabel="Clear filters"
        >
          <Ionicons name="close" size={20} color={colors.text} />
        </Pressable>
      ) : null}
      <Pressable
        onPress={onFilterPress}
        style={({ pressed }) => [styles.filterBtn, pressed && styles.filterPressed]}
        accessibilityRole="button"
        accessibilityLabel={
          filterCount > 0 ? `Filter activity, ${filterCount} active` : 'Filter activity'
        }
      >
        <Ionicons name="options-outline" size={20} color={colors.onPrimary} />
        {filterCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{filterCount > 9 ? '9+' : String(filterCount)}</Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  )
}

const floatShadow = Platform.select({
  ios: {
    shadowColor: '#000', // design-exempt: iOS drop shadow, not a theme ink
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
  },
  default: {
    elevation: 5,
  },
})

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    wrap: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      paddingHorizontal: space.lg,
      paddingTop: space.sm,
      paddingBottom: space.sm,
    },
    field: {
      flex: 1,
      minHeight: touchMin,
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: space.md,
      paddingRight: space.sm,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      ...floatShadow,
    },
    searchIcon: {
      marginRight: space.sm,
    },
    input: {
      flex: 1,
      minWidth: 0,
      paddingVertical: space.sm,
      fontSize: font.body,
      color: colors.text,
    },
    clearBtn: {
      minWidth: touchMin - space.sm,
      minHeight: touchMin - space.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    filterBtn: {
      width: touchMin,
      height: touchMin,
      borderRadius: touchMin / 2,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      ...floatShadow,
    },
    clearFiltersBtn: {
      width: touchMin,
      height: touchMin,
      borderRadius: touchMin / 2,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      ...floatShadow,
    },
    filterPressed: {
      opacity: opacity.pressed,
    },
    badge: {
      position: 'absolute',
      top: -space.xs,
      right: -space.xs,
      minWidth: 18,
      height: 18,
      borderRadius: radius.pill,
      paddingHorizontal: space.xs,
      backgroundColor: colors.text,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: colors.surface,
    },
    badgeText: {
      color: colors.background,
      fontSize: 10, // design-exempt: fits 18pt badge
      fontWeight: '700',
    },
  })
}
