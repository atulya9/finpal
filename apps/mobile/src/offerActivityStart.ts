import { Alert, Platform } from 'react-native'
import type { AppSettings } from './appSettings'
import { readSmsAccess } from './sms/permissions'
import { loadSettings, updateSettings } from './storage'
import { shouldOfferActivityStart } from './startupPrompt'

type Args = {
  /** Customize keeps its Opens to row in step with what was just saved. */
  onSettings?: (settings: AppSettings) => void
}

/**
 * Once SMS is on, ask once about opening on Activity. Shows the dialog and
 * returns; it never waits on the user, so callers holding a busy flag or gate
 * are not stuck if the dialog is lost. Does not throw.
 * Switch takes effect on the next open: telling App now would remount the
 * tabs and pull the user out of Customize mid-reload.
 */
export async function offerActivityStart({ onSettings }: Args = {}): Promise<void> {
  try {
    if (Platform.OS !== 'android') return
    const [settings, access] = await Promise.all([loadSettings(), readSmsAccess()])
    if (!shouldOfferActivityStart(settings, access.receive)) return

    const choose = (switchToActivity: boolean) => {
      void updateSettings(
        switchToActivity
          ? { activityStartOffered: true, startupView: 'activity' }
          : { activityStartOffered: true },
      )
        .then((next) => onSettings?.(next))
        .catch(() => {
          // Leave the flag unset so a later check can ask again.
        })
    }

    Alert.alert(
      'Open on Activity?',
      'Bank texts land on Activity. Open the app there from now on? You can change this in Customize → Opens to.',
      [
        { text: 'Keep Add', style: 'cancel', onPress: () => choose(false) },
        { text: 'Switch', onPress: () => choose(true) },
      ],
      // Back or a tap outside reads as Keep Add.
      { cancelable: true, onDismiss: () => choose(false) },
    )
  } catch {
    // SMS is already on. A failed prompt must not block the caller.
  }
}
