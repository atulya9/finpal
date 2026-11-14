import { useCallback, useRef, useState } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import {
  Alert,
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
import { FadeScaleModal } from '../components/FadeScaleModal'
import { ReorderGrip, ReorderGripIcon, moveActions, onMoveAction } from '../components/ReorderGrip'
import {
  deleteSavedFilter,
  loadSavedFilters,
  reorderSavedFilters,
  updateSavedFilter,
  type SavedFilterRecord,
} from '../db/savedFilters'
import { animateLayout } from '../layoutAnim'
import {
  LIST_NAME_MAX,
  cleanListName,
  listMatchesNothing,
  listNameTaken,
  listSummary,
  missingListRefsNote,
  type ListCatalogs,
} from '../savedLists'
import { loadAccountRecords, loadCategoryRecords, loadLabelRecords } from '../storage'
import { font, opacity, radius, space, touchMin, type ThemeColors } from '../theme'
import { BackButton, Button, Card, IconButton } from '../ui'
import { useThemedStyles } from '../ThemeContext'
import { publishActivityLayout } from '../useActivityLayout'
import { loadActivityLayout } from '../db/activityCards'
import { useAndroidBackPress } from '../useAndroidBackPress'
import { useDragReorder } from '../useDragReorder'

const FLOAT_ELEVATION = 8
const FLOAT_SHADOW_RADIUS = 10
const FLOAT_SHADOW_OFFSET = 4

const NO_CATALOGS: ListCatalogs = { categories: [], labels: [], accounts: [] }

type Props = {
  onBack: () => void
  /** Show the list's filter on the Activity tab. */
  onOpen: (list: SavedFilterRecord) => void
}

/**
 * Smart lists (#255): the filters saved from Activity's filter sheet. Tap one
 * to open Activity with it; rename, drag to reorder, or delete. A list that
 * points at a deleted category, label or account says so.
 */
export function ListsScreen({ onBack, onOpen }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const [lists, setLists] = useState<SavedFilterRecord[] | null>(null)
  const [catalogs, setCatalogs] = useState<ListCatalogs>(NO_CATALOGS)
  const [renaming, setRenaming] = useState<SavedFilterRecord | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)

  const listsRef = useRef<SavedFilterRecord[]>([])
  const commitLists = useCallback((next: SavedFilterRecord[]) => {
    listsRef.current = next
    setLists(next)
  }, [])

  const reload = useCallback(async () => {
    const [nextLists, categories, labels, accounts] = await Promise.all([
      loadSavedFilters(),
      loadCategoryRecords(),
      loadLabelRecords(),
      loadAccountRecords(),
    ])
    setCatalogs({ categories, labels, accounts })
    commitLists(nextLists)
  }, [commitLists])

  useFocusEffect(
    useCallback(() => {
      void reload()
    }, [reload]),
  )

  useAndroidBackPress(
    useCallback(() => {
      onBack()
      return true
    }, [onBack]),
  )

  function persistOrder(next: SavedFilterRecord[]) {
    void reorderSavedFilters(next.map((item) => item.id)).catch(() => {
      void reload()
      Alert.alert('Lists', 'Could not save the order. Please try again.')
    })
  }

  const drag = useDragReorder({
    itemsRef: listsRef,
    commit: commitLists,
    persist: persistOrder,
    disabled: false,
  })
  const floatItem = lists?.find((item) => item.id === drag.draggingId)

  function open(list: SavedFilterRecord) {
    if (drag.isDragging()) return
    if (listMatchesNothing(list.filter, catalogs)) {
      Alert.alert(
        list.name,
        `${missingListRefsNote(list.filter, catalogs)}. Delete it, or save a new list from Activity's filters.`,
      )
      return
    }
    onOpen(list)
  }

  function startRename(list: SavedFilterRecord) {
    if (drag.isDragging()) return
    setDraft(list.name)
    setError(null)
    setRenaming(list)
  }

  async function saveRename() {
    if (!renaming) return
    const name = cleanListName(draft)
    if (!name) {
      setError('Give the list a name.')
      return
    }
    if (listNameTaken(name, listsRef.current, renaming.id)) {
      setError('You already have a list with that name.')
      return
    }
    try {
      await updateSavedFilter(renaming.id, { name })
      commitLists(
        listsRef.current.map((item) => (item.id === renaming.id ? { ...item, name } : item)),
      )
      setRenaming(null)
    } catch {
      setError('Could not rename the list. Please try again.')
    }
  }

  function confirmDelete(list: SavedFilterRecord) {
    if (drag.isDragging()) return
    Alert.alert(
      'Delete list?',
      `“${list.name}” will be removed. An Activity card or tax mapping that uses it stops using it. Your transactions are not touched.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteSavedFilter(list.id)
              .then(async () => {
                animateLayout(200)
                commitLists(listsRef.current.filter((item) => item.id !== list.id))
                // A card that showed this list has lost it: tell a mounted Activity.
                publishActivityLayout(await loadActivityLayout())
              })
              .catch(() => {
                Alert.alert('Lists', 'Could not delete the list. Please try again.')
              })
          },
        },
      ],
    )
  }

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
        </View>
        <Text style={styles.heading}>Lists</Text>
        <Text style={styles.subheading}>
          Filters you saved from Activity. Tap one to open it. Drag to set the order.
        </Text>
      </View>

      <View
        ref={drag.listWrapRef}
        style={styles.listWrap}
        onLayout={drag.measureList}
        collapsable={false}
      >
        <ScrollView
          ref={drag.scrollRef}
          style={styles.listWrap}
          contentContainerStyle={styles.list}
          {...drag.scrollProps}
        >
          {lists !== null && lists.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No lists yet</Text>
              <Text style={styles.emptyBody}>
                On Activity, open the filters, pick what you want to see, then tap “Save as list”.
              </Text>
            </View>
          ) : null}
          {(lists ?? []).map((item, index) => (
            <ListRowItem
              key={item.id}
              item={item}
              catalogs={catalogs}
              dragging={drag.draggingId === item.id}
              canMoveUp={index > 0}
              canMoveDown={index < (lists?.length ?? 0) - 1}
              onLayout={drag.rowLayout(item.id)}
              onOpen={() => open(item)}
              onRename={() => startRename(item)}
              onDelete={() => confirmDelete(item)}
              onMove={(offset) => drag.move(item.id, offset)}
              onDragStart={drag.startDrag}
              onDragMove={drag.moveDrag}
              onDragEnd={drag.endDrag}
            />
          ))}
        </ScrollView>
      </View>
      {floatItem ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.row, styles.rowFloat, { top: drag.floatTop }]}
        >
          <ListCopy item={floatItem} catalogs={catalogs} />
          <ReorderGripIcon />
          <View style={styles.rowActions}>
            <Ionicons name="pencil-outline" size={20} color={colors.textMuted} />
          </View>
          <View style={styles.rowActions}>
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
          </View>
        </View>
      ) : null}

      <FadeScaleModal
        visible={renaming !== null}
        onRequestClose={() => setRenaming(null)}
        accessibilityLabel="Rename list"
      >
        <Card style={styles.modalCard}>
          <Text style={styles.modalTitle}>Rename list</Text>
          <TextInput
            value={draft}
            onChangeText={(text) => {
              setDraft(text)
              setError(null)
            }}
            placeholder="Name"
            placeholderTextColor={colors.textMuted}
            style={styles.modalInput}
            maxLength={LIST_NAME_MAX}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => void saveRename()}
            accessibilityLabel="List name"
          />
          {error ? <Text style={styles.modalError}>{error}</Text> : null}
          <View style={styles.modalActions}>
            <Pressable
              onPress={() => setRenaming(null)}
              style={styles.modalCancel}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </Pressable>
            <Button
              size="sm"
              label="Save"
              onPress={() => void saveRename()}
              accessibilityLabel="Save name"
              style={styles.modalSave}
            />
          </View>
        </Card>
      </FadeScaleModal>
    </SafeAreaView>
  )
}

function ListCopy({ item, catalogs }: { item: SavedFilterRecord; catalogs: ListCatalogs }) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const note = missingListRefsNote(item.filter, catalogs)
  return (
    <View style={styles.copy}>
      <Text style={styles.rowTitle} numberOfLines={1}>
        {item.name}
      </Text>
      <Text style={styles.rowBody} numberOfLines={2}>
        {listSummary(item.filter, catalogs)}
      </Text>
      {note ? (
        <View style={styles.noteRow}>
          <Ionicons name="alert-circle-outline" size={font.small + 2} color={colors.danger} />
          <Text style={styles.note}>{note}</Text>
        </View>
      ) : null}
    </View>
  )
}

function ListRowItem({
  item,
  catalogs,
  dragging,
  canMoveUp,
  canMoveDown,
  onLayout,
  onOpen,
  onRename,
  onDelete,
  onMove,
  onDragStart,
  onDragMove,
  onDragEnd,
}: {
  item: SavedFilterRecord
  catalogs: ListCatalogs
  dragging: boolean
  canMoveUp: boolean
  canMoveDown: boolean
  onLayout: (e: LayoutChangeEvent) => void
  onOpen: () => void
  onRename: () => void
  onDelete: () => void
  onMove: (offset: number) => void
  onDragStart: (item: SavedFilterRecord, e: GestureResponderEvent, row: View | null) => void
  onDragMove: (e: GestureResponderEvent, g: PanResponderGestureState) => void
  onDragEnd: () => void
}) {
  const { styles } = useThemedStyles(makeStyles)
  const rowRef = useRef<View>(null)

  return (
    <View
      ref={rowRef}
      collapsable={false}
      onLayout={onLayout}
      style={[styles.row, dragging && styles.rowGhost]}
    >
      <Pressable
        onPress={onOpen}
        style={({ pressed }) => [styles.open, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.name} in Activity`}
        accessibilityActions={moveActions(canMoveUp, canMoveDown)}
        onAccessibilityAction={(e) => onMoveAction(e, canMoveUp, canMoveDown, onMove)}
      >
        <ListCopy item={item} catalogs={catalogs} />
      </Pressable>
      <ReorderGrip
        name={item.name}
        noun="list"
        canMoveUp={canMoveUp}
        canMoveDown={canMoveDown}
        onMove={onMove}
        onDragStart={(e) => onDragStart(item, e, rowRef.current)}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
      />
      <View style={styles.rowActions}>
        <IconButton
          icon="pencil-outline"
          tone="muted"
          accessibilityLabel={`Rename ${item.name}`}
          onPress={onRename}
        />
      </View>
      <View style={styles.rowActions}>
        <IconButton
          icon="trash-outline"
          tone="danger"
          accessibilityLabel={`Delete ${item.name}`}
          onPress={onDelete}
        />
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
      minHeight: touchMin,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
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
    empty: {
      paddingHorizontal: space.lg,
      paddingVertical: space.xl,
      gap: space.xs,
    },
    emptyTitle: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    emptyBody: {
      fontSize: font.small,
      color: colors.textMuted,
      lineHeight: 18,
    },
    row: {
      minHeight: touchMin + space.sm,
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: space.lg,
      paddingRight: space.sm,
      paddingVertical: space.sm,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: space.xs,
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
    open: {
      flex: 1,
      minWidth: 0,
      minHeight: touchMin,
      justifyContent: 'center',
    },
    pressed: {
      opacity: opacity.pressed,
    },
    copy: {
      flex: 1,
      minWidth: 0,
      gap: 2,
      justifyContent: 'center',
    },
    rowTitle: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    rowBody: {
      fontSize: font.small,
      color: colors.textMuted,
      lineHeight: 18,
    },
    noteRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: space.xs,
    },
    note: {
      flex: 1,
      fontSize: font.small,
      color: colors.danger,
      lineHeight: 18,
    },
    rowActions: {
      width: touchMin,
      minHeight: touchMin,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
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
    modalError: {
      fontSize: font.small,
      color: colors.danger,
      lineHeight: 18,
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
