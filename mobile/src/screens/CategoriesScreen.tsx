import { useCallback, useRef, useState } from 'react'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import {
  Alert,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type PanResponderGestureState,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons, MaterialIcons } from '@expo/vector-icons'
import { formatCategoryLabel } from '../format'
import { animateLayout } from '../layoutAnim'
import type { SettingsStackParamList } from '../navigation'
import {
  countRulesUsingCategories,
  deleteCategory,
  deleteCategories,
  loadCategoryRecords,
  setCategoryOrder,
  type CategoryRecord,
} from '../storage'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  onBack: () => void
}

type DragSession = {
  id: string
  grabOffsetY: number
  startOrder: string
}

/**
 * Create / edit / delete categories. Multi-select only swaps row actions
 * and the footer button — list chrome stays put.
 */
export function CategoriesScreen({ onBack }: Props) {
  const navigation =
    useNavigation<NativeStackNavigationProp<SettingsStackParamList>>()
  const { colors, styles } = useThemedStyles(makeStyles)
  const [categories, setCategories] = useState<CategoryRecord[] | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [floatTop, setFloatTop] = useState(0)

  const categoriesRef = useRef<CategoryRecord[]>([])
  const layouts = useRef(new Map<string, { y: number; height: number }>())
  const dragRef = useRef<DragSession | null>(null)
  const scrollRef = useRef<ScrollView>(null)
  const listWrapRef = useRef<View>(null)
  const rootRef = useRef<View>(null)
  const scrollY = useRef(0)
  const contentHeight = useRef(0)
  const listPageY = useRef(0)
  const listHeight = useRef(0)
  const rootPageY = useRef(0)

  const commitCategories = useCallback((next: CategoryRecord[]) => {
    categoriesRef.current = next
    setCategories(next)
  }, [])

  const reload = useCallback(async () => {
    commitCategories(await loadCategoryRecords())
  }, [commitCategories])

  useFocusEffect(
    useCallback(() => {
      void reload()
    }, [reload]),
  )

  const selectedCount = selected.size
  const floatItem = categories?.find((item) => item.id === draggingId)

  function measureList() {
    listWrapRef.current?.measureInWindow((_x, y, _w, h) => {
      listPageY.current = y
      listHeight.current = h
    })
  }

  function measureRoot() {
    rootRef.current?.measureInWindow((_x, y) => {
      rootPageY.current = y
    })
  }

  function persistOrder(next: CategoryRecord[]) {
    void setCategoryOrder(next.map((item) => item.id)).catch(() => {
      void reload()
      Alert.alert('Category order', 'Could not save the category order. Please try again.')
    })
  }

  function startDrag(item: CategoryRecord, e: GestureResponderEvent, row: View | null) {
    if (selecting) return
    const pageY = e.nativeEvent.pageY
    const session = { id: item.id, grabOffsetY: 28, startOrder: categoriesRef.current.map((row) => row.id).join() }
    dragRef.current = session
    setDraggingId(item.id)
    setFloatTop(pageY - session.grabOffsetY)
    measureRoot()
    measureList()
    row?.measureInWindow((_x, y) => {
      if (dragRef.current !== session) return
      session.grabOffsetY = pageY - y
      setFloatTop(y)
    })
  }

  function moveDrag(e: GestureResponderEvent, g: PanResponderGestureState) {
    const session = dragRef.current
    if (!session) return
    const pageY = g.moveY || e.nativeEvent.pageY
    setFloatTop(pageY - session.grabOffsetY)

    const contentY = pageY - listPageY.current + scrollY.current
    const items = categoriesRef.current
    const from = items.findIndex((item) => item.id === session.id)
    if (from < 0) return
    const to = targetIndex(contentY, items, from, layouts.current)
    const next = moveRow(items, from, to)
    if (next !== items) commitCategories(next)

    const yInList = pageY - listPageY.current
    const edge = 52
    let nextY = scrollY.current
    if (yInList < edge) nextY -= 18
    else if (yInList > listHeight.current - edge) nextY += 18
    else return
    scrollY.current = Math.max(
      0,
      Math.min(nextY, contentHeight.current - listHeight.current),
    )
    scrollRef.current?.scrollTo({ y: scrollY.current, animated: false })
  }

  function endDrag() {
    const session = dragRef.current
    dragRef.current = null
    setDraggingId(null)
    // A tap on the grip is a zero-length drag: nothing to save.
    if (session && session.startOrder !== categoriesRef.current.map((row) => row.id).join()) {
      persistOrder(categoriesRef.current)
    }
  }

  function moveCategory(id: string, offset: number) {
    if (selecting || dragRef.current) return
    const items = categoriesRef.current
    const from = items.findIndex((item) => item.id === id)
    const next = moveRow(items, from, from + offset)
    if (next === items) return
    commitCategories(next)
    persistOrder(next)
  }

  function exitSelectMode() {
    animateLayout(200)
    setSelecting(false)
    setSelected(new Set())
  }

  useAndroidBackPress(
    useCallback(() => {
      if (selecting) {
        animateLayout(200)
        setSelecting(false)
        setSelected(new Set())
        return true
      }
      onBack()
      return true
    }, [onBack, selecting]),
  )

  function enterSelectMode(initial?: string) {
    if (dragRef.current) return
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

  async function confirmDelete(item: CategoryRecord) {
    const rules = await countRulesUsingCategories([item.name])
    Alert.alert(
      'Delete category?',
      `"${formatCategoryLabel(item.name, item.emoji)}" will be removed from the list and cleared on past transactions${rulesNote(rules)}. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteCategory(item.name).then(async () => {
              commitCategories(await loadCategoryRecords())
            })
          },
        },
      ],
    )
  }

  async function confirmDeleteSelected() {
    const list = [...selected]
    if (list.length === 0) return
    const rules = await countRulesUsingCategories(list)
    const preview =
      list.length <= 3
        ? list.map((n) => `"${n}"`).join(', ')
        : `${list.length} categories`
    Alert.alert(
      list.length === 1
        ? 'Delete category?'
        : `Delete ${list.length} categories?`,
      `${preview} will be removed and cleared on past transactions${rulesNote(rules)}. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteCategories(list).then(async () => {
              commitCategories(await loadCategoryRecords())
              exitSelectMode()
            })
          },
        },
      ],
    )
  }

  return (
    <SafeAreaView
      ref={rootRef}
      style={styles.safe}
      edges={['top']}
      onLayout={measureRoot}
      collapsable={false}
    >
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
          {categories && categories.length > 0 ? (
            <Pressable
              onPress={() =>
                selecting ? exitSelectMode() : enterSelectMode()
              }
              style={styles.selectToggle}
              accessibilityRole="button"
              accessibilityLabel={
                selecting ? 'Cancel selection' : 'Select categories'
              }
            >
              <Text style={styles.selectToggleText}>
                {selecting ? 'Cancel' : 'Select'}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.heading}>Categories</Text>
        <Text style={styles.subheading}>
          Create, edit, or delete. Long-press a category to multi-select.
        </Text>
        <Text style={styles.subheading}>
          Drag to set the order used when picking a category.
        </Text>
      </View>

      <View
        ref={listWrapRef}
        style={styles.listWrap}
        onLayout={measureList}
        collapsable={false}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={
            categories && categories.length === 0
              ? styles.listEmpty
              : styles.list
          }
          scrollEnabled={draggingId === null}
          onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y }}
          onContentSizeChange={(_w, h) => { contentHeight.current = h }}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
        >
          {categories && categories.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No categories yet</Text>
              <Text style={styles.emptyBody}>
                Add one to use on the entry screen.
              </Text>
            </View>
          ) : null}
          {(categories ?? []).map((item, index) => (
            <CategoryRow
              key={item.id}
              item={item}
              selecting={selecting}
              selected={selected.has(item.name)}
              dragging={draggingId === item.id}
              canMoveUp={index > 0}
              canMoveDown={index < (categories?.length ?? 0) - 1}
              onLayout={(e) => {
                const { y, height } = e.nativeEvent.layout
                layouts.current.set(item.id, { y, height })
              }}
              onOpen={() =>
                selecting
                  ? toggleSelected(item.name)
                  : navigation.navigate('CategoryEditor', {
                      kind: 'edit',
                      category: item,
                    })
              }
              onLong={() =>
                selecting ? toggleSelected(item.name) : enterSelectMode(item.name)
              }
              onDelete={() => void confirmDelete(item)}
              onMove={(offset) => moveCategory(item.id, offset)}
              onDragStart={startDrag}
              onDragMove={moveDrag}
              onDragEnd={endDrag}
            />
          ))}
        </ScrollView>
      </View>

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
          <Pressable
            onPress={() => navigation.navigate('CategoryEditor', { kind: 'create' })}
            style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}
          >
            <Ionicons name="add" size={22} color={colors.onPrimary} />
            <Text style={styles.addBtnText}>New category</Text>
          </Pressable>
        )}
      </View>
      {floatItem ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.row,
            styles.rowFloat,
            { top: floatTop - rootPageY.current },
          ]}
        >
          <Text style={styles.rowTitle} numberOfLines={1}>
            {formatCategoryLabel(floatItem.name, floatItem.emoji)}
          </Text>
          <View style={styles.grip}>
            <MaterialIcons name="drag-indicator" size={22} color={colors.textMuted} />
          </View>
          <View style={styles.rowActions}>
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  )
}

