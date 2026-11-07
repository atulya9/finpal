import { useEffect, useRef, useState } from 'react'
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native'
import type { TabParamList } from '../navigation'
import { useOnboardingScan } from '../OnboardingScanContext'
import { useTour } from '../TourContext'
import { gettingStartedTour, type TrackingChoice } from '../gettingStarted'
import { TOURS, currentPlaceKey, indexAfterEvent } from '../tour'
import { updateSettings } from '../storage'

type Props = {
  navigationRef: NavigationContainerRefWithCurrent<TabParamList>
  /** The navigator has mounted. */
  ready: boolean
  /** From settings at boot or the welcome choice. Null when it already ran. */
  pending: TrackingChoice | null
  /** Bank texts were just allowed, so the Activity tour runs while they are read. */
  intro: boolean
}

/**
 * Runs Getting started once after onboarding. Bank-text users get a short
 * Activity tour right away, while the inbox is read; the finish waits for the
 * scan, so no step depends on rows that are still arriving.
 */
export function GettingStartedHost({ navigationRef, ready, pending, intro }: Props) {
  const { scan, dismiss, reviewOpened } = useOnboardingScan()
  const { tourId, start, skipped } = useTour()
  const finished = useRef(false)
  const introDone = useRef(!intro)
  const [place, setPlace] = useState<string | null>(null)

  useEffect(() => {
    if (!ready) return
    const sync = () => setPlace(currentPlaceKey(navigationRef.getRootState()))
    sync()
    return navigationRef.addListener('state', sync)
  }, [navigationRef, ready])

  useEffect(() => {
    if (finished.current || !ready || !pending || tourId) return
    const id = gettingStartedTour(pending, scan, introDone.current)
    if (!id) return
    if (id === 'getting-started-sms-intro') {
      introDone.current = true
      start(id)
      return
    }
    // Skipping the intro skips the rest. The toast already said where tours are.
    const optedOut = skipped === 'getting-started-sms-intro'
    // The scan can finish minutes in. Don't pull the user off what they are
    // doing: the finish waits until they are on Activity (Review takes them there).
    if (!optedOut && id !== 'none' && id !== 'getting-started' && place !== 'Activity:ActivityHome')
      return
    finished.current = true
    // Run once, even if skipped. Getting started replaces the "short tour" prompts.
    void updateSettings({
      gettingStartedPending: null,
      exploreToursDismissed: true,
      tourPromptDismissed: true,
    }).catch(() => {})
    if (id === 'none' || optedOut) return
    // The tour says what the scan found, so the strip's card would repeat it.
    if (id !== 'getting-started') dismiss()
    if (id === 'getting-started-sms') {
      // Review on the strip already opened the list. Pick up after that step.
      if (reviewOpened) {
        const after = indexAfterEvent(TOURS[id].steps, 0, 'review-opened')
        start(id, after && 'index' in after ? { index: after.index } : undefined)
        return
      }
      if (scan.status === 'done' && scan.reviewMonth && navigationRef.isReady()) {
        navigationRef.navigate('Activity', {
          screen: 'ActivityHome',
          params: { month: scan.reviewMonth },
        })
      }
    }
    start(id)
  }, [dismiss, navigationRef, pending, place, ready, reviewOpened, scan, skipped, start, tourId])

  return null
}
