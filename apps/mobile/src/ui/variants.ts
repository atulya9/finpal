import { touchMin, type ThemeColors } from '../theme'

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'text'

/** Fill and foreground for a `Button` variant. */
export function buttonColors(
  variant: ButtonVariant,
  colors: ThemeColors,
): { fill: string; text: string; border: string } {
  switch (variant) {
    case 'primary':
      return { fill: colors.primary, text: colors.onPrimary, border: colors.primary }
    case 'secondary':
      return { fill: colors.surface, text: colors.primary, border: colors.primary }
    case 'danger':
      return { fill: colors.danger, text: colors.onDanger, border: colors.danger }
    case 'text':
      return { fill: 'transparent', text: colors.primary, border: 'transparent' }
  }
}

/**
 * Extra touch area so a control shorter than `touchMin` still reaches it.
 * `undefined` when the visual height is already tall enough.
 */
export function hitSlopFor(
  height: number,
): { top: number; bottom: number; left?: number; right?: number } | undefined {
  if (height >= touchMin) return undefined
  const inset = (touchMin - height) / 2
  return { top: inset, bottom: inset }
}

/**
 * Screen-reader role for a chip. Single-choice chips (a preset, a type)
 * are buttons that report `selected`; multi-choice chips are checkboxes.
 * `selected === undefined` is an action chip: a button with no state.
 */
export function chipAccessibility(
  selected: boolean | undefined,
  multiple: boolean,
): {
  accessibilityRole: 'button' | 'checkbox'
  accessibilityState?: { selected: boolean } | { checked: boolean }
} {
  if (selected === undefined) return { accessibilityRole: 'button' }
  return multiple
    ? { accessibilityRole: 'checkbox', accessibilityState: { checked: selected } }
    : { accessibilityRole: 'button', accessibilityState: { selected } }
}
