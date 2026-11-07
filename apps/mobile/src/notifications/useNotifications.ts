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
    const ledger = subscribeNotificationLedger(onLedger)
    void setNotifyUiReady(true)
    const refresh = () => {
      void (async () => {
        await clearNativeDrain()
        await syncNotificationAlarms(await loadNotificationPrefs())
        await catchUpMissedSummaries()
        if (alive) openPending()
      })()
    }
    refresh()
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh()
    })
    return () => {
      alive = false
      void setNotifyUiReady(false)
      summary?.remove()
      opened?.remove()
      ledger?.remove()
      app.remove()
    }
  }, [navigationRef, onLedger])
}
