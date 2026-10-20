import { useEffect } from 'react'
import { AppState } from 'react-native'
import { trackDbWork } from '../db/client'
import { drainIfAllowed, registerSmsPump, subscribeSms } from './inbox'
import { subscribeLedgerRefresh } from './reloadLedger'
import { backfillSmsAccounts } from './linkAccounts'
import { refreshSmsEnrichment } from '../db/smsEnrichment'

/** Listen for new bank texts and refresh Activity when one is booked. */
export function useSmsCapture(onChange: () => void): void {
  useEffect(() => {
    const run = () => {
      void trackDbWork(async () => {
        try {
          if (await backfillSmsAccounts()) onChange()
          if (await refreshSmsEnrichment()) onChange()
        } catch {
          // A failed backfill still leaves new texts to drain.
        }
        await drainIfAllowed(onChange)
      })
    }
    const unregister = registerSmsPump(run)
    const unregisterRefresh = subscribeLedgerRefresh(onChange)
    const subscription = subscribeSms(run)
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') run()
    })
    run()
    return () => {
      unregister()
      unregisterRefresh()
      subscription?.remove()
      appState.remove()
    }
  }, [onChange])
}
