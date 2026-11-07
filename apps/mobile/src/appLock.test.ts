import { describe, expect, it, vi } from 'vitest'
import { createAppLock, UNLOCK_PROMPT, type BiometricPort } from './appLock'

function port(overrides: Partial<BiometricPort> = {}): BiometricPort {
  return {
    hasHardwareAsync: vi.fn(async () => true),
    isEnrolledAsync: vi.fn(async () => true),
    getEnrolledLevelAsync: vi.fn(async () => 3),
    authenticateAsync: vi.fn(async () => ({ success: true as const })),
    ...overrides,
  }
}

describe('hasBiometric', () => {
  it('is true with hardware and an enrolled biometric', async () => {
    await expect(createAppLock(port()).hasBiometric()).resolves.toBe(true)
  })

  it('is false with no hardware', async () => {
    const lock = createAppLock(port({ hasHardwareAsync: async () => false }))
    await expect(lock.hasBiometric()).resolves.toBe(false)
  })

  it('is false with nothing enrolled', async () => {
    const lock = createAppLock(port({ isEnrolledAsync: async () => false }))
    await expect(lock.hasBiometric()).resolves.toBe(false)
  })

  it('is false when the check throws', async () => {
    const lock = createAppLock(
      port({
        isEnrolledAsync: async () => {
          throw new Error('native')
        },
      }),
    )
    await expect(lock.hasBiometric()).resolves.toBe(false)
  })
})

describe('deviceCanAsk', () => {
  it('is false only for a phone with no screen lock', async () => {
    const lock = createAppLock(port({ getEnrolledLevelAsync: async () => 0 }))
    await expect(lock.deviceCanAsk()).resolves.toBe(false)
  })

  it.each([1, 2, 3])('is true at security level %i', async (level) => {
    const lock = createAppLock(port({ getEnrolledLevelAsync: async () => level }))
    await expect(lock.deviceCanAsk()).resolves.toBe(true)
  })

  it('stays true when biometrics fail, so denying Face ID or a lockout cannot skip the lock', async () => {
    const lock = createAppLock(
      port({
        hasHardwareAsync: async () => false,
        isEnrolledAsync: async () => false,
        getEnrolledLevelAsync: async () => 1,
      }),
    )
    await expect(lock.deviceCanAsk()).resolves.toBe(true)
  })

  it('is false when the check throws, so the user is not trapped', async () => {
    const lock = createAppLock(
      port({
        getEnrolledLevelAsync: async () => {
          throw new Error('native')
        },
      }),
    )
    await expect(lock.deviceCanAsk()).resolves.toBe(false)
  })
})

describe('unlock', () => {
  it('unlocks on success and names the prompt', async () => {
    const authenticateAsync = vi.fn(async () => ({ success: true as const }))
    await expect(createAppLock(port({ authenticateAsync })).unlock()).resolves.toBe('unlocked')
    expect(authenticateAsync).toHaveBeenCalledWith({ promptMessage: UNLOCK_PROMPT })
  })

  it.each([
    'user_cancel',
    'system_cancel',
    'app_cancel',
    'authentication_failed',
    'lockout',
  ] as const)('stays locked on %s', async (error) => {
    const lock = createAppLock(port({ authenticateAsync: async () => ({ success: false, error }) }))
    await expect(lock.unlock()).resolves.toBe('denied')
  })

  it.each(['not_enrolled', 'not_available', 'passcode_not_set'] as const)(
    'reports %s as unavailable on a phone with no screen lock',
    async (error) => {
      const lock = createAppLock(
        port({
          authenticateAsync: async () => ({ success: false, error }),
          getEnrolledLevelAsync: async () => 0,
        }),
      )
      await expect(lock.unlock()).resolves.toBe('unavailable')
    },
  )

  it.each(['not_enrolled', 'not_available', 'passcode_not_set'] as const)(
    'stays locked on %s when the phone has a screen lock',
    async (error) => {
      const lock = createAppLock(
        port({
          authenticateAsync: async () => ({ success: false, error }),
          getEnrolledLevelAsync: async () => 1,
        }),
      )
      await expect(lock.unlock()).resolves.toBe('denied')
    },
  )

  it('stays locked when the prompt throws', async () => {
    const lock = createAppLock(
      port({
        authenticateAsync: async () => {
          throw new Error('native')
        },
      }),
    )
    await expect(lock.unlock()).resolves.toBe('denied')
  })
})
