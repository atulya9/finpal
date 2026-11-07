import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type PanResponderGestureState,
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
  setLabelOrder,
  updateLabel,
  type LabelRecord,
} from '../storage'
import { font, opacity, radius, space, touchMin, type ThemeColors } from '../theme'
import { BackButton, Button, Card, IconButton } from '../ui'
import { FadeScaleModal } from '../components/FadeScaleModal'
import { ReorderGrip, ReorderGripIcon, moveActions, onMoveAction } from '../components/ReorderGrip'
import { TourAnchor } from '../components/TourAnchor'
import { TourHint } from '../components/TourHint'
import { animateLayout } from '../layoutAnim'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'
import { useDragReorder } from '../useDragReorder'

const CHECKBOX_SIZE = 24
const FLOAT_ELEVATION = 8
const FLOAT_SHADOW_RADIUS = 10
const FLOAT_SHADOW_OFFSET = 4
const FOCUS_AFTER_SHOW_MS = Platform.OS === 'android' ? 120 : 0

type Props = {
  onBack: () => void
}

type Editor = { kind: 'closed' } | { kind: 'create' } | { kind: 'edit'; label: LabelRecord }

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
  const [labels, setLabelsState] = useState<LabelRecord[] | null>(null)
  const labelsRef = useRef<LabelRecord[]>([])
  const setLabels = useCallback((next: LabelRecord[]) => {
    labelsRef.current = next
    setLabelsState(next)
  }, [])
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
  }, [setLabels])

  function persistOrder(next: LabelRecord[]) {
    void setLabelOrder(next.map((item) => item.id)).catch(() => {
      void reload()
      Alert.alert('Label order', 'Could not save the label order. Please try again.')
    })
  }

  const drag = useDragReorder({
    itemsRef: labelsRef,
    commit: setLabels,
    persist: persistOrder,
    disabled: selecting,
  })
  const floatItem = labels?.find((item) => item.id === drag.draggingId)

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
    if (drag.isDragging()) return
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
      .filter((n) => (editor.kind === 'edit' ? !namesMatch(n, editor.label.name) : true))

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
      list.length <= 3 ? list.map((n) => `"${n}"`).join(', ') : `${list.length} labels`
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

  // Android can finish the fade before the modal window takes focus, so a
  // focus call (or autoFocus) right then leaves the keyboard down.
  const focusEditorInput = useCallback(() => {
    setTimeout(() => {
      inputRef.current?.blur()
      inputRef.current?.focus()
    }, FOCUS_AFTER_SHOW_MS)
  }, [])

  const editorTitle = editor.kind === 'edit' ? 'Rename label' : 'New label'
  const editorCard = (
    <View
      ref={cardRef}
      collapsable={false}
      style={[styles.modalWrap, androidLift > 0 && { transform: [{ translateY: -androidLift }] }]}
    >
      <Card style={styles.modalCard}>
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
          {/* Muted dismiss. Button `text` is always primary. */}
          <Pressable
            onPress={closeEditor}
            style={styles.modalCancel}
            accessibilityRole="button"
            accessibilityLabel="Cancel"
          >
            <Text style={styles.modalCancelText}>Cancel</Text>
          </Pressable>
          <Button
            size="sm"
            label="Save"
            onPress={() => void saveEditor()}
            accessibilityLabel="Save label"
            style={styles.modalSave}
          />
        </View>
      </Card>
    </View>
  )

  return (
    <SafeAreaView
      ref={drag.rootRef}
      style={styles.safe}
      edges={['top']}
      onLayout={drag.measureRoot}
      collapsable={false}
    >
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <BackButton label="Customize" onPress={onBack} />
          {labels && labels.length > 0 ? (
            <Button
              variant="text"
              size="sm"
              label={selecting ? 'Cancel' : 'Select'}
              onPress={() => (selecting ? exitSelectMode() : enterSelectMode())}
              accessibilityLabel={selecting ? 'Cancel selection' : 'Select labels'}
              style={styles.selectToggle}
            />
          ) : null}
        </View>
        <Text style={styles.heading}>Labels</Text>
        <Text style={styles.subheading}>
          Extra names on a transaction. Create, rename, or delete. Long-press to multi-select.
        </Text>
        <Text style={styles.subheading}>Drag to set the order used when picking a label.</Text>
      </View>

      <TourHint place="Settings:Labels" />

      <View
        ref={drag.listWrapRef}
        style={styles.listWrap}
        onLayout={drag.measureList}
        collapsable={false}
      >
        <ScrollView
          ref={drag.scrollRef}
          style={styles.listWrap}
          contentContainerStyle={labels && labels.length === 0 ? styles.listEmpty : styles.list}
          {...drag.scrollProps}
          keyboardShouldPersistTaps="handled"
        >
          {labels && labels.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No labels yet</Text>
              <Text style={styles.emptyBody}>Add one to tag transactions later.</Text>
            </View>
          ) : null}
          {(labels ?? []).map((item, index) => {
            const isOn = selected.has(item.name)
            const canMoveUp = index > 0
            const canMoveDown = index < (labels?.length ?? 0) - 1
            return (
              <LabelRow
                key={item.id}
                item={item}
                selecting={selecting}
                dragging={drag.draggingId === item.id}
                onLayout={drag.rowLayout(item.id)}
                onPress={() => {
                  if (selecting) toggleSelected(item.name)
                  else openEdit(item)
                }}
                onLongPress={() => {
                  if (!selecting) enterSelectMode(item.name)
                  else toggleSelected(item.name)
                }}
                isOn={isOn}
                canMoveUp={canMoveUp}
                canMoveDown={canMoveDown}
                onMove={(offset) => drag.move(item.id, offset)}
                onDragStart={(e, row) => drag.startDrag(item, e, row)}
                onDragMove={drag.moveDrag}
                onDragEnd={drag.endDrag}
                onDelete={() => void confirmDelete(item)}
              />
            )
          })}
        </ScrollView>
      </View>

      <View style={styles.footer}>
        {selecting ? (
          <Button
            variant="danger"
            icon="trash-outline"
            label="Delete selected"
            disabled={selectedCount === 0}
            onPress={() => void confirmDeleteSelected()}
          />
        ) : (
          <TourAnchor id="labels-add">
            <Button label="New label" icon="add" iconSize={22} onPress={openCreate} />
          </TourAnchor>
        )}
      </View>

      <FadeScaleModal
        visible={editorOpen}
        onRequestClose={closeEditor}
        onShown={focusEditorInput}
        onHidden={finishCloseEditor}
      >
        {editorCard}
      </FadeScaleModal>
      {floatItem ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.row, styles.rowFloat, { top: drag.floatTop }]}
        >
          <Text style={styles.rowTitle} numberOfLines={1}>
            {floatItem.name}
          </Text>
          <ReorderGripIcon />
          <View style={styles.rowActions}>
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  )
}

