import { useEffect, useRef, useState } from 'react'
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native'
import type { TabParamList } from '../navigation'
import { useOnboardingScan } from '../OnboardingScanContext'
import { useTour } from '../TourContext'
import { gettingStartedTour, type TrackingChoice } from '../gettingStarted'
import { currentPlaceKey } from '../tour'
import { updateSettings } from '../storage'

type Props = {
  navigationRef: NavigationContainerRefWithCurrent<TabParamList>
  /** The navigator has mounted. */
  ready: boolean
  /** From settings at boot or the welcome choice. Null when it already ran. */
  pending: TrackingChoice | null
}

/**
 * Runs Getting started once after onboarding. The SMS variant waits for the
 * background scan, so no step depends on rows that are still arriving.
 */
export function GettingStartedHost({ navigationRef, ready, pending }: Props) {
  const { scan } = useOnboardingScan()
  const { tourId, start } = useTour()
  const ran = useRef(false)
  const [place, setPlace] = useState<string | null>(null)

  useEffect(() => {
    if (!ready) return
    const sync = () => setPlace(currentPlaceKey(navigationRef.getRootState()))
    sync()
    return navigationRef.addListener('state', sync)
  }, [navigationRef, ready])

  useEffect(() => {
    if (ran.current || !ready || !pending || tourId) return
    const id = gettingStartedTour(pending, scan)
    if (!id) return
    // The scan can finish minutes in. Don't pull the user off what they are
    // doing: wait until they open Activity (the completion card's Review does).
    if (id === 'getting-started-sms' && place !== 'Activity:ActivityHome') return
    ran.current = true
    // Run once, even if skipped. Getting started replaces the "short tour" prompts.
    void updateSettings({
      gettingStartedPending: null,
      exploreToursDismissed: true,
      tourPromptDismissed: true,
    }).catch(() => {})
    if (id === 'getting-started-sms' && scan.status === 'done' && navigationRef.isReady()) {
      navigationRef.navigate('Activity', {
        screen: 'ActivityHome',
        params: scan.reviewMonth ? { month: scan.reviewMonth } : undefined,
      })
    }
    start(id)
  }, [navigationRef, pending, place, ready, scan, start, tourId])

  return null
}
