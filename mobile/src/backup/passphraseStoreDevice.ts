import * as SecureStore from 'expo-secure-store'
import { createPassphraseStore } from './passphraseStore'

// This-device-only: never synced to iCloud Keychain or restored to another device.
// AFTER_FIRST_UNLOCK (not WHEN_UNLOCKED) permits background reads while locked.
// Android uses the Keystore; the app.json plugin excludes it from Android Auto Backup.
export const passphraseStore = createPassphraseStore(SecureStore, {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
})
