import { useCallback, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useFocusEffect } from '@react-navigation/native'
import { font, opacity, radius, space, type ThemeColors } from '../theme'
import { BackButton, Card } from '../ui'
import { useThemedStyles } from '../ThemeContext'
import { tourBadge, toursBySection, type TourSectionGroup } from '../tour'
import { useTour } from '../TourContext'
import { updateSettings } from '../storage'
import { readSmsAccess } from '../sms/permissions'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  onBack: () => void
}

export function ToursScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const { start } = useTour()
  // Without SMS until access is read, so the list never opens empty.
  const [groups, setGroups] = useState<TourSectionGroup[]>(() => toursBySection(false))
  const [seen, setSeen] = useState<Record<string, number> | null>(null)

  useFocusEffect(
    useCallback(() => {
      let alive = true
      void updateSettings({ tourSeen: true })
        .then((settings) => {
          if (alive) setSeen(settings.toursSeen)
        })
        .catch(() => {})
      void readSmsAccess()
        .then((access) => {
          if (alive) setGroups(toursBySection(access.receive && access.read))
        })
        .catch(() => {})
      return () => {
        alive = false
      }
    }, []),
  )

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
        <Text style={styles.subheading}>Short tours on the real screen. Tap one to start.</Text>
      </View>
      <ScrollView style={styles.fill} contentContainerStyle={styles.scroll}>
        {groups.map((section) => (
          <View key={section.id} style={styles.section}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            {section.tours.map((tour) => {
              // No pills until settings load, so returning users don't see a flash of New.
              const badge = seen ? tourBadge(tour.id, seen) : null
              const badgeLabel = badge === 'new' ? 'New' : badge === 'updated' ? 'Updated' : null
              return (
                <Pressable
                  key={tour.id}
                  onPress={() => start(tour.id, { fromList: true })}
                  style={({ pressed }) => [pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={
                    badgeLabel
                      ? `Start ${tour.title} tour, ${badgeLabel}`
                      : `Start ${tour.title} tour`
                  }
                >
                  <Card style={styles.tourCard}>
                    <View style={styles.titleRow}>
                      <Text style={styles.cardTitle}>{tour.title}</Text>
                      {badgeLabel ? (
                        <View style={styles.pill}>
                          <Text style={styles.pillText}>{badgeLabel}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.cardBody}>{tour.summary}</Text>
                    <View style={styles.showRow}>
                      <Text style={styles.showText}>Start</Text>
                      <Ionicons name="arrow-forward" size={16} color={colors.primary} />
                    </View>
                  </Card>
                </Pressable>
              )
            })}
          </View>
        ))}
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
    fill: { flex: 1 },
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
    section: {
      marginTop: space.lg,
      marginHorizontal: space.lg,
      gap: space.sm,
    },
    sectionTitle: {
      fontSize: font.small,
      fontWeight: '600',
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
      marginHorizontal: space.xs,
    },
    tourCard: {
      gap: space.sm,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
    },
    cardTitle: {
      flex: 1,
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    pill: {
      borderRadius: radius.pill,
      backgroundColor: colors.primaryMuted,
      paddingHorizontal: space.sm,
      paddingVertical: space.xxs,
    },
    pillText: {
      fontSize: font.caption,
      fontWeight: '700',
      color: colors.primary,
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
