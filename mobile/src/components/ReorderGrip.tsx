import { useRef } from 'react'
import {
  PanResponder,
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type PanResponderGestureState,
} from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import { space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'

const GRIP_MIN_WIDTH = 36

/** Move up / down actions for a reorderable row, for the row and its grip. */
export function moveActions(canMoveUp: boolean, canMoveDown: boolean) {
  return [
    ...(canMoveUp ? [{ name: 'moveUp', label: 'Move up' }] : []),
    ...(canMoveDown ? [{ name: 'moveDown', label: 'Move down' }] : []),
  ]
}

export function onMoveAction(
  e: AccessibilityActionEvent,
  canMoveUp: boolean,
  canMoveDown: boolean,
  onMove: (offset: number) => void,
) {
  const { actionName } = e.nativeEvent
  if ((actionName === 'moveUp' || actionName === 'decrement') && canMoveUp) onMove(-1)
  if ((actionName === 'moveDown' || actionName === 'increment') && canMoveDown) onMove(1)
}

/** The drag handle on a reorderable row. Hold and drag; screen readers adjust it. */
export function ReorderGrip({
  name,
  noun,
  canMoveUp,
  canMoveDown,
  onMove,
  onDragStart,
  onDragMove,
  onDragEnd,
}: {
  name: string
  noun: string
  canMoveUp: boolean
  canMoveDown: boolean
  onMove: (offset: number) => void
  onDragStart: (e: GestureResponderEvent) => void
  onDragMove: (e: GestureResponderEvent, g: PanResponderGestureState) => void
  onDragEnd: () => void
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const cbRef = useRef({ onDragStart, onDragMove, onDragEnd })
  cbRef.current = { onDragStart, onDragMove, onDragEnd }

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => cbRef.current.onDragStart(e),
      onPanResponderMove: (e, g) => cbRef.current.onDragMove(e, g),
      onPanResponderRelease: () => cbRef.current.onDragEnd(),
      onPanResponderTerminate: () => cbRef.current.onDragEnd(),
    }),
  ).current

  return (
    <View
      {...pan.panHandlers}
      style={styles.grip}
      hitSlop={{ top: space.sm, bottom: space.sm, left: space.sm, right: space.xs }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`Reorder ${name}`}
      accessibilityHint={`Hold and drag to move this ${noun}`}
      accessibilityActions={moveActions(canMoveUp, canMoveDown).map((action) => ({
        name: action.name === 'moveUp' ? 'decrement' : 'increment',
        label: action.label,
      }))}
      onAccessibilityAction={(e) => onMoveAction(e, canMoveUp, canMoveDown, onMove)}
    >
      <MaterialIcons name="drag-indicator" size={22} color={colors.textMuted} />
    </View>
  )
}

/** The grip as drawn on the floating row while dragging. */
export function ReorderGripIcon() {
  const { colors, styles } = useThemedStyles(makeStyles)
  return (
    <View style={styles.grip}>
      <MaterialIcons name="drag-indicator" size={22} color={colors.textMuted} />
    </View>
  )
}

function makeStyles(_colors: ThemeColors) {
  return StyleSheet.create({
    grip: {
      minWidth: GRIP_MIN_WIDTH,
      minHeight: touchMin,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: -space.xs,
    },
  })
}
