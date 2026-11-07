import { describe, expect, it, vi } from 'vitest'
import { MIN_PASSPHRASE_LENGTH } from './format'
import { AUTO_BACKUP_PASSPHRASE_KEY, createPassphraseStore } from './passphraseStore'

function setup() {
  const values = new Map<string, string>()
  const secure = {
    getItemAsync: vi.fn(async (key: string, _options: object) => values.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string, _options: object) => {
      values.set(key, value)
    }),
    deleteItemAsync: vi.fn(async (key: string, _options: object) => {
      values.delete(key)
    }),
  }
  const options = { keychainAccessible: 'test-device-only' }
  return { secure, values, options, store: createPassphraseStore(secure, options) }
}

describe('passphrase store', () => {
  it('only stores the passphrase at the secure key, passing options to every call', async () => {
    const { secure, values, options, store } = setup()
    expect(await store.read()).toBeNull()
    expect(await store.has()).toBe(false)
    await store.save('my private passphrase')
    expect(AUTO_BACKUP_PASSPHRASE_KEY).toBe('finpal.autoBackupPassphrase')
    expect([...values]).toEqual([[AUTO_BACKUP_PASSPHRASE_KEY, 'my private passphrase']])
    expect(await store.read()).toBe('my private passphrase')
    expect(await store.has()).toBe(true)
    await store.clear()
    expect([...values]).toEqual([])
    expect(secure.setItemAsync).toHaveBeenCalledExactlyOnceWith(
      AUTO_BACKUP_PASSPHRASE_KEY,
      'my private passphrase',
      options,
    )
    expect(secure.deleteItemAsync).toHaveBeenCalledExactlyOnceWith(
      AUTO_BACKUP_PASSPHRASE_KEY,
      options,
    )
    for (const call of secure.getItemAsync.mock.calls) {
      expect(call).toEqual([AUTO_BACKUP_PASSPHRASE_KEY, options])
      expect(call[1]).toBe(options)
    }
    expect(secure.setItemAsync.mock.calls[0]?.[2]).toBe(options)
    expect(secure.deleteItemAsync.mock.calls[0]?.[1]).toBe(options)
  })

  it('validates before storing, including whitespace and normalized code-point length', async () => {
    const { store, secure } = setup()
    for (const value of [
      '',
      ' '.repeat(MIN_PASSPHRASE_LENGTH),
      'a'.repeat(MIN_PASSPHRASE_LENGTH - 1),
      '😀'.repeat(4),
    ]) {
      await expect(store.save(value)).rejects.toThrow(
        `at least ${MIN_PASSPHRASE_LENGTH} characters`,
      )
    }
    expect(secure.setItemAsync).not.toHaveBeenCalled()
    await store.save('a'.repeat(MIN_PASSPHRASE_LENGTH))
    expect(await store.has()).toBe(true)
  })

  it('returns null/false on read errors and reports deletion errors', async () => {
    const { store, secure } = setup()
    secure.getItemAsync.mockRejectedValue(new Error('locked'))
    secure.deleteItemAsync.mockRejectedValue(new Error('locked'))
    expect(await store.read()).toBeNull()
    expect(await store.has()).toBe(false)
    await expect(store.clear()).rejects.toThrow('locked')
  })

  it('propagates save errors so scheduling is not enabled without a saved passphrase', async () => {
    const { store, secure } = setup()
    secure.setItemAsync.mockRejectedValue(new Error('unavailable'))
    await expect(store.save('my private passphrase')).rejects.toThrow('unavailable')
  })
})
