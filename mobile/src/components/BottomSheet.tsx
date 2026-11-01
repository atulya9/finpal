import { useCallback, type ReactNode } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { radius, space, type ThemeColors } from '../theme'
import { modalOrientations, wideColumnStyle } from '../ui/ContentColumn'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  visible: boolean
  onClose: () => void
  children: ReactNode
  /** Scroll the content when it outgrows the sheet (short screens, large text). Off for sheets that scroll their own list. */
  scroll?: boolean
  /**
   * Draw inside the current screen instead of a full-screen modal, so the tab
   * bar stays visible. Render it last in the screen's root view.
   */
  inline?: boolean
}

/** Compact sheet over the current screen. It hugs its content and clears the system bar. */
export function BottomSheet({ visible, onClose, children, scroll = false, inline = false }: Props) {
  const insets = useSafeAreaInsets()
  const { colors } = useTheme()
  const { styles } = useThemedStyles(makeStyles)

  // A modal gets Android back from onRequestClose; an inline sheet must ask.
  useAndroidBackPress(
    useCallback(() => {
      if (!inline || !visible) return false
      onClose()
      return true
    }, [inline, onClose, visible]),
  )

  const body = (
    <>
      <View style={styles.grab} />
      {scroll ? (
        <ScrollView
          style={styles.scroll}
          alwaysBounceVertical={false}
          showsVerticalScrollIndicator
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : (
        children
      )}
    </>
  )

  if (inline) {
    if (!visible) return null
    // The tab bar already clears the system inset, so no safe-area padding here.
    return (
      <Animated.View
        style={[StyleSheet.absoluteFill, styles.root]}
        entering={FadeIn.duration(180)}
        exiting={FadeOut.duration(150)}
      >
        <Pressable
          style={[styles.backdrop, { backgroundColor: colors.overlay }]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        />
        <View
          style={[styles.sheet, { paddingBottom: space.md + space.sm }]}
          accessibilityViewIsModal
        >
          {body}
        </View>
      </Animated.View>
    )
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      presentationStyle="overFullScreen"
      supportedOrientations={modalOrientations}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Pressable
          style={[styles.backdrop, { backgroundColor: colors.overlay }]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        />
        <View
          style={[
            styles.sheet,
            wideColumnStyle,
            {
              paddingBottom: Math.max(insets.bottom, space.md) + space.sm,
              paddingLeft: Math.max(space.lg, insets.left),
              paddingRight: Math.max(space.lg, insets.right),
            },
          ]}
        >
          {body}
        </View>
      </View>
    </Modal>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFill,
    },
    sheet: {
      flexGrow: 0,
      maxHeight: '80%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      paddingHorizontal: space.lg,
    },
    scroll: {
      flexGrow: 0,
      flexShrink: 1,
    },
    grab: {
      alignSelf: 'center',
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      marginTop: space.sm,
      marginBottom: space.md,
    },
  })
}
