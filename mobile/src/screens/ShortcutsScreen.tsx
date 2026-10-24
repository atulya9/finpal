import { useCallback, useEffect, useState } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import {
  AppState,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { getDb, waitForDbIdle } from '../db/client'
import { applyIncomingSms } from '../sms/applySms'
import { latestShortcutEventAt, seenSmsBody } from '../sms/events'
import { subscribeSms } from '../sms/inbox'
import {
  describeShortcutAdd,
  describeShortcutStatus,
  shortcutIncoming,
  shortcutMisses,
  shortcutSetupSteps,
  type ShortcutAddStatus,
} from '../sms/shortcut'
import { formatWhenRelative } from '../format'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { BackButton, Button } from '../ui'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = { onBack: () => void }

/** Simulator captures of each setup step, in `shortcutSetupSteps()` order. */
const STEP_IMAGES = [
  require('../../assets/shortcuts/step-1.png'),
  require('../../assets/shortcuts/step-2.png'),
  require('../../assets/shortcuts/step-3.png'),
  require('../../assets/shortcuts/step-4.png'),
  require('../../assets/shortcuts/step-5.png'),
] as const

export function ShortcutsScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ShortcutAddStatus | null>(null)
  const [openHint, setOpenHint] = useState<string | null>(null)
  const [step, setStep] = useState(0)
  const [lastAt, setLastAt] = useState<number | null>(null)
  const canAdd = draft.trim().length > 0 && !busy
  const steps = shortcutSetupSteps()
  const current = steps[step]
  const onLastStep = step === steps.length - 1

  const refreshStatus = useCallback(async () => {
    try {
      setLastAt(await latestShortcutEventAt(await getDb()))
    } catch {
      // Status is a hint; keep the last value.
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      void refreshStatus()
    }, [refreshStatus]),
  )

  // Coming back from Shortcuts, or a text arriving while this screen is open,
  // queues a drain. Read the status once that write has finished.
  useEffect(() => {
    const afterCapture = () => {
      setTimeout(() => {
        void waitForDbIdle()
          .catch(() => undefined)
          .then(refreshStatus)
      }, 0)
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') afterCapture()
    })
    const sms = subscribeSms(afterCapture)
    return () => {
      sub.remove()
      sms?.remove()
    }
  }, [refreshStatus])

  useAndroidBackPress(
    useCallback(() => {
      onBack()
      return true
    }, [onBack]),
  )

  const openShortcuts = useCallback(async () => {
    try {
      await Linking.openURL('shortcuts://')
      setOpenHint(null)
    } catch {
      setOpenHint('Open the Shortcuts app from the Home Screen.')
    }
  }, [])

  const addText = useCallback(async () => {
    const message = shortcutIncoming(draft, '', Date.now())
    if (!message || busy) return
    setBusy(true)
    try {
      // A Shortcut delivery of the same text has a different id, so match the text.
      if (await seenSmsBody(await getDb(), message.body)) {
        setResult('unchanged')
        return
      }
      const booked = await applyIncomingSms(message)
      setResult(booked ? 'added' : 'unchanged')
      if (booked) {
        setDraft('')
        void refreshStatus()
      }
    } catch {
      setResult('failed')
    } finally {
      setBusy(false)
    }
  }, [busy, draft, refreshStatus])

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <BackButton label="Customize" onPress={onBack} />
        <Text style={styles.heading}>Shortcuts</Text>
        <Text style={styles.subheading}>
          iPhone does not let an app read Messages. A Shortcut can pass a new bank text when it
          arrives. Nothing is uploaded.
        </Text>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.lead}>About five minutes, once.</Text>
          <Text style={styles.section}>Set up</Text>
          <View style={styles.card}>
            <Text style={styles.stepCount} accessibilityLiveRegion="polite">
              Step {step + 1} of {steps.length}
            </Text>
            <Text style={styles.stepTitle} accessibilityRole="header">
              {current.title}
            </Text>
            <Text style={styles.stepText}>{current.body}</Text>
            {STEP_IMAGES[step] ? (
              <Image
                source={STEP_IMAGES[step]}
                style={[styles.stepImage, { borderColor: colors.border }]}
                resizeMode="contain"
                accessibilityLabel={`Shortcuts app: ${current.title}`}
              />
            ) : null}
            <View style={styles.stepNav}>
              <Button
                variant="secondary"
                label="Back"
                disabled={step === 0}
                style={styles.stepNavButton}
                onPress={() => setStep((s) => Math.max(0, s - 1))}
              />
              <Button
                label={onLastStep ? 'Start over' : 'Next'}
                style={styles.stepNavButton}
                onPress={() => setStep((s) => (onLastStep ? 0 : s + 1))}
              />
            </View>
            <Pressable
              onPress={() => void openShortcuts()}
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Open Shortcuts"
            >
              <Text style={styles.linkText}>Open Shortcuts</Text>
            </Pressable>
            {openHint ? <Text style={styles.note}>{openHint}</Text> : null}
          </View>

          {onLastStep || lastAt != null ? (
            <View style={[styles.card, styles.statusCard]}>
              <View style={[styles.statusDot, lastAt != null && styles.statusDotOn]} />
              <Text style={styles.stepText}>
                {describeShortcutStatus(lastAt, formatWhenRelative)}
              </Text>
            </View>
          ) : null}

          <Text style={styles.section}>If a text does not arrive</Text>
          <View style={styles.card}>
            {shortcutMisses().map((line) => (
              <Text key={line} style={styles.body}>
                {line}
              </Text>
            ))}
          </View>

          <Text style={styles.section}>Paste a text</Text>
          <View style={styles.card}>
            <Text style={styles.body}>
              For a text the Shortcut missed. Finpal asks you to confirm it, because the bank header
              is not in the paste.
            </Text>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Paste the bank text"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              multiline
              textAlignVertical="top"
              autoCapitalize="sentences"
              autoCorrect={false}
              accessibilityLabel="Bank text"
            />
            <Pressable
              onPress={() => void addText()}
              disabled={!canAdd}
              style={({ pressed }) => [
                styles.primary,
                !canAdd && styles.primaryDisabled,
                pressed && canAdd && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Add text"
              accessibilityState={{ disabled: !canAdd }}
            >
              <Text style={styles.primaryText}>{busy ? 'Adding…' : 'Add text'}</Text>
            </Pressable>
            {result ? <Text style={styles.result}>{describeShortcutAdd(result)}</Text> : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: { flex: 1 },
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
      color: colors.textMuted,
      lineHeight: 18,
    },
    scroll: {
      paddingBottom: space.xl,
    },
    lead: {
      marginHorizontal: space.lg,
      marginTop: space.lg,
      color: colors.textMuted,
      fontSize: font.small,
      lineHeight: 20,
    },
    section: {
      marginTop: space.lg,
      marginBottom: space.sm,
      marginHorizontal: space.lg + 4,
      color: colors.textMuted,
      fontSize: font.small,
      fontWeight: '700',
    },
    card: {
      marginHorizontal: space.lg,
      padding: space.lg,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      gap: space.md,
    },
    stepCount: {
      fontSize: font.caption,
      fontWeight: '600',
      color: colors.textMuted,
    },
    stepTitle: {
      fontSize: font.body,
      fontWeight: '700',
      color: colors.text,
    },
    stepImage: {
      alignSelf: 'center',
      height: 360,
      aspectRatio: 540 / 1174,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
    },
    stepNav: {
      flexDirection: 'row',
      gap: space.sm,
    },
    stepNavButton: {
      flex: 1,
    },
    link: {
      minHeight: touchMin,
      alignItems: 'center',
      justifyContent: 'center',
    },
    linkText: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.primary,
    },
    statusCard: {
      marginTop: space.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
    },
    statusDot: {
      width: 8,
      height: 8,
      borderRadius: radius.pill,
      backgroundColor: colors.textMuted,
    },
    statusDotOn: {
      backgroundColor: colors.primary,
    },
    stepText: {
      flex: 1,
      fontSize: font.small,
      lineHeight: 20,
      color: colors.text,
    },
    body: {
      fontSize: font.small,
      lineHeight: 20,
      color: colors.text,
    },
    primary: {
      minHeight: touchMin,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: space.md,
    },
    primaryDisabled: {
      opacity: 0.4,
    },
    pressed: {
      opacity: 0.92,
    },
    primaryText: {
      fontSize: font.small,
      fontWeight: '600',
      color: colors.onPrimary,
    },
    note: {
      fontSize: font.small,
      lineHeight: 20,
      color: colors.textMuted,
    },
    input: {
      minHeight: 120,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: space.md,
      fontSize: font.body,
      lineHeight: 22,
      color: colors.text,
      backgroundColor: colors.background,
    },
    result: {
      fontSize: font.small,
      lineHeight: 20,
      color: colors.text,
    },
  })
}
