import { useEffect } from 'react'
import {
  BackHandler,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
import { font, space, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'

type Props = {
  onDone: () => void
}

const MARK = 96

/**
 * First launch, before the tabs. The arrow opens the entry field.
 * Android back does the same.
 */
export function StartScreen({ onDone }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)

  useEffect(() => {
    if (Platform.OS !== 'android') return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onDone()
      return true
    })
    return () => sub.remove()
  }, [onDone])

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.hero}>
        <View style={styles.markWrap}>
          <Image
            source={require('../../assets/icon.png')}
            style={styles.mark}
            resizeMode="cover"
            accessibilityLabel="Finpal"
            accessibilityIgnoresInvertColors
          />
        </View>
        <View style={styles.copy}>
          <Text style={styles.title} accessibilityRole="header">
            Welcome to Finpal
          </Text>
          <Text style={styles.body}>
            Keep track of everyday expenses.{'\n'}
            Everything stays private
          </Text>
        </View>
      </View>
      <View style={styles.footer}>
        <Pressable
          onPress={onDone}
          style={({ pressed }) => [styles.next, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Continue"
        >
          <Ionicons name="arrow-forward" size={26} color={colors.onPrimary} />
        </Pressable>
      </View>
    </SafeAreaView>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    hero: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: space.xl,
      gap: space.xl,
    },
    markWrap: {
      width: MARK,
      height: MARK,
      borderRadius: 22,
      overflow: 'hidden',
      backgroundColor: colors.primary,
    },
    mark: {
      width: MARK,
      height: MARK,
      borderRadius: 22,
    },
    copy: {
      alignItems: 'center',
      gap: space.md,
      maxWidth: 320,
    },
    title: {
      fontSize: 32,
      lineHeight: 38,
      fontWeight: '700',
      textAlign: 'center',
      color: colors.text,
    },
    body: {
      fontSize: font.body,
      lineHeight: 24,
      textAlign: 'center',
      color: colors.textMuted,
    },
    footer: {
      alignItems: 'center',
      paddingTop: space.sm,
      paddingBottom: space.xl,
    },
    next: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: {
      opacity: 0.92,
    },
  })
}
