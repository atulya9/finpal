import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { space } from '../theme'
import { modalOrientations, wideColumnStyle } from '../ui/ContentColumn'
import { useTheme } from '../ThemeContext'

type Props = {
  visible: boolean
  onRequestClose: () => void
  children: ReactNode
  /** Called once the enter animation has finished (e.g. focus a field). */
  onShown?: () => void
  /** Called once the exit animation has finished. */
  onHidden?: () => void
  accessibilityLabel?: string
}

export function FadeScaleModal({
  visible,
  onRequestClose,
  children,
  onShown,
  onHidden,
  accessibilityLabel,
}: Props) {
  const [shown, setShown] = useState(visible)
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current
  const onShownRef = useRef(onShown)
  const onHiddenRef = useRef(onHidden)
  onShownRef.current = onShown
  onHiddenRef.current = onHidden

  useEffect(() => {
    if (visible) setShown(true)
    Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 200 : 160,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (!finished) return
      if (visible) onShownRef.current?.()
      else {
        onHiddenRef.current?.()
        setShown(false)
      }
    })
  }, [progress, visible])

  const { colors } = useTheme()
  const insets = useSafeAreaInsets()

  if (!shown) return null

  const card = (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.center,
        wideColumnStyle,
        {
          opacity: progress,
          transform: [
            {
              scale: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [0.96, 1],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  )

  return (
    <Modal
      visible
      transparent
      animationType="none"
      supportedOrientations={modalOrientations}
      onRequestClose={onRequestClose}
    >
      <View
        style={[styles.root, { paddingLeft: insets.left, paddingRight: insets.right }]}
        accessibilityLabel={accessibilityLabel}
      >
        <Animated.View
          pointerEvents={visible ? 'auto' : 'none'}
          style={[styles.backdropFill, { backgroundColor: colors.overlay, opacity: progress }]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onRequestClose}
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
          />
        </Animated.View>
        {Platform.OS === 'ios' ? (
          <KeyboardAvoidingView behavior="padding" style={styles.avoid} pointerEvents="box-none">
            {card}
          </KeyboardAvoidingView>
        ) : (
          card
        )}
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
  },
  backdropFill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  avoid: {
    flex: 1,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
})
