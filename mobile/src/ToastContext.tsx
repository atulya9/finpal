import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type ReactNode,
} from 'react'
import { emptyToastState, toastReducer, type Toast, type ToastSpec } from './toast'

type ToastApi = {
  /** Show a toast; replaces whatever is on screen. */
  show: (spec: ToastSpec) => void
  dismiss: () => void
}

const ToastContext = createContext<ToastApi | null>(null)
/** Current toast for the view; kept apart so useToast stays dispatch-only. */
const ToastStateContext = createContext<Toast | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(toastReducer, emptyToastState)

  // One auto-dismiss at a time. A replacement (new id) or dismiss clears
  // the old timer here, and unmount cleans up the same way.
  useEffect(() => {
    if (!state.toast) return
    const timer = setTimeout(
      () => dispatch({ type: 'dismiss' }),
      state.toast.durationMs,
    )
    return () => clearTimeout(timer)
  }, [state.toast])

  const show = useCallback((spec: ToastSpec) => dispatch({ type: 'show', spec }), [])
  const dismiss = useCallback(() => dispatch({ type: 'dismiss' }), [])

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss])

  return (
    <ToastContext.Provider value={api}>
      <ToastStateContext.Provider value={state.toast}>
        {children}
      </ToastStateContext.Provider>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}

/** Current toast or null; only the toast view consumes this. */
export function useToastState(): Toast | null {
  return useContext(ToastStateContext)
}
