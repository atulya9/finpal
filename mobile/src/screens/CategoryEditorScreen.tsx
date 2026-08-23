import { useCallback, useMemo, useState } from 'react'
import {
  Alert,
  KeyboardAvoidingView,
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
import { firstGrapheme, graphemes } from '../db/util'
import { namesMatch, normalizeName } from '../parseEntry'
import {
  createCategory,
  updateCategory,
  type CategoryRecord,
} from '../storage'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

/** Keep a single grapheme. Appending replaces the current one (new pick). */
function constrainEmoji(next: string, prev: string): string {
  const parts = graphemes(next)
  if (parts.length === 0) return ''
  if (parts.length === 1) return parts[0]!
  if (prev && next.startsWith(prev)) return parts[parts.length - 1]!
  return firstGrapheme(next) ?? ''
}

const EMOJI_SUGGESTIONS = [
  '🛍️',
  '🛒',
  '🚕',
  '🍽️',
  '📄',
  '📦',
  '🏠',
  '💊',
  '🎬',
  '⚡',
] as const

type Props = {
  mode: { kind: 'create' } | { kind: 'edit'; category: CategoryRecord }
  existing: CategoryRecord[]
  onBack: () => void
  onSaved: (next: CategoryRecord[]) => void
}

export function CategoryEditorScreen({
  mode,
  existing,
  onBack,
  onSaved,
}: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const editing = mode.kind === 'edit' ? mode.category : null
  const [name, setName] = useState(editing?.name ?? '')
  const [emoji, setEmoji] = useState(editing?.emoji ?? '')

  const title = editing ? 'Edit category' : 'New category'

  useAndroidBackPress(
    useCallback(() => {
      onBack()
      return true
    }, [onBack]),
  )

  const otherNames = useMemo(() => {
    const skip = editing?.name
    return existing
      .map((c) => c.name)
      .filter((n) => !skip || !namesMatch(n, skip))
  }, [editing?.name, existing])

  async function save() {
    const key = normalizeName(name)
    if (!key) {
      Alert.alert('Category', 'Enter a non-empty category name.')
      return
    }

    const input = {
      name: key,
      emoji: emoji.trim() ? emoji : null,
      kind: editing?.kind ?? ('either' as const),
    }

    if (!editing) {
      if (otherNames.some((n) => namesMatch(n, key))) {
        Alert.alert('Category', `"${key}" already exists.`)
        return
      }
      onSaved(await createCategory(input))
      return
    }

    if (otherNames.some((n) => namesMatch(n, key))) {
      Alert.alert(
        'Merge categories?',
        `"${key}" already exists. Save will merge "${editing.name}" into "${key}" on past transactions.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Merge',
            style: 'destructive',
            onPress: () => {
              void updateCategory(editing.name, input).then(onSaved)
            },
          },
        ],
      )
      return
    }

    onSaved(await updateCategory(editing.name, input))
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back to categories"
        >
          <Ionicons name="chevron-back" size={22} color={colors.primary} />
          <Text style={styles.backText}>Categories</Text>
        </Pressable>
        <Text style={styles.heading}>{title}</Text>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.field}>
            <Text style={styles.label}>Emoji</Text>
            <Text style={styles.hint}>
              Optional. One emoji, shown next to the name.
            </Text>
            <TextInput
              value={emoji}
              onChangeText={(next) => setEmoji(constrainEmoji(next, emoji))}
              style={styles.emojiInput}
              autoCorrect={false}
              autoCapitalize="none"
            />
            <View style={styles.emojiRow}>
              {EMOJI_SUGGESTIONS.map((item) => (
                <Pressable
                  key={item}
                  onPress={() => setEmoji(item)}
                  style={[
                    styles.emojiChip,
                    emoji === item && styles.emojiChipOn,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Use ${item}`}
                >
                  <Text style={styles.emojiChipText}>{item}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="e.g. travel"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus={!editing}
            />
          </View>

        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            onPress={() => void save()}
            style={({ pressed }) => [styles.saveBtn, pressed && styles.pressed]}
          >
            <Text style={styles.saveBtnText}>
              {editing ? 'Save' : 'Add category'}
            </Text>
          </Pressable>
        </View>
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
  flex: {
    flex: 1,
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
  scroll: {
    padding: space.lg,
    paddingBottom: space.xl,
    gap: space.lg,
  },
  field: {
    gap: space.sm,
  },
  label: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.text,
  },
  hint: {
    fontSize: font.small,
    color: colors.textMuted,
    lineHeight: 18,
  },
  input: {
    minHeight: touchMin,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    fontSize: font.body,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  emojiInput: {
    minHeight: touchMin,
    width: 72,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    textAlign: 'center',
    fontSize: 24,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  emojiRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  emojiChip: {
    minWidth: touchMin,
    minHeight: touchMin,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiChipOn: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryMuted,
  },
  emojiChipText: {
    fontSize: 20,
  },
  footer: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  saveBtn: {
    minHeight: touchMin + 4,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.88,
  },
  saveBtnText: {
    color: colors.onPrimary,
    fontSize: font.body,
    fontWeight: '700',
  },
})
}
