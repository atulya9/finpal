import type { ReactNode } from 'react'
import {
  StyleSheet,
  View,
  type ModalProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { contentMaxWidth } from '../theme'
import { useTheme } from '../ThemeContext'

/**
 * iOS `Modal` defaults to portrait. Sheets must list landscape or a rotated
 * phone keeps the dialog locked while the app turns.
 */
export const modalOrientations: NonNullable<ModalProps['supportedOrientations']> = [
  'portrait',
  'portrait-upside-down',
  'landscape',
  'landscape-left',
  'landscape-right',
]

/** Caps a sheet or card. Wider than a phone, so portrait is unchanged. */
export const wideColumnStyle = {
  width: '100%' as const,
  maxWidth: contentMaxWidth,
  alignSelf: 'center' as const,
}

/** Centers page content. `flex: 1` so a screen under it still fills the window. */
export function ContentColumn({
  children,
  style,
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  return <View style={[styles.column, style]}>{children}</View>
}

/**
 * Side cutouts plus the readable column. Wrap a tab scene with this.
 * The tab bar stays outside so it can keep its own bottom inset.
 */
export function SceneFrame({ children }: { children: ReactNode }) {
  const { colors } = useTheme()
  return (
    <SafeAreaView
      edges={['left', 'right']}
      style={[styles.frame, { backgroundColor: colors.background }]}
    >
      <ContentColumn>{children}</ContentColumn>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  frame: { flex: 1 },
  column: {
    flex: 1,
    width: '100%',
    maxWidth: contentMaxWidth,
    alignSelf: 'center',
  },
})
