import { type BottomTabBarProps } from '@react-navigation/bottom-tabs'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useThemedStyles } from '../ThemeContext'
import { font, touchMin, type ThemeColors } from '../theme'

/** Horizontally scrollable bottom tab bar (many tabs later). */
export function ScrollableTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets()
  const { colors, styles } = useThemedStyles(makeStyles)

  return (
    <View
      style={[
        styles.wrap,
        {
          paddingBottom: Math.max(insets.bottom, 8),
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        keyboardShouldPersistTaps="handled"
        bounces
      >
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key]!
          const label =
            typeof options.tabBarLabel === 'string'
              ? options.tabBarLabel
              : typeof options.title === 'string'
                ? options.title
                : route.name
          const focused = state.index === index
          const color = focused ? colors.primary : colors.tabInactive
          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            })
            if (!focused && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params)
            }
          }

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              style={styles.item}
              accessibilityRole="button"
              accessibilityState={focused ? { selected: true } : {}}
            >
              {options.tabBarIcon?.({
                focused,
                color,
                size: 22,
              })}
              <Text style={[styles.label, { color }]} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          )
        })}
      </ScrollView>
    </View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    wrap: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      // Grow so few tabs center; overflow scrolls when many tabs
      flexGrow: 1,
      justifyContent: 'center',
      paddingHorizontal: 8,
      minHeight: touchMin + 12,
    },
    item: {
      minWidth: 88,
      minHeight: touchMin + 8,
      paddingHorizontal: 16,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
    },
    label: {
      fontSize: font.caption,
      fontWeight: '600',
    },
  })
}
