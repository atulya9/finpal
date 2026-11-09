import { useEffect } from 'react'
import { AppState } from 'react-native'
import type { NavigationContainerRef } from '@react-navigation/native'
import { popActivityStackToHome } from '../ActivityStack'
import type { TabParamList } from '../navigation'
import type { NotificationDestination } from './alert'
import { setNotificationDestination } from './destination'
import {
  setNotifyUiReady,
  subscribeNotificationLedger,
  subscribeNotificationOpen,
  subscribeSummaryDue,
  clearNativeDrain,
  takeNativeOpen,
} from './native'
import { subscribeRecurringChange } from '../db/recurring'
import { applyQueuedBillMarks, clearSettledBillReminders } from './bills'
import { loadNotificationPrefs, syncNotificationAlarms } from './store'
import { catchUpMissedSummaries, runNotificationWake } from './wake'

function activityIsMounted(navigationRef: NavigationContainerRef<TabParamList>): boolean {
  const root = navigationRef.getRootState()
  const activity = root?.routes.find((route) => route.name === 'Activity')
  return Boolean(activity?.state)
}

function showDestination(
  navigationRef: NavigationContainerRef<TabParamList>,
  destination: NotificationDestination,
): void {
  const open = () => {
    if (!navigationRef.isReady()) return false
    const mounted = activityIsMounted(navigationRef)
    // A mounted Activity applies the destination immediately. Pop first so that
    // apply does not push an editor which the pop then dismisses. A cold
    // Activity reads the destination when it mounts, so publish it first.
    if (mounted) {
      popActivityStackToHome(navigationRef)
      navigationRef.navigate('Activity', {
        screen: 'ActivityHome',
        params: { month: undefined },
      })
      setNotificationDestination(destination)
    } else {
      setNotificationDestination(destination)
      navigationRef.navigate('Activity', {
        screen: 'ActivityHome',
        params: { month: undefined },
      })
    }
    return true
  }
  if (open()) return
  const unsubscribe = navigationRef.addListener('state', () => {
    if (open()) unsubscribe()
  })
}

/** Keep summary alarms armed, and open Activity when an alert is tapped. */
export function useNotifications(
  navigationRef: NavigationContainerRef<TabParamList>,
  onLedger: () => void,
): void {
  useEffect(() => {
    let alive = true
    const openPending = () => {
      void takeNativeOpen().then((destination) => {
        if (alive && destination) showDestination(navigationRef, destination)
      })
    }
    const summary = subscribeSummaryDue((cadence, windowAt) => {
      void runNotificationWake(cadence, windowAt)
    })
    const opened = subscribeNotificationOpen(openPending)
    // A shade action changed something: write any queued bill marks, then refresh screens.
    const ledger = subscribeNotificationLedger(() => {
      void applyQueuedBillMarks()
        .catch(() => {})
        .finally(onLedger)
    })
    void setNotifyUiReady(true)
    const refresh = () => {
      void (async () => {
        await clearNativeDrain()
        // Mark paid taps from the shade first, so the next alarm skips those bills.
        await applyQueuedBillMarks().catch(() => {})
        await syncNotificationAlarms(await loadNotificationPrefs())
        await clearSettledBillReminders().catch(() => {})
        await catchUpMissedSummaries()
        if (alive) openPending()
      })()
    }
    refresh()
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh()
    })
    // A new, edited or marked bill can move the next reminder, or settle one in the shade.
    let pendingRecurring: ReturnType<typeof setTimeout> | null = null
    const recurring = subscribeRecurringChange(() => {
      if (pendingRecurring) clearTimeout(pendingRecurring)
      pendingRecurring = setTimeout(() => {
        pendingRecurring = null
        void (async () => {
          await syncNotificationAlarms(await loadNotificationPrefs())
          await clearSettledBillReminders()
        })().catch(() => {})
      }, 500)
    })
    return () => {
      alive = false
      void setNotifyUiReady(false)
      summary?.remove()
      opened?.remove()
      ledger?.remove()
      app.remove()
      recurring()
      if (pendingRecurring) clearTimeout(pendingRecurring)
    }
  }, [navigationRef, onLedger])
}
