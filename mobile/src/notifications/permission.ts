import { PermissionsAndroid, Platform } from 'react-native'

/** Android 13+ asks. Older versions treat notification permission as granted. */
export async function ensureNotifyPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false
  if (typeof Platform.Version === 'number' && Platform.Version < 33) return true
  const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
  if (!permission) return false
  if (await PermissionsAndroid.check(permission)) return true
  const result = await PermissionsAndroid.request(permission)
  return result === PermissionsAndroid.RESULTS.GRANTED
}

export async function hasNotifyPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false
  if (typeof Platform.Version === 'number' && Platform.Version < 33) return true
  const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
  if (!permission) return false
  return PermissionsAndroid.check(permission)
}
