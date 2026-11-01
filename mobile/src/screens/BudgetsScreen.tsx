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
import { TourHint } from '../components/TourHint'
import { formatBudgetWhen } from '../budgetSchedule'
import { formatBudgetScope, formatBudgetTitle, formatPaiseAsInr } from '../format'
import { animateLayout } from '../layoutAnim'
import type { SettingsStackParamList } from '../navigation'
import {
  deleteBudget,
  deleteBudgets,
  loadBudgetRecords,
  setBudgetPinOrder,
  type BudgetRecord,
} from '../storage'
import { displayAccent, font, opacity, radius, space, touchMin, type ThemeColors } from '../theme'
import { BackButton, Button, IconButton } from '../ui'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

const CHECKBOX_SIZE = 24
const FLOAT_ELEVATION = 8
const FLOAT_SHADOW_RADIUS = 10
const FLOAT_SHADOW_OFFSET = 4
const GRIP_MIN_WIDTH = 36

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
  const navigation = useNavigation<NativeStackNavigationProp<SettingsStackParamList>>()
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
        .filter((b) => b.pinOrder !== null)
        .sort((a, b) => (a.pinOrder ?? 0) - (b.pinOrder ?? 0)),
    [budgets],
  )
  const hidden = useMemo(() => (budgets ?? []).filter((b) => b.pinOrder === null), [budgets])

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
  const floatItem = draggingBudget?.type === 'budget' ? draggingBudget.budget : null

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
    return setBudgetPinOrder(next.map((b) => b.id)).then(setBudgets)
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
    const from = rowsRef.current.findIndex((r) => r.type === 'budget' && r.budget.id === session.id)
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
    commitRows(buildRows(shown, rest, { dragging: false }))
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
      <View ref={rootRef} style={styles.root} onLayout={measureRoot} collapsable={false}>
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <BackButton label="Customize" onPress={onBack} />
            {budgets && budgets.length > 0 ? (
              <Button
                variant="text"
                size="sm"
                label={selecting ? 'Cancel' : 'Select'}
                onPress={() => (selecting ? exitSelectMode() : enterSelectMode())}
                accessibilityLabel={selecting ? 'Cancel selection' : 'Select budgets'}
                style={styles.selectToggle}
              />
            ) : null}
          </View>
          <Text style={styles.heading}>Budgets</Text>
          <Text style={styles.subheading}>
            Hold the six dots and drag to show a budget on Activity. Tap to edit.
          </Text>
        </View>

        <TourHint place="Settings:Budgets" />

        <TourAnchor id="budgets-list" style={styles.listWrap}>
          {budgets && budgets.length === 0 ? (
            <View style={styles.listEmpty}>
              <View style={styles.empty}>
                <Text style={styles.emptyTitle}>No budgets yet</Text>
                <Text style={styles.emptyBody}>Add one to cap spend by category or overall.</Text>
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
                style={styles.listWrap}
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
                        selecting ? toggleSelected(row.budget.id) : enterSelectMode(row.budget.id)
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
            <Button
              variant="danger"
              icon="trash-outline"
              label="Delete selected"
              disabled={selectedCount === 0}
              onPress={confirmDeleteSelected}
            />
          ) : (
            <TourAnchor id="budgets-add">
              <Button
                label="New budget"
                icon="add"
                iconSize={22}
                onPress={() => navigation.navigate('BudgetEditor', { kind: 'create' })}
              />
            </TourAnchor>
          )}
        </View>
        {floatItem ? (
          <View
            pointerEvents="none"
            style={[styles.row, styles.rowFloat, { top: floatTop - rootPageY.current }]}
          >
            <BudgetRowBody item={floatItem} />
            <View style={styles.grip}>
              <MaterialIcons name="drag-indicator" size={22} color={colors.textMuted} />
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
  onDragStart: (item: BudgetRecord, e: GestureResponderEvent, row: View | null) => void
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
        style={({ pressed }) => [styles.rowPress, pressed && !dragging && styles.rowPressed]}
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityState={selecting ? { checked: selected } : undefined}
        accessibilityLabel={budgetTitle(item)}
      >
        <BudgetRowBody item={item} />
      </Pressable>
      {selecting ? (
        <View style={[styles.checkbox, selected && styles.checkboxOn]}>
          {selected ? <Ionicons name="checkmark" size={16} color={colors.onPrimary} /> : null}
        </View>
      ) : (
        <>
          <View
            {...pan.panHandlers}
            style={styles.grip}
            hitSlop={{ top: space.sm, bottom: space.sm, left: space.sm, right: space.xs }}
            accessibilityRole="adjustable"
            accessibilityLabel={`Reorder ${budgetTitle(item)}`}
            accessibilityHint="Hold and drag to move this budget"
          >
            <MaterialIcons name="drag-indicator" size={22} color={colors.textMuted} />
          </View>
          <IconButton
            icon="trash-outline"
            tone="danger"
            accessibilityLabel={`Delete ${budgetTitle(item)}`}
            onPress={onDelete}
          />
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
      <View style={[styles.colorDot, { backgroundColor: displayAccent(item.color, scheme) }]} />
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
  const rows: RowItem[] = [{ type: 'header', key: 'header-shown', title: 'Displayed' }]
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
    const height = stored?.height ?? (item.type === 'header' || item.type === 'empty' ? 36 : 56)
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
  return formatBudgetTitle(item)
}

/** A named budget shows its scope here, since the title no longer does. */
function budgetMeta(item: BudgetRecord): string {
  const when = formatBudgetWhen(item)
  return item.name ? `${formatBudgetScope(item)} · ${when}` : when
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
      minHeight: touchMin + space.sm,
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
      opacity: opacity.pressed,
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
    colorDot: {
      width: 28,
      height: 28,
      borderRadius: radius.pill,
    },
    grip: {
      minWidth: GRIP_MIN_WIDTH,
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
      marginTop: space.xxs,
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
  })
}