function LabelRow({
  item,
  selecting,
  dragging,
  isOn,
  canMoveUp,
  canMoveDown,
  onLayout,
  onPress,
  onLongPress,
  onMove,
  onDragStart,
  onDragMove,
  onDragEnd,
  onDelete,
}: {
  item: LabelRecord
  selecting: boolean
  dragging: boolean
  isOn: boolean
  canMoveUp: boolean
  canMoveDown: boolean
  onLayout: (e: LayoutChangeEvent) => void
  onPress: () => void
  onLongPress: () => void
  onMove: (offset: number) => void
  onDragStart: (e: GestureResponderEvent, row: View | null) => void
  onDragMove: (e: GestureResponderEvent, g: PanResponderGestureState) => void
  onDragEnd: () => void
  onDelete: () => void
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const rowRef = useRef<View>(null)
  return (
    <View
      ref={rowRef}
      collapsable={false}
      onLayout={onLayout}
      style={[styles.row, dragging && styles.rowGhost]}
    >
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={280}
        style={({ pressed }) => [styles.rowPress, pressed && !dragging && styles.rowPressed]}
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityState={selecting ? { checked: isOn } : undefined}
        accessibilityLabel={item.name}
        accessibilityHint={selecting ? undefined : 'Renames the label'}
        accessibilityActions={selecting ? undefined : moveActions(canMoveUp, canMoveDown)}
        onAccessibilityAction={(e) => {
          if (!selecting) onMoveAction(e, canMoveUp, canMoveDown, onMove)
        }}
      >
        <Text style={styles.rowTitle} numberOfLines={1}>
          {item.name}
        </Text>
      </Pressable>
      {!selecting ? (
        <ReorderGrip
          name={item.name}
          noun="label"
          canMoveUp={canMoveUp}
          canMoveDown={canMoveDown}
          onMove={onMove}
          onDragStart={(e) => onDragStart(e, rowRef.current)}
          onDragMove={onDragMove}
          onDragEnd={onDragEnd}
        />
      ) : null}
      <View style={[styles.rowActions, selecting && styles.rowActionsSelect]}>
        {selecting ? (
          <Pressable onPress={onPress} style={styles.iconBtn} accessible={false}>
            <View style={[styles.checkbox, isOn && styles.checkboxOn]}>
              {isOn ? <Ionicons name="checkmark" size={16} color={colors.onPrimary} /> : null}
            </View>
          </Pressable>
        ) : (
          <IconButton
            icon="trash-outline"
            tone="danger"
            accessibilityLabel={`Delete ${item.name}`}
            onPress={onDelete}
          />
        )}
      </View>
    </View>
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
    selectToggle: {
      alignSelf: 'center',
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
    listWrap: {
      flex: 1,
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
      minHeight: touchMin + space.sm,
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
      opacity: opacity.pressed,
    },
    rowPress: {
      flex: 1,
      minWidth: 0,
      minHeight: touchMin,
      flexDirection: 'row',
      alignItems: 'center',
    },
    rowGhost: {
      // Drag placeholder is fainter than opacity.disabled so the floating row reads as the original.
      opacity: 0.28,
    },
    rowFloat: {
      position: 'absolute',
      left: 0,
      right: 0,
      zIndex: 20,
      elevation: FLOAT_ELEVATION,
      shadowColor: '#000', // design-exempt: elevation shadow has no theme token
      shadowOpacity: 0.18,
      shadowRadius: FLOAT_SHADOW_RADIUS,
      shadowOffset: { width: 0, height: FLOAT_SHADOW_OFFSET },
      borderBottomWidth: 0,
    },
    iconBtn: {
      minWidth: touchMin,
      minHeight: touchMin,
      alignItems: 'center',
      justifyContent: 'center',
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
    checkbox: {
      width: CHECKBOX_SIZE,
      height: CHECKBOX_SIZE,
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
    modalWrap: {
      zIndex: 1,
    },
    modalCard: {
      borderRadius: radius.xl,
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
      alignSelf: 'center',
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
