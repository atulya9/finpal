import { Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  GoogleSignin,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
  type User,
} from '@react-native-google-signin/google-signin'
import { DRIVE_APPDATA_SCOPE, DriveError } from './drive'
import { noUiTokenSource } from './googleTokenNative'

// OAuth client IDs are public identifiers (see mobile/GOOGLE_DRIVE.md).
const WEB_CLIENT_ID = '12256190137-uqoghqmcr2hs4lbkmtqm1q88gv0hp4mf.apps.googleusercontent.com'
const IOS_CLIENT_ID = '12256190137-d1cher4nne2ag1ojf8i92rm0lqg8nvd2.apps.googleusercontent.com'
// Set only after the user connects on this install. iOS keeps Google sign-ins in the Keychain across reinstalls.
const CONNECTED_KEY = 'finpal-drive-connected'

export type DriveAccount = { email: string }

let configured = false
let pendingToken: Promise<string> | null = null
// Every SDK token call runs one at a time: Android rejects a pending getTokens when another starts.
let tokenQueue: Promise<unknown> = Promise.resolve()

/** Configure lazily so nothing Google-related runs until the user opens Drive backup. */
function ensureConfigured(): void {
  if (configured) return
  GoogleSignin.configure({
    webClientId: WEB_CLIENT_ID,
    iosClientId: IOS_CLIENT_ID,
    scopes: [DRIVE_APPDATA_SCOPE],
    offlineAccess: false,
  })
  configured = true
}

function hasDriveScope(user: User | null): boolean {
  return !!user?.scopes.includes(DRIVE_APPDATA_SCOPE)
}

function toAccount(user: User): DriveAccount {
  return { email: user.user.email }
}

function signInRequired(): DriveError {
  return new DriveError('auth-required', 'Google sign-in required.')
}

function isCode(error: unknown, code: string): boolean {
  return isErrorWithCode(error) && error.code === code
}

function looksOffline(error: unknown): boolean {
  const text =
    error instanceof Error
      ? `${error.message} ${(error as { code?: unknown }).code ?? ''}`
      : String(error)
  return /network|internet|offline|timed out|timeout|connection|unreachable|IOException|-1009|NSURLErrorDomain/i.test(
    text,
  )
}

async function connectedOnThisInstall(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(CONNECTED_KEY)) === '1'
  } catch {
    return false
  }
}

async function setConnectedOnThisInstall(connected: boolean): Promise<void> {
  try {
    if (connected) await AsyncStorage.setItem(CONNECTED_KEY, '1')
    else await AsyncStorage.removeItem(CONNECTED_KEY)
  } catch {
    // Without the flag the user is simply asked to connect again.
  }
}

/** Restore a previous connection without UI. Contacts Google only if the user connected on this install. */
export async function restoreDriveAccount(): Promise<DriveAccount | null> {
  if (!(await connectedOnThisInstall())) return null
  ensureConfigured()
  if (!GoogleSignin.hasPreviousSignIn()) return null
  try {
    const result = await GoogleSignin.signInSilently()
    return result.type === 'success' && hasDriveScope(result.data) ? toAccount(result.data) : null
  } catch (error) {
    if (looksOffline(error)) throw new DriveError('offline', 'Could not reach Google.')
    return null
  }
}

/** Interactive sign-in asking only for drive.appdata. Returns null if the user cancels. */
export async function connectDrive(): Promise<DriveAccount | null> {
  ensureConfigured()
  let signedIn = false
  try {
    if (Platform.OS === 'android')
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true })
    const result = await GoogleSignin.signIn()
    if (!isSuccessResponse(result)) return null
    signedIn = true
    let user: User | null = result.data
    if (!hasDriveScope(user)) {
      // Granular consent lets people untick the Drive box; ask once more for just that scope.
      const added = await GoogleSignin.addScopes({ scopes: [DRIVE_APPDATA_SCOPE] })
      if (added && !isSuccessResponse(added)) return await abandonSignIn(null)
      user = added?.data ?? GoogleSignin.getCurrentUser()
    }
    if (!user || !hasDriveScope(user)) {
      throw new DriveError('insufficient-scope', 'Drive app-data access was not granted.')
    }
    await setConnectedOnThisInstall(true)
    return toAccount(user)
  } catch (error) {
    if (isCode(error, statusCodes.IN_PROGRESS)) throw error
    // Android rejects a cancelled addScopes screen with code "addScopes".
    const cancelled = isCode(error, statusCodes.SIGN_IN_CANCELLED) || isCode(error, 'addScopes')
    if (signedIn) await abandonSignIn(null)
    if (cancelled) return null
    if (isCode(error, statusCodes.PLAY_SERVICES_NOT_AVAILABLE)) {
      throw new DriveError('play-services', 'Google Play services unavailable.')
    }
    throw error
  }
}

