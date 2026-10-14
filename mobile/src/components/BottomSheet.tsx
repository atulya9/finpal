import type { ReactNode } from 'react'
import { Modal, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { radius, space, type ThemeColors } from '../theme'
import { useTheme, useThemedStyles } from '../ThemeContext'

type Props = {
  visible: boolean
  onClose: () => void
  children: ReactNode
}

/** Compact sheet over the current screen. It hugs its content and clears the system bar. */
export function BottomSheet({ visible, onClose, children }: Props) {
  const insets = useSafeAreaInsets()
  const { colors } = useTheme()
  const { styles } = useThemedStyles(makeStyles)

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      presentationStyle="overFullScreen"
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
            { paddingBottom: Math.max(insets.bottom, space.md) + space.sm },
          ]}
        >
          <View style={styles.grab} />
          {children}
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
