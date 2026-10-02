import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type PanResponderGestureState,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons, MaterialIcons } from '@expo/vector-icons'
import { TourAnchor } from '../components/TourAnchor'
import { formatBudgetScope, formatPaiseAsInr } from '../format'
import { animateLayout } from '../layoutAnim'
import type { SettingsStackParamList } from '../navigation'
import {
  deleteBudget,
  deleteBudgets,
  loadBudgetRecords,
  setBudgetDisplayOrder,
  type BudgetRecord,
  type BudgetRepeat,
} from '../storage'
import {
  displayAccent,
  font,
  radius,
  space,
  touchMin,
  type ThemeColors,
} from '../theme'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  onBack: () => void
}

type RowItem =
  | { type: 'header'; key: string; title: string }
  | { type: 'empty'; key: string; text: string }
  | { type: 'budget'; key: string; budget: BudgetRecord }

type DragSession = {
  id: string
  grabOffsetY: number
}

export function BudgetsScreen({ onBack }: Props) {
  const navigation =
    useNavigation<NativeStackNavigationProp<SettingsStackParamList>>()
  const { colors, styles } = useThemedStyles(makeStyles)
  const [budgets, setBudgets] = useState<BudgetRecord[] | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [rows, setRows] = useState<RowItem[]>([])
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [floatTop, setFloatTop] = useState(0)

  const rowsRef = useRef<RowItem[]>([])
  const layouts = useRef(new Map<string, { y: number; height: number }>())
  const dragRef = useRef<DragSession | null>(null)
  const endingRef = useRef(false)
  const scrollRef = useRef<ScrollView>(null)
  const listWrapRef = useRef<View>(null)
  const rootRef = useRef<View>(null)
  const scrollY = useRef(0)
  const listPageY = useRef(0)
  const listHeight = useRef(0)
  const rootPageY = useRef(0)

  const reload = useCallback(async () => {
    setBudgets(await loadBudgetRecords())
  }, [])

  useFocusEffect(
    useCallback(() => {
      void reload()
    }, [reload]),
  )

  const displayed = useMemo(
    () =>
      (budgets ?? [])
        .filter((b) => b.displayOrder !== null)
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)),
    [budgets],
  )
  const hidden = useMemo(
    () => (budgets ?? []).filter((b) => b.displayOrder === null),
    [budgets],
  )

  useEffect(() => {
    if (draggingId) return
    const next = buildRows(displayed, hidden, { dragging: false })
    rowsRef.current = next
    setRows(next)
  }, [displayed, hidden, draggingId])

  const selectedCount = selected.size
  const draggingBudget = draggingId
    ? rows.find((r) => r.type === 'budget' && r.budget.id === draggingId)
    : undefined
  const floatItem =
    draggingBudget?.type === 'budget' ? draggingBudget.budget : null

  function commitRows(next: RowItem[]) {
    rowsRef.current = next
    setRows(next)
  }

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

  function persistDisplayed(next: BudgetRecord[]) {
    return setBudgetDisplayOrder(next.map((b) => b.id)).then(setBudgets)
  }

  function startDrag(item: BudgetRecord, e: GestureResponderEvent, row: View | null) {
    if (selecting) return
    endingRef.current = false
    const pageY = e.nativeEvent.pageY
    const withoutEmpty = rowsRef.current.filter((r) => r.type !== 'empty')
    commitRows(withoutEmpty)
    dragRef.current = { id: item.id, grabOffsetY: 28 }
    setDraggingId(item.id)
    setFloatTop(pageY - 28)
    measureRoot()
    measureList()
    row?.measureInWindow((_x, y) => {
      if (!dragRef.current || dragRef.current.id !== item.id) return
      dragRef.current.grabOffsetY = pageY - y
      setFloatTop(y)
    })
  }

  function moveDrag(_e: GestureResponderEvent, g: PanResponderGestureState) {
    const session = dragRef.current
    if (!session || endingRef.current) return
    const pageY = g.moveY || _e.nativeEvent.pageY
    setFloatTop(pageY - session.grabOffsetY)

    const contentY = pageY - listPageY.current + scrollY.current
    const from = rowsRef.current.findIndex(
      (r) => r.type === 'budget' && r.budget.id === session.id,
    )
    if (from < 0) return
    const dest = targetIndex(contentY, rowsRef.current, from, layouts.current)
    const next = moveRow(rowsRef.current, from, dest)
    if (next !== rowsRef.current) commitRows(next)

    maybeAutoScroll(pageY)
  }

  function maybeAutoScroll(pageY: number) {
    const yInList = pageY - listPageY.current
    const edge = 52
    let next = scrollY.current
    if (yInList < edge) next = Math.max(0, scrollY.current - 18)
    else if (yInList > listHeight.current - edge) next = scrollY.current + 18
    else return
    scrollY.current = next
    scrollRef.current?.scrollTo({ y: next, animated: false })
  }

  function endDrag() {
    if (endingRef.current) return
    endingRef.current = true
    const session = dragRef.current
    dragRef.current = null
    setDraggingId(null)
    if (!session) return

    const { displayed: shown, hidden: rest } = splitSections(rowsRef.current)
    let overflow = false
    if (shown.length > 3) {
      overflow = true
      rest.unshift(...shown.splice(3))
    }
    commitRows(buildRows(shown, rest, { dragging: false }))
    if (overflow) {
      Alert.alert('Activity', 'You can show up to 3 budgets.')
    }
    void persistDisplayed(shown)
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
    animateLayout(200)
    setSelecting(true)
    setSelected(initial ? new Set([initial]) : new Set())
  }

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function confirmDelete(item: BudgetRecord) {
    Alert.alert(
      'Delete budget?',
      `${budgetTitle(item)} · ${formatPaiseAsInr(item.amountPaise)} will be removed. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteBudget(item.id).then(setBudgets)
          },
        },
      ],
    )
  }

  function confirmDeleteSelected() {
    const ids = [...selected]
    if (ids.length === 0) return
    Alert.alert(
      ids.length === 1 ? 'Delete budget?' : `Delete ${ids.length} budgets?`,
      'This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteBudgets(ids).then((next) => {
              setBudgets(next)
              exitSelectMode()
            })
          },
        },
      ],
    )
  }

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    scrollY.current = e.nativeEvent.contentOffset.y
  }

  function onRowLayout(key: string, e: LayoutChangeEvent) {
    const { y, height } = e.nativeEvent.layout
    layouts.current.set(key, { y, height })
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View
        ref={rootRef}
        style={styles.root}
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
          {budgets && budgets.length > 0 ? (
            <Pressable
              onPress={() =>
                selecting ? exitSelectMode() : enterSelectMode()
              }
              style={styles.selectToggle}
              accessibilityRole="button"
              accessibilityLabel={
                selecting ? 'Cancel selection' : 'Select budgets'
              }
            >
              <Text style={styles.selectToggleText}>
                {selecting ? 'Cancel' : 'Select'}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.heading}>Budgets</Text>
        <Text style={styles.subheading}>
          Hold the six dots and drag to show a budget on Activity (max 3). Tap
          to edit.
        </Text>
      </View>

      <TourAnchor id="budgets-list" style={styles.listWrap}>
      {budgets && budgets.length === 0 ? (
        <View style={styles.listEmpty}>
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No budgets yet</Text>
            <Text style={styles.emptyBody}>
              Add one to cap spend by category or overall.
            </Text>
          </View>
        </View>
      ) : (
        <View
          ref={listWrapRef}
          style={styles.listWrap}
          onLayout={measureList}
          collapsable={false}
        >
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.list}
            scrollEnabled={draggingId === null}
            onScroll={onScroll}
            scrollEventThrottle={16}
            keyboardShouldPersistTaps="handled"
          >
            {rows.map((row) => {
              if (row.type === 'header') {
                return (
                  <Text
                    key={row.key}
                    style={[
                      styles.sectionTitle,
                      row.key === 'header-hidden' && styles.sectionTitleSpaced,
                    ]}
                    onLayout={(e) => onRowLayout(row.key, e)}
                  >
                    {row.title}
                  </Text>
                )
              }
              if (row.type === 'empty') {
                return (
                  <Text
                    key={row.key}
                    style={styles.sectionEmpty}
                    onLayout={(e) => onRowLayout(row.key, e)}
                  >
                    {row.text}
                  </Text>
                )
              }
              return (
                <BudgetRow
                  key={row.key}
                  item={row.budget}
                  selecting={selecting}
                  selected={selected.has(row.budget.id)}
                  dragging={draggingId === row.budget.id}
                  onLayout={(e) => onRowLayout(row.key, e)}
                  onOpen={() =>
                    selecting
                      ? toggleSelected(row.budget.id)
                      : navigation.navigate('BudgetEditor', {
                          kind: 'edit',
                          budget: row.budget,
                        })
                  }
                  onLong={() =>
                    selecting
                      ? toggleSelected(row.budget.id)
                      : enterSelectMode(row.budget.id)
                  }
                  onDelete={() => confirmDelete(row.budget)}
                  onDragStart={startDrag}
                  onDragMove={moveDrag}
                  onDragEnd={endDrag}
                />
              )
            })}
          </ScrollView>
        </View>
      )}
      </TourAnchor>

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
            <Ionicons name="trash-outline" size={20} color={colors.onDanger} />
            <Text style={styles.deleteBtnText}>Delete selected</Text>
          </Pressable>
        ) : (
          <TourAnchor id="budgets-add">
          <Pressable
            onPress={() => navigation.navigate('BudgetEditor', { kind: 'create' })}
            style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}
          >
            <Ionicons name="add" size={22} color={colors.onPrimary} />
            <Text style={styles.addBtnText}>New budget</Text>
          </Pressable>
          </TourAnchor>
        )}
      </View>
      {floatItem ? (
        <View
          pointerEvents="none"
          style={[
            styles.row,
            styles.rowFloat,
            { top: floatTop - rootPageY.current },
          ]}
        >
          <BudgetRowBody item={floatItem} />
          <View style={styles.grip}>
            <MaterialIcons
              name="drag-indicator"
              size={22}
              color={colors.textMuted}
            />
          </View>
          <View style={styles.iconBtn}>
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
          </View>
        </View>
      ) : null}
      </View>
    </SafeAreaView>
  )
}

function BudgetRow({
  item,
  selecting,
  selected,
  dragging,
  onLayout,
  onOpen,
  onLong,
  onDelete,
  onDragStart,
  onDragMove,
  onDragEnd,
}: {
  item: BudgetRecord
  selecting: boolean
  selected: boolean
  dragging: boolean
  onLayout: (e: LayoutChangeEvent) => void
  onOpen: () => void
  onLong: () => void
  onDelete: () => void
  onDragStart: (
    item: BudgetRecord,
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
  const cbRef = useRef({
    selecting,
    onDragStart,
    onDragMove,
    onDragEnd,
  })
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
      onPanResponderMove: (e, g) => {
        cbRef.current.onDragMove(e, g)
      },
      onPanResponderRelease: () => cbRef.current.onDragEnd(),
      onPanResponderTerminate: () => cbRef.current.onDragEnd(),
    }),
  ).current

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
        accessibilityLabel={budgetTitle(item)}
      >
        <BudgetRowBody item={item} />
      </Pressable>
      {selecting ? (
        <View style={[styles.checkbox, selected && styles.checkboxOn]}>
          {selected ? (
            <Ionicons name="checkmark" size={16} color={colors.onPrimary} />
          ) : null}
        </View>
      ) : (
        <>
          <View
            {...pan.panHandlers}
            style={styles.grip}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
            accessibilityRole="adjustable"
            accessibilityLabel={`Reorder ${budgetTitle(item)}`}
            accessibilityHint="Hold and drag to move this budget"
          >
            <MaterialIcons
              name="drag-indicator"
              size={22}
              color={colors.textMuted}
            />
          </View>
          <Pressable
            onPress={onDelete}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel={`Delete ${budgetTitle(item)}`}
          >
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
          </Pressable>
        </>
      )}
    </View>
  )
}

function BudgetRowBody({ item }: { item: BudgetRecord }) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const { scheme } = useTheme()
  return (
    <>
      <View
        style={[
          styles.colorDot,
          { backgroundColor: displayAccent(item.color, scheme) },
        ]}
      />
      <View style={styles.rowMain}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {budgetTitle(item)}
        </Text>
        <Text style={styles.rowMeta}>{budgetMeta(item)}</Text>
      </View>
      <Text style={styles.rowAmount}>{formatPaiseAsInr(item.amountPaise)}</Text>
    </>
  )
}

function buildRows(
  displayed: BudgetRecord[],
  hidden: BudgetRecord[],
  opts: { dragging: boolean },
): RowItem[] {
  const rows: RowItem[] = [
    { type: 'header', key: 'header-shown', title: 'Displayed' },
  ]
  if (displayed.length === 0 && !opts.dragging) {
    rows.push({
      type: 'empty',
      key: 'empty-shown',
      text: 'None yet. Drag one here.',
    })
  }
  for (const budget of displayed) {
    rows.push({ type: 'budget', key: budget.id, budget })
  }
  rows.push({ type: 'header', key: 'header-hidden', title: 'Not displayed' })
  if (hidden.length === 0 && !opts.dragging) {
    rows.push({
      type: 'empty',
      key: 'empty-hidden',
      text: 'All budgets are on Activity.',
    })
  }
  for (const budget of hidden) {
    rows.push({ type: 'budget', key: budget.id, budget })
  }
  return rows
}

function splitSections(list: RowItem[]): {
  displayed: BudgetRecord[]
  hidden: BudgetRecord[]
} {
  const displayed: BudgetRecord[] = []
  const hidden: BudgetRecord[] = []
  let section: 'shown' | 'hidden' = 'shown'
  for (const row of list) {
    if (row.type === 'header' && row.key === 'header-hidden') {
      section = 'hidden'
      continue
    }
    if (row.type !== 'budget') continue
    if (section === 'shown') displayed.push(row.budget)
    else hidden.push(row.budget)
  }
  return { displayed, hidden }
}

function targetIndex(
  contentY: number,
  items: RowItem[],
  from: number,
  layouts: Map<string, { y: number; height: number }>,
): number {
  const first = items[0]
  let y = (first && layouts.get(first.key)?.y) ?? 0
  let to = from
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    if (!item) continue
    const stored = layouts.get(item.key)
    const height =
      stored?.height ?? (item.type === 'header' || item.type === 'empty' ? 36 : 56)
    const mid = y + height / 2
    y += height
    if (i === from) continue
    if (i < from && contentY < mid) to = Math.min(to, i)
    if (i > from && contentY > mid) to = Math.max(to, i)
  }
  return Math.max(1, Math.min(to, items.length - 1))
}

function moveRow(list: RowItem[], from: number, to: number): RowItem[] {
  if (from === to || from < 0 || to < 0 || to >= list.length) return list
  const next = [...list]
  const [moved] = next.splice(from, 1)
  if (!moved) return list
  next.splice(to, 0, moved)
  return next
}

function budgetTitle(item: BudgetRecord): string {
  return formatBudgetScope(item)
}

function budgetMeta(item: BudgetRecord): string {
  const kind = repeatLabel(item.repeat)
  const start = formatDay(item.startsAt)
  if (item.repeat === 'none' && item.endsAt) {
    return `${kind} · ${start} – ${formatDay(item.endsAt)}`
  }
  if (item.endsAt) return `${kind} · from ${start} until ${formatDay(item.endsAt)}`
  return `${kind} · from ${start}`
}

function repeatLabel(repeat: BudgetRepeat): string {
  if (repeat === 'yearly') return 'Yearly'
  if (repeat === 'none') return 'Custom'
  return 'Monthly'
}

function formatDay(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  root: {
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
  sectionTitle: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.sm,
    fontSize: font.body,
    fontWeight: '700',
    color: colors.text,
  },
  sectionTitleSpaced: {
    paddingTop: space.xl,
  },
  sectionEmpty: {
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
    fontSize: font.small,
    color: colors.textMuted,
  },
  list: {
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
    gap: space.sm,
  },
  rowPress: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  rowPressed: {
    opacity: 0.92,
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
  colorDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  grip: {
    minWidth: 36,
    minHeight: touchMin,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -space.xs,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    marginRight: space.sm,
  },
  rowTitle: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.text,
  },
  rowMeta: {
    marginTop: 2,
    fontSize: font.caption,
    color: colors.textMuted,
  },
  rowAmount: {
    fontSize: font.body,
    fontWeight: '700',
    color: colors.text,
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
