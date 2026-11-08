import { AppState } from 'react-native'
import { isMigrating, isRestoring, trackDbWork } from '../db/client'
import { rolloverTaxMappings } from '../db/taxMappings'

/**
 * Runs the tax-year rollover each time the app comes back to the foreground, so an app
 * left open across 1 April still rolls over (#242). The boot path runs it once after the
 * ledger opens; call this only after that. Rollover is idempotent: it records the year
 * it ran for, so repeat runs do nothing. Returns the unsubscribe.
 */
export function startTaxRolloverOnForeground(
  onError: (error: unknown) => void,
  run: () => Promise<unknown> = () => rolloverTaxMappings(),
): () => void {
  let running = false
  const subscription = AppState.addEventListener('change', (state) => {
    if (state !== 'active' || running || isRestoring() || isMigrating()) return
    running = true
    // Tracked so a restore's waitForDbIdle waits for it (returning from the restore file
    // picker or Google sign-in fires 'active').
    trackDbWork(run)
      .catch(onError)
      .finally(() => {
        running = false
      })
  })
  return () => subscription.remove()
}
