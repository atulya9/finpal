import { useCallback, useRef, useState } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import {
  Alert,
  Pressable,
  ScrollView,
  Switch,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type PanResponderGestureState,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import {
  ACTIVITY_CARD_DEFS,
  ACTIVITY_CARD_PERIODS,
  CARD_PERIOD_LABELS,
  addableCardTypes,
  cardOption,
  isDefaultActivityLayout,
  newActivityCard,
  type ActivityCard,
  type ActivityCardType,
} from '../activityCards'
import { BottomSheet } from '../components/BottomSheet'
import { ReorderGrip, ReorderGripIcon, moveActions, onMoveAction } from '../components/ReorderGrip'
import { loadActivityLayout, resetActivityLayout, saveActivityLayout } from '../db/activityCards'
import { loadSavedFilters, type SavedFilterRecord } from '../db/savedFilters'
import { listMatchesNothing } from '../savedLists'
import { loadAccountRecords, loadCategoryRecords, loadLabelRecords } from '../storage'
import { newId } from '../db/util'
import { animateLayout } from '../layoutAnim'
import { font, opacity, space, touchMin, type ThemeColors } from '../theme'
import { BackButton, Button, Chip, IconButton } from '../ui'
import { useThemedStyles } from '../ThemeContext'
import { publishActivityLayout } from '../useActivityLayout'
import { useAndroidBackPress } from '../useAndroidBackPress'
import { useDragReorder } from '../useDragReorder'

const FLOAT_ELEVATION = 8
const FLOAT_SHADOW_RADIUS = 10
const FLOAT_SHADOW_OFFSET = 4

type Props = {
  onBack: () => void
}

/**
 * Choose which cards sit above Activity's transactions, and in what order.
 * Every change is saved at once. Cards that cannot be removed (the totals)
 * stay in a fixed row above the list: they are not part of the order.
 */
export function ActivityCardsScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  /** Cards that are always on: kept in front of the ones the user arranges. */
  const [fixed, setFixed] = useState<ActivityCard[]>([])
  const [cards, setCards] = useState<ActivityCard[] | null>(null)
  const [lists, setLists] = useState<SavedFilterRecord[]>([])
  /** The card whose settings sheet is open. */
  const [editingId, setEditingId] = useState<string | null>(null)

  const fixedRef = useRef<ActivityCard[]>([])
  const cardsRef = useRef<ActivityCard[]>([])
  const commitCards = useCallback((next: ActivityCard[]) => {
    cardsRef.current = next
    setCards(next)
  }, [])
  const show = useCallback(
    (layout: ActivityCard[]) => {
      const pinnedRows = layout.filter((card) => !ACTIVITY_CARD_DEFS[card.type].removable)
      fixedRef.current = pinnedRows
      setFixed(pinnedRows)
      commitCards(layout.filter((card) => ACTIVITY_CARD_DEFS[card.type].removable))
    },
    [commitCards],
  )

  const reload = useCallback(async () => {
    const [layout, nextLists] = await Promise.all([loadActivityLayout(), loadSavedFilters()])
    setLists(nextLists)
    show(layout)
  }, [show])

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

  /** Counts saves and resets, so only the newest one's result reaches Activity. */
  const writeSeq = useRef(0)

  function persist(next: ActivityCard[], nextFixed: ActivityCard[] = fixedRef.current) {
    const seq = ++writeSeq.current
    void saveActivityLayout([...nextFixed, ...next])
      .then((stored) => {
        if (seq === writeSeq.current) publishActivityLayout(stored)
      })
      .catch(() => {
        if (seq !== writeSeq.current) return
        void reload()
        Alert.alert('Activity cards', 'Could not save your cards. Please try again.')
      })
  }

  const drag = useDragReorder({
    itemsRef: cardsRef,
    commit: commitCards,
    persist,
    disabled: false,
  })
  const floatItem = cards?.find((item) => item.id === drag.draggingId)

  function change(next: ActivityCard[]) {
    if (drag.isDragging()) return
    animateLayout(200)
    commitCards(next)
    persist(next)
  }

  async function add(type: ActivityCardType) {
    const card = newActivityCard(type, `${type}:${newId()}`)
    if (ACTIVITY_CARD_DEFS[type].needsList) {
      // Read now: the focus reload may not have filled `lists` yet.
      const [fresh, categories, labels, accounts] = await Promise.all([
        loadSavedFilters().catch(() => lists),
        loadCategoryRecords(),
        loadLabelRecords(),
        loadAccountRecords(),
      ])
      const usable = fresh.filter(
        (item) => !listMatchesNothing(item.filter, { categories, labels, accounts }),
      )
      if (usable.length === 0) {
        Alert.alert(
          ACTIVITY_CARD_DEFS[type].title,
          'Save a list first: on Activity, open the filters and tap “Save as list”.',
        )
        return
      }
      card.savedFilterId = usable[0]!.id
    }
    change([...cardsRef.current, card])
    if (isConfigurable(card)) setEditingId(card.id)
  }

  /** Change one card's settings, wherever it sits, and save. */
  function updateCard(id: string, patch: Partial<ActivityCard>) {
    if (drag.isDragging()) return
    const apply = (card: ActivityCard) => (card.id === id ? { ...card, ...patch } : card)
    const nextFixed = fixedRef.current.map(apply)
    const next = cardsRef.current.map(apply)
    fixedRef.current = nextFixed
    setFixed(nextFixed)
    commitCards(next)
    persist(next, nextFixed)
  }

  function remove(id: string) {
    change(cardsRef.current.filter((card) => card.id !== id))
  }

  function reset() {
    if (drag.isDragging()) return
    const seq = ++writeSeq.current
    void resetActivityLayout()
      .then(loadActivityLayout)
      .then((layout) => {
        if (seq !== writeSeq.current) return
        animateLayout(200)
        show(layout)
        publishActivityLayout(layout)
      })
      .catch(() => {
        Alert.alert('Activity cards', 'Could not reset your cards. Please try again.')
      })
  }

  const layout = cards ? [...fixed, ...cards] : null
  const editing = layout?.find((card) => card.id === editingId) ?? null
  const addable = layout ? addableCardTypes(layout) : []
  const changed = layout !== null && !isDefaultActivityLayout(layout)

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
          {changed ? (
            <Button
              variant="text"
              size="sm"
              label="Reset"
              onPress={reset}
              accessibilityLabel="Reset cards to the default"
              style={styles.reset}
            />
          ) : null}
        </View>
        <Text style={styles.heading}>Activity cards</Text>
        <Text style={styles.subheading}>
          Choose what sits above your transactions. Drag to set the order.
        </Text>
      </View>

      {fixed.map((card) => (
        <Pressable
          key={card.id}
          onPress={() => setEditingId(card.id)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`${ACTIVITY_CARD_DEFS[card.type].title} settings`}
        >
          <CardCopy card={card} lists={lists} />
          <Text style={styles.fixedNote}>Always shown</Text>
        </Pressable>
      ))}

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
          {(cards ?? []).map((item, index) => (
            <CardRow
              key={item.id}
              item={item}
              lists={lists}
              onEdit={isConfigurable(item) ? () => setEditingId(item.id) : undefined}
              dragging={drag.draggingId === item.id}
              canMoveUp={index > 0}
              canMoveDown={index < (cards?.length ?? 0) - 1}
              onLayout={drag.rowLayout(item.id)}
              onRemove={() => remove(item.id)}
              onMove={(offset) => drag.move(item.id, offset)}
              onDragStart={drag.startDrag}
              onDragMove={drag.moveDrag}
              onDragEnd={drag.endDrag}
            />
          ))}
          {addable.length > 0 ? (
            <View style={styles.addSection}>
              <Text style={styles.addHeading}>Not on Activity</Text>
              {addable.map((type) => (
                <View key={type} style={styles.row}>
                  <CardCopy type={type} muted />
                  <Button
                    variant="text"
                    size="sm"
                    label="Add"
                    icon="add"
                    onPress={() => void add(type)}
                    accessibilityLabel={`Add ${ACTIVITY_CARD_DEFS[type].title}`}
                  />
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>
      </View>
      {floatItem ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.row, styles.rowFloat, { top: drag.floatTop }]}
        >
          <CardCopy card={floatItem} lists={lists} />
          <ReorderGripIcon />
          <View style={styles.rowActions}>
            <Ionicons name="remove-circle-outline" size={20} color={colors.danger} />
          </View>
        </View>
      ) : null}
      <BottomSheet visible={editing !== null} onClose={() => setEditingId(null)} scroll>
        {editing ? (
          <CardSettings
            card={editing}
            lists={lists}
            onChange={(patch) => updateCard(editing.id, patch)}
            onDone={() => setEditingId(null)}
          />
        ) : null}
      </BottomSheet>
    </SafeAreaView>
  )
}

/** True when the card has something to set: a pin, a list, a period or a display option. */
function isConfigurable(card: ActivityCard): boolean {
  const def = ACTIVITY_CARD_DEFS[card.type]
  return def.pinnable || def.takesList || def.takesPeriod || def.options.length > 0
}

/** What the card is set to, e.g. `Eating out · This year · Pinned`. Empty when all default. */
function settingsSummary(card: ActivityCard, lists: readonly SavedFilterRecord[]): string {
  const def = ACTIVITY_CARD_DEFS[card.type]
  const parts: string[] = []
  const list = card.savedFilterId ? lists.find((item) => item.id === card.savedFilterId) : null
  if (list) parts.push(list.name)
  else if (def.needsList) parts.push('No list picked')
  if (def.takesPeriod && card.period !== 'screen') parts.push(CARD_PERIOD_LABELS[card.period])
  for (const option of def.options) {
    const value = cardOption(card, option.key)
    if (value === option.choices[0]!.value) continue
    const choice = option.choices.find((item) => item.value === value)
    if (choice) parts.push(`${option.label} ${choice.label.toLowerCase()}`)
  }
  if (def.pinnable) parts.push(card.pinned ? 'Pinned' : 'Not pinned')
  return parts.join(' · ')
}

function CardCopy({
  type,
  card,
  lists = [],
  muted = false,
}: {
  type?: ActivityCardType
  card?: ActivityCard
  lists?: readonly SavedFilterRecord[]
  muted?: boolean
}) {
  const { styles } = useThemedStyles(makeStyles)
  const def = ACTIVITY_CARD_DEFS[(card?.type ?? type)!]
  const summary = card ? settingsSummary(card, lists) : ''
  return (
    <View style={styles.copy}>
      <Text style={[styles.rowTitle, muted && styles.rowTitleMuted]} numberOfLines={1}>
        {def.title}
      </Text>
      <Text style={styles.rowBody} numberOfLines={2}>
        {summary ||
          (def.monthOnly ? `${def.description}. Shown for a single month.` : def.description)}
      </Text>
    </View>
  )
}

function CardSettings({
  card,
  lists,
  onChange,
  onDone,
}: {
  card: ActivityCard
  lists: readonly SavedFilterRecord[]
  onChange: (patch: Partial<ActivityCard>) => void
  onDone: () => void
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const def = ACTIVITY_CARD_DEFS[card.type]
  return (
    <View style={styles.sheet}>
      <View style={styles.sheetHead}>
        <Text style={styles.sheetTitle}>{def.title}</Text>
        <Button variant="text" size="sm" label="Done" onPress={onDone} />
      </View>
      {def.pinnable ? (
        <View style={styles.sheetSwitch}>
          <View style={styles.copy}>
            <Text style={styles.rowTitle}>Pin to top</Text>
            <Text style={styles.rowBody}>
              {card.type === 'totals'
                ? 'The totals shrink into a bar that stays in view as you scroll.'
                : 'Progress on one budget stays in view as you scroll: the one you filtered to, or the first.'}
            </Text>
          </View>
          <Switch
            value={card.pinned}
            onValueChange={(pinned) => onChange({ pinned })}
            trackColor={{ true: colors.primary, false: colors.border }}
            accessibilityLabel="Pin to top"
          />
        </View>
      ) : null}
      {def.takesList ? (
        <View style={styles.sheetSection}>
          <Text style={styles.sheetLabel}>List</Text>
          <View style={styles.chipCloud}>
            {def.needsList ? null : (
              <Chip
                label="Activity’s filters"
                selected={card.savedFilterId === null}
                onPress={() => onChange({ savedFilterId: null })}
              />
            )}
            {lists.map((list) => (
              <Chip
                key={list.id}
                label={list.name}
                selected={card.savedFilterId === list.id}
                onPress={() => onChange({ savedFilterId: list.id })}
              />
            ))}
          </View>
          {lists.length === 0 ? (
            <Text style={styles.rowBody}>
              No lists yet. On Activity, open the filters and tap “Save as list”.
            </Text>
          ) : null}
        </View>
      ) : null}
      {def.takesPeriod ? (
        <View style={styles.sheetSection}>
          <Text style={styles.sheetLabel}>Period</Text>
          <View style={styles.chipCloud}>
            {ACTIVITY_CARD_PERIODS.map((period) => (
              <Chip
                key={period}
                label={CARD_PERIOD_LABELS[period]}
                selected={card.period === period}
                onPress={() => onChange({ period })}
              />
            ))}
          </View>
        </View>
      ) : null}
      {def.options.map((option) => (
        <View key={option.key} style={styles.sheetSection}>
          <Text style={styles.sheetLabel}>{option.label}</Text>
          <View style={styles.chipCloud}>
            {option.choices.map((choice) => (
              <Chip
                key={String(choice.value)}
                label={choice.label}
                selected={cardOption(card, option.key) === choice.value}
                onPress={() =>
                  onChange({ options: { ...card.options, [option.key]: choice.value } })
                }
              />
            ))}
          </View>
        </View>
      ))}
    </View>
  )
}

function CardRow({
  item,
  lists,
  onEdit,
  dragging,
  canMoveUp,
  canMoveDown,
  onLayout,
  onRemove,
  onMove,
  onDragStart,
  onDragMove,
  onDragEnd,
}: {
  item: ActivityCard
  lists: readonly SavedFilterRecord[]
  /** Opens the card's settings. Missing when it has none. */
  onEdit?: () => void
  dragging: boolean
  canMoveUp: boolean
  canMoveDown: boolean
  onLayout: (e: LayoutChangeEvent) => void
  onRemove: () => void
  onMove: (offset: number) => void
  onDragStart: (item: ActivityCard, e: GestureResponderEvent, row: View | null) => void
  onDragMove: (e: GestureResponderEvent, g: PanResponderGestureState) => void
  onDragEnd: () => void
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const rowRef = useRef<View>(null)
  const title = ACTIVITY_CARD_DEFS[item.type].title

  return (
    <View
      ref={rowRef}
      collapsable={false}
      onLayout={onLayout}
      style={[styles.row, dragging && styles.rowGhost]}
      accessible
      accessibilityLabel={title}
      accessibilityActions={moveActions(canMoveUp, canMoveDown)}
      onAccessibilityAction={(e) => onMoveAction(e, canMoveUp, canMoveDown, onMove)}
    >
      {onEdit ? (
        <Pressable
          onPress={onEdit}
          style={({ pressed }) => [styles.copyHit, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`${title} settings`}
        >
          <CardCopy card={item} lists={lists} />
          <Ionicons name="options-outline" size={18} color={colors.textMuted} />
        </Pressable>
      ) : (
        <CardCopy card={item} lists={lists} />
      )}
      <ReorderGrip
        name={title}
        noun="card"
        canMoveUp={canMoveUp}
        canMoveDown={canMoveDown}
        onMove={onMove}
        onDragStart={(e) => onDragStart(item, e, rowRef.current)}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
      />
      <View style={styles.rowActions}>
        <IconButton
          icon="remove-circle-outline"
          tone="danger"
          accessibilityLabel={`Remove ${title}`}
          onPress={onRemove}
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
      // Tall enough for Reset, so the list does not shift when it appears mid-drag.
      minHeight: touchMin,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    reset: {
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
    copy: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    rowTitle: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    rowTitleMuted: {
      color: colors.textMuted,
    },
    rowBody: {
      fontSize: font.small,
      color: colors.textMuted,
      lineHeight: 18,
    },
    fixedNote: {
      fontSize: font.small,
      color: colors.textMuted,
    },
    rowActions: {
      width: touchMin,
      minHeight: touchMin,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    addSection: {
      marginTop: space.lg,
    },
    pressed: {
      opacity: opacity.pressed,
    },
    copyHit: {
      flex: 1,
      minWidth: 0,
      minHeight: touchMin,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
    },
    sheet: {
      paddingHorizontal: space.lg,
      paddingBottom: space.lg,
      gap: space.lg,
    },
    sheetHead: {
      minHeight: touchMin,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sheetTitle: {
      fontSize: font.label,
      fontWeight: '700',
      color: colors.text,
    },
    sheetSwitch: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
    },
    sheetSection: {
      gap: space.sm,
    },
    sheetLabel: {
      fontSize: font.small,
      fontWeight: '700',
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    chipCloud: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: space.sm,
    },
    addHeading: {
      paddingHorizontal: space.lg,
      paddingBottom: space.sm,
      fontSize: font.caption,
      fontWeight: '700',
      color: colors.textMuted,
      textTransform: 'uppercase',
    },
  })
}