/** Don't leave a half-finished connection that later screens would silently restore. */
async function abandonSignIn<T>(value: T): Promise<T> {
  await GoogleSignin.signOut().catch(() => {})
  return value
}

/**
 * Fresh access token from the SDK (it refreshes as needed). Finpal never stores tokens.
 * forceRefresh: the last token was rejected with 401. Concurrent normal callers share one SDK call;
 * forced refreshes queue behind it rather than overlapping.
 */
export function getDriveAccessToken({ forceRefresh }: { forceRefresh: boolean }): Promise<string> {
  if (forceRefresh) return serialized(() => fetchToken(true))
  pendingToken ??= serialized(() => fetchToken(false)).finally(() => {
    pendingToken = null
  })
  return pendingToken
}

// Automatic backups give up on a token after this long (see getDriveAccessTokenUnattended).
const UNATTENDED_TOKEN_TIMEOUT_MS = 30_000

/**
 * Token for automatic backups, which must never show sign-in or consent UI.
 * The SDK's Android getTokens always tries to recover: if the grant needs consent and the app has
 * an Activity, it opens Google's consent screen (and in the background that launch is blocked and
 * the call never settles). So Android uses Finpal's own no-UI token call, after signInSilently
 * confirms the connection; iOS getTokens never shows UI. A timeout still guards against a call that
 * never settles, so the token queue, the backup lock and restore are not held.
 */
export function getDriveAccessTokenUnattended({
  forceRefresh,
}: {
  forceRefresh: boolean
}): Promise<string> {
  return serialized(() =>
    withTimeout(fetchUnattendedToken(forceRefresh), UNATTENDED_TOKEN_TIMEOUT_MS),
  )
}

async function fetchUnattendedToken(forceRefresh: boolean): Promise<string> {
  const account = await restoreDriveAccount()
  if (!account) throw signInRequired()
  const noUi = noUiTokenSource()
  // iOS, or an Android build without the native call (the timeout still applies).
  if (!noUi) return fetchToken(forceRefresh)
  try {
    return await noUi(account.email, DRIVE_APPDATA_SCOPE, forceRefresh)
  } catch (error) {
    if (isCode(error, 'ERR_GOOGLE_NETWORK') || looksOffline(error))
      throw new DriveError('offline', 'Could not refresh Google access.')
    throw signInRequired()
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(signInRequired()), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

function serialized<T>(task: () => Promise<T>): Promise<T> {
  const next = tokenQueue.then(task, task)
  tokenQueue = next.catch(() => {})
  return next
}

async function fetchToken(forceRefresh: boolean): Promise<string> {
  ensureConfigured()
  if (!GoogleSignin.getCurrentUser()) {
    const restored = await restoreDriveAccount()
    if (!restored) throw signInRequired()
  }
  try {
    if (forceRefresh) {
      // iOS only refreshes tokens near expiry, so a rejected token means the grant is gone.
      if (Platform.OS !== 'android') throw signInRequired()
      const { accessToken } = await GoogleSignin.getTokens()
      await GoogleSignin.clearCachedAccessToken(accessToken)
    }
    const { accessToken } = await GoogleSignin.getTokens()
    if (!accessToken) throw signInRequired()
    return accessToken
  } catch (error) {
    if (error instanceof DriveError) throw error
    if (looksOffline(error)) throw new DriveError('offline', 'Could not refresh Google access.')
    // Revoked grants, Testing-mode expiry and declined recovery screens all need a fresh connect.
    throw signInRequired()
  }
}

/** Forget the connection on this phone and revoke Finpal's access. Returns false if Google could not be reached to revoke. */
export async function disconnectDrive(): Promise<{ revoked: boolean }> {
  ensureConfigured()
  await setConnectedOnThisInstall(false)
  let revoked = true
  try {
    await GoogleSignin.revokeAccess()
  } catch {
    revoked = false
  }
  // Sign out locally even if revoking fails (e.g. offline).
  await GoogleSignin.signOut().catch(() => {})
  return { revoked }
}

export function isSignInInProgress(error: unknown): boolean {
  return isCode(error, statusCodes.IN_PROGRESS)
}
