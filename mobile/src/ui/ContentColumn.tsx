import type { ReactNode } from 'react'
import { StyleSheet, View, type ModalProps, type StyleProp, type ViewStyle } from 'react-native'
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
 * Side cutouts plus the readable column. Wrap one screen, never a navigator.
 * A native stack has to stay full width so the iOS edge swipe starts at the
 * screen edge. The frame background fills the window, so the gutters stay
 * opaque while that screen slides.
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

/** `layout` / `screenLayout` for a single screen. Do not pass this to a navigator that hosts a stack. */
export function sceneLayout({ children }: { children: ReactNode }) {
  return <SceneFrame>{children}</SceneFrame>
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
