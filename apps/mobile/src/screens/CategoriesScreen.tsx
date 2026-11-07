import { useCallback, useRef, useState } from 'react'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import {
  Alert,
  Pressable,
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
import { ReorderGrip, ReorderGripIcon, moveActions, onMoveAction } from '../components/ReorderGrip'
import { TourAnchor } from '../components/TourAnchor'
import { TourHint } from '../components/TourHint'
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
import { font, opacity, radius, space, touchMin, type ThemeColors } from '../theme'
import { BackButton, Button, IconButton } from '../ui'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'
import { useDragReorder } from '../useDragReorder'

const CHECKBOX_SIZE = 24
const FLOAT_ELEVATION = 8
const FLOAT_SHADOW_RADIUS = 10
const FLOAT_SHADOW_OFFSET = 4

type Props = {
  onBack: () => void
}

/**
 * Create / edit / delete categories. Multi-select only swaps row actions
 * and the footer button — list chrome stays put.
 */
export function CategoriesScreen({ onBack }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<SettingsStackParamList>>()
  const { colors, styles } = useThemedStyles(makeStyles)
  const [categories, setCategories] = useState<CategoryRecord[] | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())

  const categoriesRef = useRef<CategoryRecord[]>([])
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

  const drag = useDragReorder({
    itemsRef: categoriesRef,
    commit: commitCategories,
    persist: persistOrder,
    disabled: selecting,
  })
  const selectedCount = selected.size
  const floatItem = categories?.find((item) => item.id === drag.draggingId)

  function persistOrder(next: CategoryRecord[]) {
    void setCategoryOrder(next.map((item) => item.id)).catch(() => {
      void reload()
      Alert.alert('Category order', 'Could not save the category order. Please try again.')
    })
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
      list.length <= 3 ? list.map((n) => `"${n}"`).join(', ') : `${list.length} categories`
    Alert.alert(
      list.length === 1 ? 'Delete category?' : `Delete ${list.length} categories?`,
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
      ref={drag.rootRef}
      style={styles.safe}
      edges={['top']}
      onLayout={drag.measureRoot}
      collapsable={false}
    >
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <BackButton label="Customize" onPress={onBack} />
          {categories && categories.length > 0 ? (
            <Button
              variant="text"
              size="sm"
              label={selecting ? 'Cancel' : 'Select'}
              onPress={() => (selecting ? exitSelectMode() : enterSelectMode())}
              accessibilityLabel={selecting ? 'Cancel selection' : 'Select categories'}
              style={styles.selectToggle}
            />
          ) : null}
        </View>
        <Text style={styles.heading}>Categories</Text>
        <Text style={styles.subheading}>
          Create, edit, or delete. Long-press a category to multi-select.
        </Text>
        <Text style={styles.subheading}>Drag to set the order used when picking a category.</Text>
      </View>

      <TourHint place="Settings:Categories" />

      <View
        ref={drag.listWrapRef}
        style={styles.listWrap}
        onLayout={drag.measureList}
        collapsable={false}
      >
        <ScrollView
          ref={drag.scrollRef}
          style={styles.listWrap}
          contentContainerStyle={
            categories && categories.length === 0 ? styles.listEmpty : styles.list
          }
          {...drag.scrollProps}
          keyboardShouldPersistTaps="handled"
        >
          {categories && categories.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No categories yet</Text>
              <Text style={styles.emptyBody}>Add one to use on the entry screen.</Text>
            </View>
          ) : null}
          {(categories ?? []).map((item, index) => (
            <CategoryRow
              key={item.id}
              item={item}
              selecting={selecting}
              selected={selected.has(item.name)}
              dragging={drag.draggingId === item.id}
              canMoveUp={index > 0}
              canMoveDown={index < (categories?.length ?? 0) - 1}
              onLayout={drag.rowLayout(item.id)}
              onOpen={() =>
                selecting
                  ? toggleSelected(item.name)
                  : navigation.navigate('CategoryEditor', {
                      kind: 'edit',
                      category: item,
                    })
              }
              onLong={() => (selecting ? toggleSelected(item.name) : enterSelectMode(item.name))}
              onDelete={() => void confirmDelete(item)}
              onMove={(offset) => drag.move(item.id, offset)}
              onDragStart={drag.startDrag}
              onDragMove={drag.moveDrag}
              onDragEnd={drag.endDrag}
            />
          ))}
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
          <TourAnchor id="categories-add">
            <Button
              label="New category"
              icon="add"
              iconSize={22}
              onPress={() => navigation.navigate('CategoryEditor', { kind: 'create' })}
            />
          </TourAnchor>
        )}
      </View>
      {floatItem ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.row, styles.rowFloat, { top: drag.floatTop }]}
        >
          <Text style={styles.rowTitle} numberOfLines={1}>
            {formatCategoryLabel(floatItem.name, floatItem.emoji)}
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
  onDragStart: (item: CategoryRecord, e: GestureResponderEvent, row: View | null) => void
  onDragMove: (e: GestureResponderEvent, g: PanResponderGestureState) => void
  onDragEnd: () => void
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const rowRef = useRef<View>(null)
  const accessibilityActions = selecting ? undefined : moveActions(canMoveUp, canMoveDown)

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
        accessibilityLabel={item.name}
        accessibilityHint={selecting ? undefined : 'Opens the category editor'}
        accessibilityActions={accessibilityActions}
        onAccessibilityAction={(e) => {
          if (!selecting) onMoveAction(e, canMoveUp, canMoveDown, onMove)
        }}
      >
        <Text style={styles.rowTitle} numberOfLines={1}>
          {formatCategoryLabel(item.name, item.emoji)}
        </Text>
      </Pressable>
      {!selecting ? (
        <ReorderGrip
          name={item.name}
          noun="category"
          canMoveUp={canMoveUp}
          canMoveDown={canMoveDown}
          onMove={onMove}
          onDragStart={(e) => onDragStart(item, e, rowRef.current)}
          onDragMove={onDragMove}
          onDragEnd={onDragEnd}
        />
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
              {selected ? <Ionicons name="checkmark" size={16} color={colors.onPrimary} /> : null}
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

/** Rules that set a deleted category stop setting it; a rule that did nothing else is removed. */
function rulesNote(count: number): string {
  if (count === 0) return ''
  return count === 1 ? ', and from 1 SMS rule' : `, and from ${count} SMS rules`
}
