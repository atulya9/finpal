import type { LocalAuthenticationResult } from 'expo-local-authentication'

/** The parts of expo-local-authentication the lock uses. */
export type BiometricPort = {
  hasHardwareAsync: () => Promise<boolean>
  isEnrolledAsync: () => Promise<boolean>
  getEnrolledLevelAsync: () => Promise<number>
  authenticateAsync: (options: { promptMessage: string }) => Promise<LocalAuthenticationResult>
}

/**
 * `unavailable` means this phone has no screen lock, so nothing can ever succeed
 * and the app must open. `denied` stays on the lock screen.
 */
export type UnlockResult = 'unlocked' | 'denied' | 'unavailable'

export const UNLOCK_PROMPT = 'Unlock Finpal'

/** `SecurityLevel.NONE`. A type-only import keeps the native module out of this file. */
const NO_SECURITY = 0

/** Errors that may mean the phone has no way to ask. `deviceCanAsk` decides. */
const MAYBE_UNAVAILABLE_ERRORS = new Set(['not_enrolled', 'not_available', 'passcode_not_set'])

export function createAppLock(port: BiometricPort) {
  /**
   * Whether the lock can gate a launch. The prompt falls back to the phone's
   * passcode, so only a phone with no screen lock at all opens unasked. Biometric
   * checks would not do: turning off Face ID for Finpal, a sensor lockout or a
   * busy sensor all fail them, which would let anyone holding the phone skip the
   * lock. False on any error: a phone that cannot answer must not trap the user.
   */
  async function deviceCanAsk(): Promise<boolean> {
    try {
      return (await port.getEnrolledLevelAsync()) !== NO_SECURITY
    } catch {
      return false
    }
  }

  return {
    deviceCanAsk,

    /** Whether the switch can turn on. False on any error. */
    async hasBiometric(): Promise<boolean> {
      try {
        return (await port.hasHardwareAsync()) && (await port.isEnrolledAsync())
      } catch {
        return false
      }
    },

    /** A thrown prompt is `denied`: the phone can still ask, so Try again can still work. */
    async unlock(): Promise<UnlockResult> {
      try {
        const result = await port.authenticateAsync({ promptMessage: UNLOCK_PROMPT })
        if (result.success) return 'unlocked'
        if (!MAYBE_UNAVAILABLE_ERRORS.has(result.error)) return 'denied'
        return (await deviceCanAsk()) ? 'denied' : 'unavailable'
      } catch {
        return 'denied'
      }
    },
  }
}
