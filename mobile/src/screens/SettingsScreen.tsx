import { useCallback, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Ionicons } from '@expo/vector-icons'
import type { SettingsStackParamList } from '../navigation'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { showTutorialPrompt } from '../onboarding'
import {
  loadSettings,
  updateSettings,
  type AppSettings,
} from '../storage'
import {
  font,
  radius,
  showAmoledOption,
  space,
  touchMin,
  type AppearancePreference,
  type ThemeColors,
} from '../theme'
import type { StartupView } from '../types'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  onStartupViewChange?: () => void
}

export function SettingsScreen({ onStartupViewChange }: Props) {
  const navigation =
    useNavigation<NativeStackNavigationProp<SettingsStackParamList, 'SettingsHome'>>()
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const { colors, styles } = useThemedStyles(makeStyles)
  const {
    appearance,
    amoled,
    scheme,
    setAppearance,
    setAmoled,
  } = useTheme()

  useFocusEffect(
    useCallback(() => {
      void loadSettings().then(setSettings)
    }, []),
  )

  const hideTutorialPrompt = useCallback(async () => {
    setSettings(await updateSettings({ tutorialPromptDismissed: true }))
  }, [])

  const openTutorial = useCallback(async () => {
    const next = await updateSettings({ tutorialSeen: true })
    setSettings(next)
    navigation.navigate('Tutorial')
  }, [navigation])

  useAndroidBackPress(
    useCallback(() => {
      navigation.getParent()?.navigate('Activity' as never)
      return true
    }, [navigation]),
  )

  const setStartup = useCallback(
    async (startupView: StartupView) => {
      const next = await updateSettings({ startupView })
      setSettings(next)
      onStartupViewChange?.()
    },
    [onStartupViewChange],
  )

  const showAmoled = showAmoledOption(appearance, scheme)

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.heading}>Customize</Text>
      </View>

      {settings && showTutorialPrompt(settings) ? (
        <View style={styles.prompt}>
          <Text style={styles.cardTitle}>Take a short tour</Text>
          <Text style={styles.cardBody}>
            Accounts, budgets, transfers, and how to log an expense.
          </Text>
          <View style={styles.promptActions}>
            <Pressable
              onPress={() => void openTutorial()}
              style={({ pressed }) => [
                styles.promptPrimary,
                pressed && styles.cardPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Show tutorial"
            >
              <Text style={styles.promptPrimaryText}>Show tutorial</Text>
            </Pressable>
            <Pressable
              onPress={() => void hideTutorialPrompt()}
              style={styles.promptQuiet}
              accessibilityRole="button"
              accessibilityLabel="Don't show again"
            >
              <Text style={styles.promptQuietText}>Don't show again</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <ScrollView style={styles.scrollView} contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Default startup view</Text>
          <Text style={styles.cardBody}>
            Choose what opens when you launch Finpal.
          </Text>
          <View style={styles.segment}>
            <Pressable
              onPress={() => void setStartup('entry')}
              style={[
                styles.segmentBtn,
                settings?.startupView === 'entry' && styles.segmentOn,
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  settings?.startupView === 'entry' && styles.segmentTextOn,
                ]}
              >
                Add expense
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void setStartup('activity')}
              style={[
                styles.segmentBtn,
                settings?.startupView === 'activity' && styles.segmentOn,
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  settings?.startupView === 'activity' &&
                    styles.segmentTextOn,
                ]}
              >
                Activity
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Appearance</Text>
          <Text style={styles.cardBody}>
            Light, dark, or match this phone. Dark can use true black for
            AMOLED screens.
          </Text>
          <View style={styles.segment}>
            {(
              [
                ['system', 'System'],
                ['light', 'Light'],
                ['dark', 'Dark'],
              ] as const satisfies ReadonlyArray<
                [AppearancePreference, string]
              >
            ).map(([value, label]) => (
              <Pressable
                key={value}
                onPress={() => setAppearance(value)}
                style={[
                  styles.segmentBtn,
                  appearance === value && styles.segmentOn,
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: appearance === value }}
              >
                <Text
                  style={[
                    styles.segmentText,
                    appearance === value && styles.segmentTextOn,
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
          {showAmoled ? (
            <Pressable
              onPress={() => setAmoled(!amoled)}
              style={styles.amoledRow}
              accessibilityRole="switch"
              accessibilityState={{ checked: amoled }}
            >
              <View style={styles.linkCopy}>
                <Text style={styles.cardTitle}>AMOLED black</Text>
                <Text style={styles.cardBody}>
                  True black background to save battery on OLED screens.
                </Text>
              </View>
              <View
                style={[styles.switchTrack, amoled && styles.switchTrackOn]}
              >
                <View
                  style={[styles.switchThumb, amoled && styles.switchThumbOn]}
                />
              </View>
            </Pressable>
          ) : null}
        </View>

        <Pressable
          onPress={() => navigation.navigate('Categories')}
          style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
          accessibilityRole="button"
          accessibilityLabel="Manage categories"
        >
          <View style={styles.linkRow}>
            <View style={styles.linkCopy}>
              <Text style={styles.cardTitle}>Categories</Text>
              <Text style={styles.cardBody}>
                Create, rename, or delete categories used on the entry screen.
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={20}
              color={colors.textMuted}
            />
          </View>
        </Pressable>

        <Pressable
          onPress={() => navigation.navigate('Accounts')}
          style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
          accessibilityRole="button"
          accessibilityLabel="Manage accounts"
        >
          <View style={styles.linkRow}>
            <View style={styles.linkCopy}>
              <Text style={styles.cardTitle}>Accounts</Text>
              <Text style={styles.cardBody}>
                Banks, cards, wallets, and cash. Create, rename, or delete.
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={20}
              color={colors.textMuted}
            />
          </View>
        </Pressable>

        <Pressable
          onPress={() => navigation.navigate('Budgets')}
          style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
          accessibilityRole="button"
          accessibilityLabel="Manage budgets"
        >
          <View style={styles.linkRow}>
            <View style={styles.linkCopy}>
              <Text style={styles.cardTitle}>Budgets</Text>
              <Text style={styles.cardBody}>
                Set monthly or overall spend caps by category.
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={20}
              color={colors.textMuted}
            />
          </View>
        </Pressable>

        <Pressable
          onPress={() => navigation.navigate('Labels')}
          style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
          accessibilityRole="button"
          accessibilityLabel="Manage labels"
        >
          <View style={styles.linkRow}>
            <View style={styles.linkCopy}>
              <Text style={styles.cardTitle}>Labels</Text>
              <Text style={styles.cardBody}>
                Extra names on a transaction. Create, rename, or delete.
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={20}
              color={colors.textMuted}
            />
          </View>
        </Pressable>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Privacy</Text>
          <Text style={styles.cardBody}>
            Manual transactions stay on this phone. Amounts are stored as
            integer paise. Nothing is uploaded. SMS access will be opt-in later.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>About</Text>
          <Text style={styles.cardBody}>
            Finpal mobile — tracker-first. Website calculators: finpal.site
          </Text>
        </View>

        <Pressable
          onPress={() => void openTutorial()}
          style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
          accessibilityRole="button"
          accessibilityLabel="Open tutorial"
        >
          <View style={styles.linkRow}>
            <View style={styles.linkCopy}>
              <Text style={styles.cardTitle}>Tutorial</Text>
              <Text style={styles.cardBody}>
                How to log, and how accounts, budgets, and transfers work.
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={20}
              color={colors.textMuted}
            />
          </View>
        </Pressable>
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
    paddingVertical: space.lg,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  heading: {
    fontSize: font.title,
    fontWeight: '700',
    color: colors.text,
  },
  scrollView: {
    flex: 1,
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
  cardPressed: {
    opacity: 0.92,
  },
  prompt: {
    marginHorizontal: space.lg,
    marginTop: space.lg,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.primaryMuted,
    gap: space.sm,
  },
  promptActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.xs,
  },
  promptPrimary: {
    minHeight: touchMin - 8,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promptPrimaryText: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  promptQuiet: {
    minHeight: touchMin - 8,
    paddingHorizontal: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promptQuietText: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.text,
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
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  linkCopy: {
    flex: 1,
    gap: space.xs,
  },
  segment: {
    flexDirection: 'row',
    marginTop: space.sm,
    backgroundColor: colors.segmentTrack,
    borderRadius: radius.lg,
    padding: 3,
  },
  segmentBtn: {
    flex: 1,
    minHeight: touchMin - 4,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentOn: {
    backgroundColor: colors.segmentFill,
  },
  segmentText: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.textMuted,
  },
  segmentTextOn: {
    color: colors.text,
  },
  amoledRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.sm,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  switchTrack: {
    width: 48,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.segmentTrack,
    padding: 3,
    justifyContent: 'center',
  },
  switchTrackOn: {
    backgroundColor: colors.primary,
  },
  switchThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.knob,
  },
  switchThumbOn: {
    alignSelf: 'flex-end',
    backgroundColor: colors.onPrimary,
  },
  })
}