function CategoryRow({
  item,
  selecting,
  selected,
  dragging,
  canMoveUp,
  canMoveDown,
  onLayout,
  onOpen,
  onLong,
  onDelete,
  onMove,
  onDragStart,
  onDragMove,
  onDragEnd,
}: {
  item: CategoryRecord
  selecting: boolean
  selected: boolean
  dragging: boolean
  canMoveUp: boolean
  canMoveDown: boolean
  onLayout: (e: LayoutChangeEvent) => void
  onOpen: () => void
  onLong: () => void
  onDelete: () => void
  onMove: (offset: number) => void
  onDragStart: (
    item: CategoryRecord,
    e: GestureResponderEvent,
    row: View | null,
  ) => void
  onDragMove: (e: GestureResponderEvent, g: PanResponderGestureState) => void
  onDragEnd: () => void
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const rowRef = useRef<View>(null)
  const itemRef = useRef(item)
  itemRef.current = item
  const cbRef = useRef({ selecting, onDragStart, onDragMove, onDragEnd })
  cbRef.current = { selecting, onDragStart, onDragMove, onDragEnd }

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !cbRef.current.selecting,
      onMoveShouldSetPanResponder: () => !cbRef.current.selecting,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => {
        cbRef.current.onDragStart(itemRef.current, e, rowRef.current)
      },
      onPanResponderMove: (e, g) => cbRef.current.onDragMove(e, g),
      onPanResponderRelease: () => cbRef.current.onDragEnd(),
      onPanResponderTerminate: () => cbRef.current.onDragEnd(),
    }),
  ).current

  const accessibilityActions = selecting ? undefined : [
    ...(canMoveUp ? [{ name: 'moveUp', label: 'Move up' }] : []),
    ...(canMoveDown ? [{ name: 'moveDown', label: 'Move down' }] : []),
  ]
  function onAccessibilityAction(e: AccessibilityActionEvent) {
    if (selecting) return
    const { actionName } = e.nativeEvent
    if ((actionName === 'moveUp' || actionName === 'decrement') && canMoveUp) onMove(-1)
    if ((actionName === 'moveDown' || actionName === 'increment') && canMoveDown) onMove(1)
  }

  return (
    <View
      ref={rowRef}
      collapsable={false}
      onLayout={onLayout}
      style={[styles.row, dragging && styles.rowGhost]}
    >
      <Pressable
        onPress={onOpen}
        onLongPress={onLong}
        delayLongPress={280}
        style={({ pressed }) => [
          styles.rowPress,
          pressed && !dragging && styles.rowPressed,
        ]}
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityState={selecting ? { checked: selected } : undefined}
        accessibilityLabel={item.name}
        accessibilityHint={selecting ? undefined : 'Opens the category editor'}
        accessibilityActions={accessibilityActions}
        onAccessibilityAction={onAccessibilityAction}
      >
        <Text style={styles.rowTitle} numberOfLines={1}>
          {formatCategoryLabel(item.name, item.emoji)}
        </Text>
      </Pressable>
      {!selecting ? (
        <View
          {...pan.panHandlers}
          style={styles.grip}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Reorder ${item.name}`}
          accessibilityHint="Hold and drag to move this category"
          accessibilityActions={accessibilityActions?.map((action) => ({
            name: action.name === 'moveUp' ? 'decrement' : 'increment',
            label: action.label,
          }))}
          onAccessibilityAction={onAccessibilityAction}
        >
          <MaterialIcons name="drag-indicator" size={22} color={colors.textMuted} />
        </View>
      ) : null}
      <View style={[styles.rowActions, selecting && styles.rowActionsSelect]}>
        {selecting ? (
          <Pressable
            onPress={onOpen}
            onLongPress={onLong}
            delayLongPress={280}
            style={styles.iconBtn}
            accessible={false}
          >
            <View style={[styles.checkbox, selected && styles.checkboxOn]}>
              {selected ? (
                <Ionicons name="checkmark" size={16} color={colors.onPrimary} />
              ) : null}
            </View>
          </Pressable>
        ) : (
          <Pressable
            onPress={onDelete}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel={`Delete ${item.name}`}
          >
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
          </Pressable>
        )}
      </View>
    </View>
  )
}

function targetIndex(
  contentY: number,
  items: CategoryRecord[],
  from: number,
  layouts: Map<string, { y: number; height: number }>,
): number {
  let y = space.sm
  let to = from
  for (let i = 0; i < items.length; i++) {
    const height = layouts.get(items[i]!.id)?.height ?? touchMin + 8
    const mid = y + height / 2
    y += height
    if (i < from && contentY < mid) to = Math.min(to, i)
    if (i > from && contentY > mid) to = Math.max(to, i)
  }
  return to
}

function moveRow(list: CategoryRecord[], from: number, to: number): CategoryRecord[] {
  if (from === to || from < 0 || to < 0 || to >= list.length) return list
  const next = [...list]
  const [moved] = next.splice(from, 1)
  if (!moved) return list
  next.splice(to, 0, moved)
  return next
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
  rowPress: {
    flex: 1,
    minWidth: 0,
    minHeight: touchMin,
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowGhost: {
    opacity: 0.28,
  },
  rowFloat: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 20,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    borderBottomWidth: 0,
  },
  grip: {
    minWidth: 36,
    minHeight: touchMin,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -space.xs,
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
})
}

/** Rules that set a deleted category stop setting it; a rule that did nothing else is removed. */
function rulesNote(count: number): string {
  if (count === 0) return ''
  return count === 1 ? ', and from 1 SMS rule' : `, and from ${count} SMS rules`
}
