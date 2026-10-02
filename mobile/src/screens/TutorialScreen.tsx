import { useCallback, useEffect } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { TOUR_ORDER, TOURS } from '../tour'
import { useTour } from '../TourContext'
import { updateSettings } from '../storage'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  onBack: () => void
}

export function TutorialScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const { start } = useTour()

  useEffect(() => {
    void updateSettings({ tutorialSeen: true })
  }, [])

  useAndroidBackPress(
    useCallback(() => {
      onBack()
      return true
    }, [onBack]),
  )

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back to customize"
        >
          <Ionicons name="chevron-back" size={22} color={colors.primary} />
          <Text style={styles.backText}>Customize</Text>
        </Pressable>
        <Text style={styles.heading}>Tutorial</Text>
        <Text style={styles.subheading}>
          Tap a topic and follow it on the real screen.
        </Text>
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        {TOUR_ORDER.map((id) => {
          const tour = TOURS[id]
          return (
            <Pressable
              key={id}
              onPress={() => start(id)}
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`Show me ${tour.title}`}
            >
              <Text style={styles.cardTitle}>{tour.title}</Text>
              <Text style={styles.cardBody}>{tour.summary}</Text>
              <View style={styles.showRow}>
                <Text style={styles.showText}>Show me</Text>
                <Ionicons name="arrow-forward" size={16} color={colors.primary} />
              </View>
            </Pressable>
          )
        })}
      </ScrollView>
    </SafeAreaView>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      paddingHorizontal: space.lg,
      paddingTop: space.sm,
      paddingBottom: space.lg,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: space.xs,
    },
    backBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      minHeight: touchMin - 8,
      marginLeft: -space.sm,
      paddingRight: space.sm,
    },
    backText: {
      fontSize: font.body,
      color: colors.primary,
      fontWeight: '600',
    },
    heading: {
      fontSize: font.title,
      fontWeight: '700',
      color: colors.text,
    },
    subheading: {
      fontSize: font.small,
      lineHeight: 18,
      color: colors.textMuted,
    },
    scroll: {
      paddingBottom: space.xl,
    },
    card: {
      marginHorizontal: space.lg,
      marginTop: space.lg,
      padding: space.lg,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      gap: space.sm,
    },
    cardTitle: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    cardBody: {
      fontSize: font.small,
      lineHeight: 20,
      color: colors.textMuted,
    },
    showRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.xs,
      marginTop: space.xs,
    },
    showText: {
      fontSize: font.small,
      fontWeight: '700',
      color: colors.primary,
    },
    pressed: {
      opacity: 0.92,
    },
  })
}
