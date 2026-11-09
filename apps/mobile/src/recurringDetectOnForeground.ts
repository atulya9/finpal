import { AppState } from 'react-native'
import { isMigrating, isRestoring, trackDbWork } from './db/client'
import { refreshSuggestions } from './db/recurring'

/** Looking again sooner finds nothing new: bills are monthly. */
const EVERY_MS = 6 * 60 * 60 * 1000

/**
 * Looks for recurring bills on launch and when the app comes back, at most every six hours,
 * so Activity can say "Recurring: 3 found" without opening Recurring first. Returns the
 * unsubscribe.
 */
export function startRecurringDetection(onError: (error: unknown) => void): () => void {
  let running = false
  let last = 0
  const run = () => {
    if (running || isRestoring() || isMigrating()) return
    if (Date.now() - last < EVERY_MS) return
    running = true
    trackDbWork(() => refreshSuggestions())
      .then(() => {
        last = Date.now()
      })
      .catch(onError)
      .finally(() => {
        running = false
      })
  }
  run()
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') run()
  })
  return () => subscription.remove()
}
