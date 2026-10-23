import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { namesMatch, normalizeName } from '../parseEntry'
import {
  countRulesUsingLabels,
  createLabel,
  deleteLabel,
  deleteLabels,
  loadLabelRecords,
  updateLabel,
  type LabelRecord,
} from '../storage'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { FadeScaleModal } from '../components/FadeScaleModal'
import { TourAnchor } from '../components/TourAnchor'
import { animateLayout } from '../layoutAnim'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  onBack: () => void
}

type Editor =
  | { kind: 'closed' }
  | { kind: 'create' }
  | { kind: 'edit'; label: LabelRecord }

/**
 * Create / rename / delete labels. Multi-select only swaps row actions
 * and the footer button — list chrome stays put.
 */
/** A failed count should not swallow the confirmation; it just omits the rules note. */
async function ruleCountFor(names: string[]): Promise<number> {
  try {
    return await countRulesUsingLabels(names)
  } catch {
    return 0
  }
}

export function LabelsScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const [labels, setLabels] = useState<LabelRecord[] | null>(null)
  const [editor, setEditor] = useState<Editor>({ kind: 'closed' })
  const [editorOpen, setEditorOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [keyboardInset, setKeyboardInset] = useState(0)
  const [androidLift, setAndroidLift] = useState(0)
  const inputRef = useRef<TextInput>(null)
  const cardRef = useRef<View>(null)

  const reload = useCallback(async () => {
    setLabels(await loadLabelRecords())
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const show = Keyboard.addListener(showEvt, (e) => {
      setKeyboardInset(e.endCoordinates.height)
      if (Platform.OS !== 'android') return
      const kbY = e.endCoordinates.screenY
      requestAnimationFrame(() => {
        cardRef.current?.measureInWindow((_x, y, _w, h) => {
          const overflow = y + h + space.md - kbY
          setAndroidLift(overflow > 0 ? overflow : 0)
        })
      })
    })
    const hide = Keyboard.addListener(hideEvt, () => {
      setKeyboardInset(0)
      setAndroidLift(0)
    })
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])

  useAndroidBackPress(
    useCallback(() => {
      if (editorOpen) {
        Keyboard.dismiss()
        setEditorOpen(false)
        return true
      }
      if (selecting) {
        setSelecting(false)
        setSelected(new Set())
        return true
      }
      onBack()
      return true
    }, [editorOpen, onBack, selecting]),
  )

  const selectedCount = selected.size

  function exitSelectMode() {
    animateLayout(200)
    setSelecting(false)
    setSelected(new Set())
  }

  function enterSelectMode(initial?: string) {
    animateLayout(200)
    setSelecting(true)
    setSelected(initial ? new Set([initial]) : new Set())
  }

  function toggleSelected(name: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  function openCreate() {
    setDraft('')
    setEditor({ kind: 'create' })
    setEditorOpen(true)
  }

  function openEdit(label: LabelRecord) {
    setDraft(label.name)
    setEditor({ kind: 'edit', label })
    setEditorOpen(true)
  }

  function closeEditor() {
    Keyboard.dismiss()
    setEditorOpen(false)
  }

  function finishCloseEditor() {
    setEditor({ kind: 'closed' })
    setDraft('')
    setAndroidLift(0)
  }

  async function saveEditor() {
    const key = normalizeName(draft)
    if (!key) {
      Alert.alert('Label', 'Enter a non-empty label name.')
      return
    }

    const others = (labels ?? [])
      .map((l) => l.name)
      .filter((n) =>
        editor.kind === 'edit' ? !namesMatch(n, editor.label.name) : true,
      )

    if (editor.kind === 'create') {
      if (others.some((n) => namesMatch(n, key))) {
        Alert.alert('Label', `"${key}" already exists.`)
        return
      }
      setLabels(await createLabel(key))
      closeEditor()
      return
    }

    if (editor.kind !== 'edit') return

    if (others.some((n) => namesMatch(n, key))) {
      const from = editor.label.name
      const rules = await ruleCountFor([from])
      Alert.alert(
        'Merge labels?',
        `"${key}" already exists. Save will merge "${from}" into "${key}" on past transactions${mergeRulesNote(rules)}.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Merge',
            style: 'destructive',
            onPress: () => {
              void updateLabel(from, key).then((next) => {
                setLabels(next)
                closeEditor()
              })
            },
          },
        ],
      )
      return
    }

    setLabels(await updateLabel(editor.label.name, key))
    closeEditor()
  }

  async function confirmDelete(item: LabelRecord) {
    const rules = await ruleCountFor([item.name])
    Alert.alert(
      'Delete label?',
      `"${item.name}" will be removed and cleared on past transactions${rulesNote(rules)}. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteLabel(item.name).then(setLabels)
          },
        },
      ],
    )
  }

  async function confirmDeleteSelected() {
    const list = [...selected]
    if (list.length === 0) return
    const rules = await ruleCountFor(list)
    const preview =
      list.length <= 3
        ? list.map((n) => `"${n}"`).join(', ')
        : `${list.length} labels`
    Alert.alert(
      list.length === 1 ? 'Delete label?' : `Delete ${list.length} labels?`,
      `${preview} will be removed and cleared on past transactions${rulesNote(rules)}. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteLabels(list).then((next) => {
              setLabels(next)
              exitSelectMode()
            })
          },
        },
      ],
    )
  }

  const editorTitle = editor.kind === 'edit' ? 'Rename label' : 'New label'
  const editorCard = (
      <View
        ref={cardRef}
        style={[
          styles.modalCard,
          androidLift > 0 && { transform: [{ translateY: -androidLift }] },
        ]}
      >
        <Text style={styles.modalTitle}>{editorTitle}</Text>
        <TextInput
          ref={inputRef}
          value={draft}
          onChangeText={setDraft}
          placeholder="weekend"
          placeholderTextColor={colors.textMuted}
          style={styles.modalInput}
          autoFocus
          showSoftInputOnFocus
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={() => void saveEditor()}
        />
        <View style={styles.modalActions}>
          <Pressable
            onPress={closeEditor}
            style={styles.modalCancel}
            accessibilityRole="button"
            accessibilityLabel="Cancel"
          >
            <Text style={styles.modalCancelText}>Cancel</Text>
          </Pressable>
          <Pressable
            onPress={() => void saveEditor()}
            style={({ pressed }) => [
              styles.modalSave,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Save label"
          >
            <Text style={styles.modalSaveText}>Save</Text>
          </Pressable>
        </View>
      </View>
  )

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Pressable
            onPress={onBack}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Back to customize"
          >
            <Ionicons name="chevron-back" size={22} color={colors.primary} />
            <Text style={styles.backText}>Customize</Text>
          </Pressable>
          {labels && labels.length > 0 ? (
            <Pressable
              onPress={() =>
                selecting ? exitSelectMode() : enterSelectMode()
              }
              style={styles.selectToggle}
              accessibilityRole="button"
              accessibilityLabel={
                selecting ? 'Cancel selection' : 'Select labels'
              }
            >
              <Text style={styles.selectToggleText}>
                {selecting ? 'Cancel' : 'Select'}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.heading}>Labels</Text>
        <Text style={styles.subheading}>
          Extra names on a transaction. Create, rename, or delete. Long-press
          to multi-select.
        </Text>
      </View>

      <FlatList
        data={labels ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={
          labels && labels.length === 0 ? styles.listEmpty : styles.list
        }
        ListEmptyComponent={
          labels === null ? null : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No labels yet</Text>
              <Text style={styles.emptyBody}>
                Add one to tag transactions later.
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          const isOn = selected.has(item.name)
          return (
            <Pressable
              onPress={() => {
                if (selecting) toggleSelected(item.name)
                else openEdit(item)
              }}
              onLongPress={() => {
                if (!selecting) enterSelectMode(item.name)
                else toggleSelected(item.name)
              }}
              delayLongPress={280}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              accessibilityRole={selecting ? 'checkbox' : 'button'}
              accessibilityState={selecting ? { checked: isOn } : undefined}
              accessibilityLabel={item.name}
              accessibilityHint={
                selecting ? undefined : 'Renames the label'
              }
            >
              <Text style={styles.rowTitle} numberOfLines={1}>
                {item.name}
              </Text>
              <View
                style={[
                  styles.rowActions,
                  selecting && styles.rowActionsSelect,
                ]}
              >
                {selecting ? (
                  <View style={[styles.checkbox, isOn && styles.checkboxOn]}>
                    {isOn ? (
                      <Ionicons name="checkmark" size={16} color={colors.onPrimary} />
                    ) : null}
                  </View>
                ) : (
                  <Pressable
                    onPress={() => void confirmDelete(item)}
                    style={styles.iconBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${item.name}`}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={20}
                      color={colors.danger}
                    />
                  </Pressable>
                )}
              </View>
            </Pressable>
          )
        }}
      />

      <View style={styles.footer}>
        {selecting ? (
          <Pressable
            onPress={() => void confirmDeleteSelected()}
            disabled={selectedCount === 0}
            style={({ pressed }) => [
              styles.deleteBtn,
              selectedCount === 0 && styles.btnDisabled,
              pressed && selectedCount > 0 && styles.pressed,
            ]}
          >
            <Ionicons name="trash-outline" size={20} color={colors.onDanger} />
            <Text style={styles.deleteBtnText}>Delete selected</Text>
          </Pressable>
        ) : (
          <TourAnchor id="labels-add">
          <Pressable
            onPress={openCreate}
            style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}
          >
            <Ionicons name="add" size={22} color={colors.onPrimary} />
            <Text style={styles.addBtnText}>New label</Text>
          </Pressable>
          </TourAnchor>
        )}
      </View>

      <FadeScaleModal
        visible={editorOpen}
        onRequestClose={closeEditor}
        onShown={() => inputRef.current?.focus()}
        onHidden={finishCloseEditor}
      >
        {editorCard}
      </FadeScaleModal>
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
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  selectToggle: {
    minHeight: touchMin - 8,
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  selectToggleText: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.primary,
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
  list: {
    paddingVertical: space.sm,
    paddingBottom: space.xl,
  },
  listEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: space.xl,
  },
  empty: {
    alignItems: 'center',
    gap: space.sm,
  },
  emptyTitle: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.text,
  },
  emptyBody: {
    fontSize: font.small,
    color: colors.textMuted,
    textAlign: 'center',
  },
  row: {
    minHeight: touchMin + 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: space.md,
  },
  rowPressed: {
    opacity: 0.92,
  },
  rowTitle: {
    flex: 1,
    fontSize: font.body,
    fontWeight: '600',
    color: colors.text,
  },
  rowActions: {
    width: touchMin,
    minHeight: touchMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  rowActionsSelect: {
    justifyContent: 'center',
  },
  iconBtn: {
    minWidth: touchMin,
    minHeight: touchMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  checkboxOn: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  footer: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  addBtn: {
    minHeight: touchMin + 4,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  addBtnText: {
    color: colors.onPrimary,
    fontSize: font.body,
    fontWeight: '700',
  },
  deleteBtn: {
    minHeight: touchMin + 4,
    borderRadius: radius.lg,
    backgroundColor: colors.danger,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  deleteBtnText: {
    color: colors.onDanger,
    fontSize: font.body,
    fontWeight: '700',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.88,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: space.lg,
    gap: space.md,
    zIndex: 1,
  },
  modalTitle: {
    fontSize: font.body,
    fontWeight: '700',
    color: colors.text,
  },
  modalInput: {
    minHeight: touchMin,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    fontSize: font.body,
    color: colors.text,
    backgroundColor: colors.surfaceMuted,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: space.sm,
  },
  modalCancel: {
    minHeight: touchMin,
    paddingHorizontal: space.md,
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.textMuted,
  },
  modalSave: {
    minHeight: touchMin,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveText: {
    color: colors.onPrimary,
    fontSize: font.body,
    fontWeight: '700',
  },
})
}

/** Rules that set a deleted label stop setting it; a rule that did nothing else is removed. */
function rulesNote(count: number): string {
  if (count === 0) return ''
  return count === 1 ? ', and from 1 SMS rule' : `, and from ${count} SMS rules`
}

/** Rules naming a merged label follow it to the surviving name. */
function mergeRulesNote(count: number): string {
  if (count === 0) return ''
  return count === 1
    ? ', and 1 SMS rule will use the new name'
    : `, and ${count} SMS rules will use the new name`
}
