import { useCallback, useRef, useState } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import {
  Alert,
  ScrollView,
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
  addableCardTypes,
  isDefaultActivityLayout,
  newActivityCard,
  type ActivityCard,
  type ActivityCardType,
} from '../activityCards'
import { ReorderGrip, ReorderGripIcon, moveActions, onMoveAction } from '../components/ReorderGrip'
import { loadActivityLayout, resetActivityLayout, saveActivityLayout } from '../db/activityCards'
import { newId } from '../db/util'
import { animateLayout } from '../layoutAnim'
import { font, space, touchMin, type ThemeColors } from '../theme'
import { BackButton, Button, IconButton } from '../ui'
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
    show(await loadActivityLayout())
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

  function persist(next: ActivityCard[]) {
    const seq = ++writeSeq.current
    void saveActivityLayout([...fixedRef.current, ...next])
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

  function add(type: ActivityCardType) {
    change([...cardsRef.current, newActivityCard(type, `${type}:${newId()}`)])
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
        <View key={card.id} style={styles.row}>
          <CardCopy type={card.type} />
          <Text style={styles.fixedNote}>Always shown</Text>
        </View>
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
                    onPress={() => add(type)}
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
          <CardCopy type={floatItem.type} />
          <ReorderGripIcon />
          <View style={styles.rowActions}>
            <Ionicons name="remove-circle-outline" size={20} color={colors.danger} />
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  )
}

function CardCopy({ type, muted = false }: { type: ActivityCardType; muted?: boolean }) {
  const { styles } = useThemedStyles(makeStyles)
  const def = ACTIVITY_CARD_DEFS[type]
  return (
    <View style={styles.copy}>
      <Text style={[styles.rowTitle, muted && styles.rowTitleMuted]} numberOfLines={1}>
        {def.title}
      </Text>
      <Text style={styles.rowBody} numberOfLines={2}>
        {def.monthOnly ? `${def.description}. Shown for a single month.` : def.description}
      </Text>
    </View>
  )
}

function CardRow({
  item,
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
  const { styles } = useThemedStyles(makeStyles)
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
      <CardCopy type={item.type} />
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
