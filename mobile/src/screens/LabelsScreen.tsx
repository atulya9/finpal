import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert,
  FlatList,
  Keyboard,
  Modal,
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
  createLabel,
  deleteLabel,
  deleteLabels,
  loadLabelRecords,
  updateLabel,
  type LabelRecord,
} from '../storage'
import { colors, font, space, touchMin } from '../theme'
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
export function LabelsScreen({ onBack }: Props) {
  const [labels, setLabels] = useState<LabelRecord[] | null>(null)
  const [editor, setEditor] = useState<Editor>({ kind: 'closed' })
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
      if (editor.kind !== 'closed') {
        Keyboard.dismiss()
        setEditor({ kind: 'closed' })
        setDraft('')
        setAndroidLift(0)
        return true
      }
      if (selecting) {
        setSelecting(false)
        setSelected(new Set())
        return true
      }
      onBack()
      return true
    }, [editor.kind, onBack, selecting]),
  )

  const selectedCount = selected.size

  function exitSelectMode() {
    setSelecting(false)
    setSelected(new Set())
  }

  function enterSelectMode(initial?: string) {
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
  }

  function openEdit(label: LabelRecord) {
    setDraft(label.name)
    setEditor({ kind: 'edit', label })
  }

  function closeEditor() {
    Keyboard.dismiss()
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
      Alert.alert(
        'Merge labels?',
        `"${key}" already exists. Save will merge "${from}" into "${key}" on past transactions.`,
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

  function confirmDelete(item: LabelRecord) {
    Alert.alert(
      'Delete label?',
      `"${item.name}" will be removed and cleared on past transactions. This cannot be undone.`,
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

  function confirmDeleteSelected() {
    const list = [...selected]
    if (list.length === 0) return
    const preview =
      list.length <= 3
        ? list.map((n) => `"${n}"`).join(', ')
        : `${list.length} labels`
    Alert.alert(
      list.length === 1 ? 'Delete label?' : `Delete ${list.length} labels?`,
      `${preview} will be removed and cleared on past transactions. This cannot be undone.`,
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
    <>
      <Pressable style={styles.modalBackdrop} onPress={closeEditor} />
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
    </>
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
                      <Ionicons name="checkmark" size={16} color="#fff" />
                    ) : null}
                  </View>
                ) : (
                  <Pressable
                    onPress={() => confirmDelete(item)}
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
            onPress={confirmDeleteSelected}
            disabled={selectedCount === 0}
            style={({ pressed }) => [
              styles.deleteBtn,
              selectedCount === 0 && styles.btnDisabled,
              pressed && selectedCount > 0 && styles.pressed,
            ]}
          >
            <Ionicons name="trash-outline" size={20} color="#fff" />
            <Text style={styles.deleteBtnText}>Delete selected</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={openCreate}
            style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}
          >
            <Ionicons name="add" size={22} color="#fff" />
            <Text style={styles.addBtnText}>New label</Text>
          </Pressable>
        )}
      </View>

      {Platform.OS === 'ios' ? (
        <Modal
          visible={editor.kind !== 'closed'}
          transparent
          animationType="fade"
          onRequestClose={closeEditor}
          onShow={() => inputRef.current?.focus()}
        >
          <View
            style={[
              styles.modalRoot,
              keyboardInset > 0 && {
                justifyContent: 'flex-end',
                paddingBottom: keyboardInset + space.md,
              },
            ]}
          >
            {editorCard}
          </View>
        </Modal>
      ) : editor.kind !== 'closed' ? (
        <View style={styles.overlay} accessibilityViewIsModal>
          <View style={styles.modalRoot}>{editorCard}</View>
        </View>
      ) : null}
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
    borderRadius: 6,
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
    borderRadius: 12,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  addBtnText: {
    color: '#fff',
    fontSize: font.body,
    fontWeight: '700',
  },
  deleteBtn: {
    minHeight: touchMin + 4,
    borderRadius: 12,
    backgroundColor: colors.danger,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  deleteBtnText: {
    color: '#fff',
    fontSize: font.body,
    fontWeight: '700',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.88,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 20,
    elevation: 20,
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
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
    borderRadius: 10,
    paddingHorizontal: space.md,
    fontSize: font.body,
    color: colors.text,
    backgroundColor: colors.background,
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
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveText: {
    color: '#fff',
    fontSize: font.body,
    fontWeight: '700',
  },
})
