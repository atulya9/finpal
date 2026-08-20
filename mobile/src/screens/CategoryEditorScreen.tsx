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
  type CategoryKind,
  type CategoryRecord,
} from '../storage'
import { colors, font, space, touchMin } from '../theme'
import { useAndroidBackPress } from '../useAndroidBackPress'

const KIND_OPTIONS: { value: CategoryKind; label: string }[] = [
  { value: 'spend', label: 'Spend' },
  { value: 'income', label: 'Income' },
  { value: 'either', label: 'Either' },
]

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
  const editing = mode.kind === 'edit' ? mode.category : null
  const [name, setName] = useState(editing?.name ?? '')
  const [emoji, setEmoji] = useState(editing?.emoji ?? '')
  const [kind, setKind] = useState<CategoryKind>(editing?.kind ?? 'either')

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
      kind,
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

          <View style={styles.field}>
            <Text style={styles.label}>Used for</Text>
            <Text style={styles.hint}>
              Spend and income pickers can share a category when this is Either.
            </Text>
            <View style={styles.segment}>
              {KIND_OPTIONS.map((opt) => {
                const on = kind === opt.value
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => setKind(opt.value)}
                    style={[styles.segmentBtn, on && styles.segmentOn]}
                  >
                    <Text
                      style={[styles.segmentText, on && styles.segmentTextOn]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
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

const styles = StyleSheet.create({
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
    borderRadius: 10,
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
    borderRadius: 10,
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
    borderRadius: 10,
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
  segment: {
    flexDirection: 'row',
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
  footer: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  saveBtn: {
    minHeight: touchMin + 4,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.88,
  },
  saveBtnText: {
    color: '#fff',
    fontSize: font.body,
    fontWeight: '700',
  },
})
