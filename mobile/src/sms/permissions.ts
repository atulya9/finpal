import { Linking, PermissionsAndroid, Platform } from 'react-native'

const RECEIVE = PermissionsAndroid.PERMISSIONS.RECEIVE_SMS
const READ = PermissionsAndroid.PERMISSIONS.READ_SMS

export type SmsAccess = {
  platform: 'android' | 'ios' | 'other'
  /** New Android texts. The listener runs only when this is true. */
  receive: boolean
  /** Android inbox history. Requested now, not imported yet. */
  read: boolean
  /** Android will not show the dialog again. */
  blocked: boolean
}

export async function readSmsAccess(): Promise<SmsAccess> {
  if (Platform.OS === 'ios') {
    return { platform: 'ios', receive: false, read: false, blocked: false }
  }
  if (Platform.OS !== 'android') {
    return { platform: 'other', receive: false, read: false, blocked: false }
  }
  const [receive, read] = await Promise.all([
    PermissionsAndroid.check(RECEIVE),
    PermissionsAndroid.check(READ),
  ])
  return { platform: 'android', receive, read, blocked: false }
}

/**
 * Ask for new texts and inbox together. Android shows one SMS dialog for
 * the group, and grants each permission included in this request.
 */
export async function requestSmsAccess(): Promise<SmsAccess> {
  if (Platform.OS !== 'android') return readSmsAccess()
  const result = await PermissionsAndroid.requestMultiple([RECEIVE, READ])
  const receive = result[RECEIVE] === PermissionsAndroid.RESULTS.GRANTED
  const read = result[READ] === PermissionsAndroid.RESULTS.GRANTED
  const blocked =
    (!receive && result[RECEIVE] === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) ||
    (!read && result[READ] === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN)
  return { platform: 'android', receive, read, blocked }
}

export function openSmsSettings(): void {
  void Linking.openSettings()
}
