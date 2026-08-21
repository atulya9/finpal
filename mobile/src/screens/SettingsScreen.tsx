import { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useNavigation } from '@react-navigation/native'
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs'
import { Ionicons } from '@expo/vector-icons'
import { AccountsScreen } from './AccountsScreen'
import { BudgetsScreen } from './BudgetsScreen'
import { CategoriesScreen } from './CategoriesScreen'
import { LabelsScreen } from './LabelsScreen'
import type { TabParamList } from '../navigation'
import { loadSettings, saveSettings, type AppSettings } from '../storage'
import { colors, font, space, touchMin } from '../theme'
import type { StartupView } from '../types'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  onStartupViewChange?: () => void
}

export function SettingsScreen({ onStartupViewChange }: Props) {
  const navigation =
    useNavigation<BottomTabNavigationProp<TabParamList, 'Settings'>>()
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [showCategories, setShowCategories] = useState(false)
  const [showAccounts, setShowAccounts] = useState(false)
  const [showBudgets, setShowBudgets] = useState(false)
  const [showLabels, setShowLabels] = useState(false)

  useEffect(() => {
    void loadSettings().then(setSettings)
  }, [])

  useAndroidBackPress(
    useCallback(() => {
      if (showCategories || showAccounts || showBudgets || showLabels) {
        return false
      }
      navigation.navigate('Activity')
      return true
    }, [navigation, showAccounts, showBudgets, showCategories, showLabels]),
  )

  const setStartup = useCallback(
    async (startupView: StartupView) => {
      const next = { startupView }
      setSettings(next)
      await saveSettings(next)
      onStartupViewChange?.()
    },
    [onStartupViewChange],
  )

  if (showCategories) {
    return <CategoriesScreen onBack={() => setShowCategories(false)} />
  }

  if (showAccounts) {
    return <AccountsScreen onBack={() => setShowAccounts(false)} />
  }

  if (showBudgets) {
    return <BudgetsScreen onBack={() => setShowBudgets(false)} />
  }

  if (showLabels) {
    return <LabelsScreen onBack={() => setShowLabels(false)} />
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.heading}>Customize</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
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

        <Pressable
          onPress={() => setShowCategories(true)}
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
          onPress={() => setShowAccounts(true)}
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
          onPress={() => setShowBudgets(true)}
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
          onPress={() => setShowLabels(true)}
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
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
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
  scroll: {
    paddingBottom: space.xl,
  },
  card: {
    marginHorizontal: space.lg,
    marginTop: space.lg,
    padding: space.lg,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: space.sm,
  },
  cardPressed: {
    opacity: 0.92,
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
    backgroundColor: colors.border,
    borderRadius: 12,
    padding: 3,
  },
  segmentBtn: {
    flex: 1,
    minHeight: touchMin - 4,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentOn: {
    backgroundColor: colors.surface,
  },
  segmentText: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.textMuted,
  },
  segmentTextOn: {
    color: colors.text,
  },
})
