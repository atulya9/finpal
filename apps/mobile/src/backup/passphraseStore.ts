import { passphraseValidationMessage } from './messages'

export const AUTO_BACKUP_PASSPHRASE_KEY = 'finpal.autoBackupPassphrase'

type SecureStorage = {
  getItemAsync(key: string, options: object): Promise<string | null>
  setItemAsync(key: string, value: string, options: object): Promise<void>
  deleteItemAsync(key: string, options: object): Promise<void>
}

export function createPassphraseStore(secure: SecureStorage, options: object) {
  async function read(): Promise<string | null> {
    try {
      return await secure.getItemAsync(AUTO_BACKUP_PASSPHRASE_KEY, options)
    } catch {
      return null
    }
  }
  return {
    async save(passphrase: string): Promise<void> {
      const validation = passphraseValidationMessage(passphrase, passphrase)
      if (validation) throw new Error(validation)
      await secure.setItemAsync(AUTO_BACKUP_PASSPHRASE_KEY, passphrase, options)
    },
    read,
    async has(): Promise<boolean> {
      return Boolean(await read())
    },
    /** Rejects if secure storage can't delete it, so callers never report a deletion that didn't happen. */
    async clear(): Promise<void> {
      await secure.deleteItemAsync(AUTO_BACKUP_PASSPHRASE_KEY, options)
    },
  }
}
