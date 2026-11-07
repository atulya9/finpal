import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { recordDebugError } from './debug/capture'
import { scanResult, type OnboardingScan } from './gettingStarted'
import { latestReviewAt } from './db/transactions'
import { monthCursorKey } from './activityFilters'
import { readSmsAccess } from './sms/permissions'
import { reloadSmsInbox } from './sms/reloadInbox'

type Value = {
  scan: OnboardingScan
  /** Completion card closed. */
  dismissed: boolean
  dismiss: () => void
  /** Review on the strip opened the list, so Getting started skips that step. */
  reviewOpened: boolean
  openReview: () => void
}

const ScanContext = createContext<Value | null>(null)

/**
 * Reads the inbox once in the background after the user picks bank texts.
 * Nothing waits on it: the tabs stay usable and a strip shows progress.
 */
export function OnboardingScanProvider({
  run,
  resume = false,
  onBooked,
  children,
}: {
  run: boolean
  /**
   * The app closed after the scan started but before Getting started ran.
   * Reading the inbox again would replace rows the user may have confirmed
   * since, so only look up what waits for review.
   */
  resume?: boolean
  /** Activity refresh after rows land. */
  onBooked: () => void
  children: ReactNode
}) {
  const [scan, setScan] = useState<OnboardingScan>({ status: 'idle' })
  const [dismissed, setDismissed] = useState(false)
  const started = useRef(false)
  const mounted = useRef(true)
  const onBookedRef = useRef(onBooked)
  onBookedRef.current = onBooked

  useEffect(() => {
    if (!run || started.current) return
    started.current = true
    void (async () => {
      try {
        // reloadSmsInbox asks for access itself when it is missing. That ask
        // must come after the disclosure, so without access there is no scan.
        const access = await readSmsAccess()
        if (!access.read) {
          if (mounted.current) {
            setDismissed(true)
            setScan({ status: 'failed' })
          }
          return
        }
        if (mounted.current) setScan({ status: 'running', done: 0, total: 0 })
        const outcome = await reloadSmsInbox((progress) => {
          if (!mounted.current) return
          setScan({
            status: 'running',
            phase: progress.phase,
            done: progress.done,
            total: progress.total,
          })
        })
        const result = scanResult(outcome.counts)
        const at = result.review > 0 ? await latestReviewAt() : null
        if (!mounted.current) return
        setScan({
          status: 'done',
          ...result,
          reviewMonth: at ? monthCursorKey(new Date(at)) : null,
        })
        onBookedRef.current()
      } catch (error) {
        recordDebugError(error, 'js')
        if (mounted.current) setScan({ status: 'failed' })
      }
    })()
  }, [run])

  useEffect(() => {
    if (!resume || run || started.current) return
    started.current = true
    setDismissed(true)
    void latestReviewAt()
      .then((at) => {
        if (!mounted.current) return
        setScan(
          at
            ? { status: 'done', added: 0, review: 1, reviewMonth: monthCursorKey(new Date(at)) }
            : { status: 'failed' },
        )
      })
      .catch(() => {
        if (mounted.current) setScan({ status: 'failed' })
      })
  }, [resume, run])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const [reviewOpened, setReviewOpened] = useState(false)
  const dismiss = useCallback(() => setDismissed(true), [])
  const openReview = useCallback(() => {
    setDismissed(true)
    setReviewOpened(true)
  }, [])
  const value = useMemo(
    () => ({ scan, dismissed, dismiss, reviewOpened, openReview }),
    [scan, dismissed, dismiss, reviewOpened, openReview],
  )
  return <ScanContext.Provider value={value}>{children}</ScanContext.Provider>
}

export function useOnboardingScan(): Value {
  const ctx = useContext(ScanContext)
  if (!ctx) throw new Error('useOnboardingScan must be used within OnboardingScanProvider')
  return ctx
}
