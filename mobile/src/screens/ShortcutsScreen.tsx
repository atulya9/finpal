import { useCallback, useState } from 'react'
import {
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
import { Ionicons } from '@expo/vector-icons'
import { getDb } from '../db/client'
import { applyIncomingSms } from '../sms/applySms'
import { seenSmsBody } from '../sms/events'
import {
  describeShortcutAdd,
  shortcutIncoming,
  shortcutMisses,
  shortcutSetupSteps,
  type ShortcutAddStatus,
} from '../sms/shortcut'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = { onBack: () => void }

export function ShortcutsScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ShortcutAddStatus | null>(null)
  const [openHint, setOpenHint] = useState<string | null>(null)
  const canAdd = draft.trim().length > 0 && !busy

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
      if (booked) setDraft('')
    } catch {
      setResult('failed')
    } finally {
      setBusy(false)
    }
  }, [busy, draft])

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
        <Text style={styles.heading}>Shortcuts</Text>
        <Text style={styles.subheading}>
          iPhone does not let an app read Messages. A Shortcut can pass a new
          bank text when it arrives. Nothing is uploaded.
        </Text>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.lead}>About five minutes, once.</Text>
          <Text style={styles.section}>Set up</Text>
          <View style={styles.card}>
            {shortcutSetupSteps().map((step, index) => (
              <View key={step} style={styles.step}>
                <Text style={styles.stepIndex}>{index + 1}</Text>
                <Text style={styles.stepText}>{step}</Text>
              </View>
            ))}
            <Pressable
              onPress={() => void openShortcuts()}
              style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Open Shortcuts"
            >
              <Text style={styles.primaryText}>Open Shortcuts</Text>
            </Pressable>
            {openHint ? <Text style={styles.note}>{openHint}</Text> : null}
          </View>

          <Text style={styles.section}>If a text does not arrive</Text>
          <View style={styles.card}>
            {shortcutMisses().map((line) => (
              <Text key={line} style={styles.body}>{line}</Text>
            ))}
          </View>

          <Text style={styles.section}>Paste a text</Text>
          <View style={styles.card}>
            <Text style={styles.body}>
              For a text the Shortcut missed. Finpal asks you to confirm it,
              because the bank header is not in the paste.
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
    step: {
      flexDirection: 'row',
      gap: space.sm,
    },
    stepIndex: {
      width: 18,
      fontSize: font.small,
      fontWeight: '700',
      color: colors.primary,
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
