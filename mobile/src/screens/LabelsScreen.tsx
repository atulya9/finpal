import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { normalizeLabel } from '../parseEntry'
import {
  addLabel,
  deleteLabel,
  deleteLabels,
  loadLabels,
  renameLabel,
} from '../storage'
import { colors, font, space, touchMin } from '../theme'

type Props = {
  onBack: () => void
}

type EditorMode =
  | { kind: 'closed' }
  | { kind: 'create' }
  | { kind: 'edit'; from: string }

/**
 * Create / rename / delete labels. Multi-select for bulk delete.
 * Renames and deletes update past transactions.
 */
export function LabelsScreen({ onBack }: Props) {
  const [labels, setLabels] = useState<string[] | null>(null)
  const [editor, setEditor] = useState<EditorMode>({ kind: 'closed' })
  const [draft, setDraft] = useState('')
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())

  const reload = useCallback(async () => {
    setLabels(await loadLabels())
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const selectedCount = selected.size
  const allSelected = useMemo(() => {
    if (!labels || labels.length === 0) return false
    return labels.every((l) => selected.has(l))
  }, [labels, selected])

  function exitSelectMode() {
    setSelecting(false)
    setSelected(new Set())
  }

  function enterSelectMode(initial?: string) {
    setSelecting(true)
    setSelected(initial ? new Set([initial]) : new Set())
  }

  function toggleSelected(label: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(label)) next.delete(label)
      else next.add(label)
      return next
    })
  }

  function toggleSelectAll() {
    if (!labels) return
    if (allSelected) {
      setSelected(new Set())
    } else {
      setSelected(new Set(labels))
    }
  }

  function openCreate() {
    setDraft('')
    setEditor({ kind: 'create' })
  }

  function openEdit(label: string) {
    setDraft(label)
    setEditor({ kind: 'edit', from: label })
  }

  function closeEditor() {
    setEditor({ kind: 'closed' })
    setDraft('')
  }

  async function commitEditor() {
    const key = normalizeLabel(draft)
    if (!key) {
      Alert.alert('Label', 'Enter a non-empty label name.')
      return
    }

    if (editor.kind === 'create') {
      const existing = labels ?? []
      if (existing.includes(key)) {
        Alert.alert('Label', `"${key}" already exists.`)
        return
      }
      setLabels(await addLabel(key))
      closeEditor()
      return
    }

    if (editor.kind === 'edit') {
      if (key !== editor.from && (labels ?? []).includes(key)) {
        Alert.alert(
          'Merge labels?',
          `"${key}" already exists. Rename will merge "${editor.from}" into "${key}" on past transactions.`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Merge',
              style: 'destructive',
              onPress: () => {
                void renameLabel(editor.from, key).then((next) => {
                  setLabels(next)
                  closeEditor()
                })
              },
            },
          ],
        )
        return
      }
      setLabels(await renameLabel(editor.from, key))
      closeEditor()
    }
  }

  function confirmDelete(label: string) {
    Alert.alert(
      'Delete label?',
      `"${label}" will be removed from the list and stripped from past transactions. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteLabel(label).then(setLabels)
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
        ? list.map((l) => `"${l}"`).join(', ')
        : `${list.length} labels`
    Alert.alert(
      list.length === 1 ? 'Delete label?' : `Delete ${list.length} labels?`,
      `${preview} will be removed and stripped from past transactions. This cannot be undone.`,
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

  function handleBack() {
    if (selecting) {
      exitSelectMode()
      return
    }
    onBack()
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Pressable
            onPress={handleBack}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel={
              selecting ? 'Cancel selection' : 'Back to settings'
            }
          >
            <Ionicons
              name={selecting ? 'close' : 'chevron-back'}
              size={22}
              color={colors.primary}
            />
            <Text style={styles.backText}>
              {selecting ? 'Cancel' : 'Settings'}
            </Text>
          </Pressable>
          {!selecting && labels && labels.length > 0 ? (
            <Pressable
              onPress={() => enterSelectMode()}
              style={styles.selectToggle}
              accessibilityRole="button"
              accessibilityLabel="Select labels"
            >
              <Text style={styles.selectToggleText}>Select</Text>
            </Pressable>
          ) : null}
          {selecting ? (
            <Pressable
              onPress={toggleSelectAll}
              style={styles.selectToggle}
              accessibilityRole="button"
              accessibilityLabel={
                allSelected ? 'Deselect all labels' : 'Select all labels'
              }
            >
              <Text style={styles.selectToggleText}>
                {allSelected ? 'Deselect all' : 'Select all'}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.heading}>
          {selecting
            ? selectedCount === 0
              ? 'Select labels'
              : `${selectedCount} selected`
            : 'Labels'}
        </Text>
        <Text style={styles.subheading}>
          {selecting
            ? 'Tap labels to select. Delete removes them from past transactions too.'
            : 'Create, rename, or delete. Long-press a label to multi-select.'}
        </Text>
      </View>

      <FlatList
        data={labels ?? []}
        keyExtractor={(item) => item}
        contentContainerStyle={
          labels && labels.length === 0 ? styles.listEmpty : styles.list
        }
        ListEmptyComponent={
          labels === null ? null : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No labels yet</Text>
              <Text style={styles.emptyBody}>
                Add one to use on the entry screen.
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          const isOn = selected.has(item)
          return (
            <Pressable
              onPress={() => {
                if (selecting) toggleSelected(item)
              }}
              onLongPress={() => {
                if (!selecting) enterSelectMode(item)
                else toggleSelected(item)
              }}
              delayLongPress={280}
              style={({ pressed }) => [
                styles.row,
                selecting && isOn && styles.rowSelected,
                pressed && styles.rowPressed,
              ]}
              accessibilityRole={selecting ? 'checkbox' : 'button'}
              accessibilityState={selecting ? { checked: isOn } : undefined}
              accessibilityLabel={item}
            >
              {selecting ? (
                <View
                  style={[styles.checkbox, isOn && styles.checkboxOn]}
                >
                  {isOn ? (
                    <Ionicons name="checkmark" size={16} color="#fff" />
                  ) : null}
                </View>
              ) : null}
              <Text style={styles.rowTitle} numberOfLines={1}>
                {item}
              </Text>
              {!selecting ? (
                <View style={styles.rowActions}>
                  <Pressable
                    onPress={() => openEdit(item)}
                    style={styles.iconBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${item}`}
                  >
                    <Ionicons
                      name="pencil-outline"
                      size={20}
                      color={colors.primary}
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => confirmDelete(item)}
                    style={styles.iconBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${item}`}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={20}
                      color={colors.danger}
                    />
                  </Pressable>
                </View>
              ) : null}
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
            <Text style={styles.deleteBtnText}>
              {selectedCount === 0
                ? 'Delete'
                : `Delete ${selectedCount}`}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={openCreate}
            style={({ pressed }) => [
              styles.addBtn,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="add" size={22} color="#fff" />
            <Text style={styles.addBtnText}>New label</Text>
          </Pressable>
        )}
      </View>

      <Modal
        visible={editor.kind !== 'closed'}
        transparent
        animationType="fade"
        onRequestClose={closeEditor}
      >
        <Pressable style={styles.modalBackdrop} onPress={closeEditor}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <Text style={styles.modalTitle}>
              {editor.kind === 'edit' ? 'Rename label' : 'New label'}
            </Text>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="e.g. travel"
              placeholderTextColor={colors.textMuted}
              style={styles.modalInput}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
              onSubmitEditing={() => void commitEditor()}
              returnKeyType="done"
            />
            <View style={styles.modalActions}>
              <Pressable onPress={closeEditor} style={styles.modalSecondary}>
                <Text style={styles.modalSecondaryText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void commitEditor()}
                style={({ pressed }) => [
                  styles.modalPrimary,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.modalPrimaryText}>
                  {editor.kind === 'edit' ? 'Save' : 'Add'}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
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
  rowSelected: {
    backgroundColor: colors.primaryMuted,
  },
  rowPressed: {
    opacity: 0.92,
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
  rowTitle: {
    flex: 1,
    fontSize: font.body,
    fontWeight: '600',
    color: colors.text,
  },
  rowActions: {
    flexDirection: 'row',
    gap: space.xs,
  },
  iconBtn: {
    minWidth: touchMin,
    minHeight: touchMin,
    alignItems: 'center',
    justifyContent: 'center',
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: space.lg,
    gap: space.md,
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
    gap: space.sm,
  },
  modalSecondary: {
    minHeight: touchMin - 4,
    paddingHorizontal: space.md,
    justifyContent: 'center',
  },
  modalSecondaryText: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.textMuted,
  },
  modalPrimary: {
    minHeight: touchMin - 4,
    paddingHorizontal: space.lg,
    borderRadius: 10,
    backgroundColor: colors.primary,
    justifyContent: 'center',
  },
  modalPrimaryText: {
    fontSize: font.body,
    fontWeight: '700',
    color: '#fff',
  },
})
