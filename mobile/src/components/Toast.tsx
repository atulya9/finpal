import { useEffect, useRef } from 'react'
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { useToast, useToastState } from '../ToastContext'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import type { Toast as ToastData } from '../toast'

/** Row height padding inside ScrollableTabBar, kept in sync with it. */
const TAB_BAR_ROW_PAD = 12

const floatShadow = Platform.select({
  ios: {
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
  },
  default: {
    elevation: 5,
  },
})

/** Bottom-anchored pill above the tab bar: one message, optional action. */
export function Toast() {
  const toast = useToastState()
  const insets = useSafeAreaInsets()
  const { styles } = useThemedStyles(makeStyles)

  // Same math as ScrollableTabBar's wrap: safe-area padding + row height,
  // then float a step above it.
  const bottom =
    Math.max(insets.bottom, 8) + touchMin + TAB_BAR_ROW_PAD + space.xs + (toast?.lift ?? 0)

  return (
    <View
      pointerEvents="box-none"
      style={[styles.root, { bottom, left: insets.left, right: insets.right }]}
    >
      {toast ? <ToastPill key={toast.id} toast={toast} /> : null}
    </View>
  )
}

function ToastPill({ toast }: { toast: ToastData }) {
  const { colors, scheme } = useTheme()
  const { styles } = useThemedStyles(makeStyles)
  const { dismiss } = useToast()
  const entrance = useRef(new Animated.Value(0)).current

  useEffect(() => {
    const anim = Animated.timing(entrance, {
      toValue: 1,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    })
    anim.start()
    return () => anim.stop()
  }, [entrance])

  const onAction = () => {
    toast.onAction?.()
    dismiss()
  }

  return (
    <Animated.View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.pill,
        // The factory carries the inverted (dark) look; dark themes swap in
        // a muted surface with a hairline so AMOLED black separates it.
        scheme === 'light'
          ? null
          : {
              backgroundColor: colors.surfaceMuted,
              borderColor: colors.border,
            },
        {
          opacity: entrance,
          transform: [
            {
              translateY: entrance.interpolate({
                inputRange: [0, 1],
                outputRange: [8, 0],
              }),
            },
          ],
        },
      ]}
    >
      <Text
        style={[styles.message, { color: scheme === 'light' ? colors.background : colors.text }]}
      >
        {toast.message}
      </Text>
      {toast.actionLabel ? (
        <Pressable
          onPress={onAction}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={toast.actionLabel}
        >
          <Text
            style={[
              styles.actionText,
              {
                color: scheme === 'light' ? colors.primaryMuted : colors.primary,
              },
            ]}
          >
            {toast.actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </Animated.View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: {
      position: 'absolute',
      left: 0,
      right: 0,
      // Above the screens and the tour overlay (20 / 24) on Android too.
      zIndex: 30,
      elevation: 30,
    },
    pill: {
      marginHorizontal: space.lg,
      minHeight: touchMin,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      paddingLeft: space.lg,
      paddingRight: space.xs,
      borderRadius: radius.pill,
      // Inverted surface, matching the strong ink-on-surface chrome elsewhere.
      backgroundColor: colors.text,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.text,
      ...floatShadow,
    },
    message: {
      flex: 1,
      fontSize: font.small,
      fontWeight: '600',
      color: colors.background,
    },
    action: {
      minHeight: touchMin,
      justifyContent: 'center',
      paddingHorizontal: space.md,
    },
    actionText: {
      fontSize: font.small,
      fontWeight: '700',
      color: colors.primaryMuted,
    },
    pressed: {
      opacity: 0.88,
    },
  })
}
