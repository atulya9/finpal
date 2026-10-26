import { useCallback, useEffect } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { font, opacity, space, type ThemeColors } from '../theme'
import { BackButton, Card } from '../ui'
import { useThemedStyles } from '../ThemeContext'
import { TOUR_ORDER, TOURS } from '../tour'
import { useTour } from '../TourContext'
import { updateSettings } from '../storage'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  onBack: () => void
}

export function ToursScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const { start } = useTour()

  useEffect(() => {
    void updateSettings({ tourSeen: true })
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
        <BackButton label="Customize" onPress={onBack} />
        <Text style={styles.heading}>Tours</Text>
        <Text style={styles.subheading}>
          Short tours on the real screen. Tap one to start.
        </Text>
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        {TOUR_ORDER.map((id) => {
          const tour = TOURS[id]
          return (
            <Pressable
              key={id}
              onPress={() => start(id, { fromList: true })}
              style={({ pressed }) => [styles.tourPress, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`Start ${tour.title} tour`}
            >
              <Card style={styles.tourCard}>
                <Text style={styles.cardTitle}>{tour.title}</Text>
                <Text style={styles.cardBody}>{tour.summary}</Text>
                <View style={styles.showRow}>
                  <Text style={styles.showText}>Start</Text>
                  <Ionicons name="arrow-forward" size={16} color={colors.primary} />
                </View>
              </Card>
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
    tourPress: {
      marginHorizontal: space.lg,
      marginTop: space.lg,
    },
    tourCard: {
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
      opacity: opacity.pressed,
    },
  })
}
