import * as LocalAuthentication from 'expo-local-authentication'
import { createAppLock } from './appLock'

// The device passcode stays allowed as the platform's fallback, so a biometric
// lockout or a failed sensor cannot shut the user out of their own ledger.
export const appLock = createAppLock(LocalAuthentication)
