import { useEffect, type ComponentProps } from 'react'
import {
  BackHandler,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
import { font, opacity, radius, space, type ThemeColors } from '../theme'
import { ContentColumn } from '../ui/ContentColumn'
import { useThemedStyles } from '../ThemeContext'
import type { TrackingChoice } from '../gettingStarted'

type Props = {
  onChoose: (choice: TrackingChoice) => void
  /** The SMS disclosure or permission dialog is up. */
  busy?: boolean
}

const MARK = 80

/**
 * First launch, before the tabs: welcome plus "How do you want to track?".
 * The SMS disclosure is its own screen after this one. Android back picks manual.
 */
export function WelcomeScreen({ onChoose, busy = false }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const sms = Platform.OS === 'android'

  useEffect(() => {
    if (Platform.OS !== 'android') return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!busy) onChoose('manual')
      return true
    })
    return () => sub.remove()
  }, [busy, onChoose])

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
      <ContentColumn>
        <ScrollView style={styles.flex} contentContainerStyle={styles.scrollGrow}>
          <View style={styles.scroll}>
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
              <Text style={styles.title} accessibilityRole="header">
                Welcome to Finpal
              </Text>
              <Text style={styles.body}>
                Keep track of everyday expenses.{'\n'}
                Everything stays on this phone.
              </Text>
            </View>

            <Text style={styles.question}>How do you want to track?</Text>
            <View style={styles.choices}>
              <Choice
                icon="create-outline"
                title="Manual tracking"
                body="Type what you spend, like 500 coffee."
                onPress={() => onChoose('manual')}
                disabled={busy}
                colors={colors}
                styles={styles}
              />
              {sms ? (
                <Choice
                  icon="chatbubble-ellipses-outline"
                  title="Automatic, from bank texts"
                  body="Finpal reads bank SMS on this phone and adds them for you."
                  onPress={() => onChoose('sms')}
                  disabled={busy}
                  colors={colors}
                  styles={styles}
                />
              ) : null}
            </View>
            <Text style={styles.note}>You can change this later in Customize → Privacy.</Text>
          </View>
        </ScrollView>
      </ContentColumn>
    </SafeAreaView>
  )
}

function Choice({
  icon,
  title,
  body,
  onPress,
  disabled,
  colors,
  styles,
}: {
  icon: ComponentProps<typeof Ionicons>['name']
  title: string
  body: string
  onPress: () => void
  disabled: boolean
  colors: ThemeColors
  styles: ReturnType<typeof makeStyles>
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.choice,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={body}
      accessibilityState={{ disabled }}
    >
      <View style={styles.choiceIcon}>
        <Ionicons name={icon} size={24} color={colors.primary} />
      </View>
      <View style={styles.choiceCopy}>
        <Text style={styles.choiceTitle}>{title}</Text>
        <Text style={styles.choiceBody}>{body}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
    </Pressable>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: { flex: 1 },
    // The scroll view is bounded; the inner column grows and centers when short,
    // and grows past the window so a short landscape screen can scroll.
    scrollGrow: { flexGrow: 1 },
    scroll: {
      flexGrow: 1,
      justifyContent: 'center',
      paddingHorizontal: space.xl,
      paddingVertical: space.xl,
      gap: space.lg,
    },
    hero: {
      alignItems: 'center',
      gap: space.md,
      marginBottom: space.lg,
    },
    markWrap: {
      width: MARK,
      height: MARK,
      borderRadius: 18, // design-exempt: app-icon squircle, no control radius matches
      overflow: 'hidden',
      backgroundColor: colors.primary,
      marginBottom: space.sm,
    },
    mark: {
      width: MARK,
      height: MARK,
      borderRadius: 18, // design-exempt: app-icon squircle, no control radius matches
    },
    title: {
      fontSize: font.display,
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
    question: {
      fontSize: font.label,
      fontWeight: '600',
      color: colors.text,
    },
    choices: {
      gap: space.md,
    },
    choice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      padding: space.lg,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    choiceIcon: {
      width: 44,
      height: 44,
      borderRadius: radius.pill,
      backgroundColor: colors.primaryMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    choiceCopy: {
      flex: 1,
      gap: space.xs,
    },
    choiceTitle: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    choiceBody: {
      fontSize: font.small,
      lineHeight: 18,
      color: colors.textMuted,
    },
    note: {
      fontSize: font.small,
      lineHeight: 18,
      textAlign: 'center',
      color: colors.textMuted,
    },
    pressed: {
      opacity: opacity.pressed,
    },
    disabled: {
      opacity: opacity.disabled,
    },
  })
}
