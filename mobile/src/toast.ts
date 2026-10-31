/** App-wide toast state. Pure logic; ToastContext wires the React and timer side. */

export type ToastSpec = {
  message: string
  /** Optional text button on the right of the pill. */
  actionLabel?: string
  onAction?: () => void
  durationMs?: number
  /** Extra space below the pill, so it clears a screen footer such as Add's button. */
  lift?: number
}

export type Toast = {
  /** Bumps on every show so a replacement reads as new to the view. */
  id: number
  message: string
  actionLabel?: string
  onAction?: () => void
  durationMs: number
  lift: number
}

export type ToastState = {
  toast: Toast | null
  nextId: number
}

export type ToastAction = { type: 'show'; spec: ToastSpec } | { type: 'dismiss' }

export const DEFAULT_DURATION_MS = 5000
/** One extra second so the thumb can find the action. */
export const ACTION_DURATION_MS = 6000

export const emptyToastState: ToastState = { toast: null, nextId: 0 }

export function hasAction(spec: ToastSpec): boolean {
  return spec.actionLabel != null || spec.onAction != null
}

export function toastDuration(spec: ToastSpec): number {
  if (spec.durationMs != null) return spec.durationMs
  return hasAction(spec) ? ACTION_DURATION_MS : DEFAULT_DURATION_MS
}

/** Showing always replaces the current toast; a fresh id marks the render. */
export function toastReducer(state: ToastState, action: ToastAction): ToastState {
  switch (action.type) {
    case 'show': {
      const id = state.nextId + 1
      return {
        toast: {
          id,
          message: action.spec.message,
          actionLabel: action.spec.actionLabel,
          onAction: action.spec.onAction,
          durationMs: toastDuration(action.spec),
          lift: action.spec.lift ?? 0,
        },
        nextId: id,
      }
    }
    case 'dismiss':
      return state.toast === null ? state : { ...state, toast: null }
  }
}
