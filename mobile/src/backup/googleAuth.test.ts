import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  platform: { OS: 'android' as string },
  storage: new Map<string, string>(),
  sdk: {
    configure: vi.fn(),
    hasPreviousSignIn: vi.fn(() => true),
    signInSilently: vi.fn(),
    getCurrentUser: vi.fn((): unknown => ({ user: { email: 'a@example.com' }, scopes: [] })),
    getTokens: vi.fn(),
    clearCachedAccessToken: vi.fn(async () => null),
    revokeAccess: vi.fn(async () => null),
    signOut: vi.fn(async () => null),
  },
}))

vi.mock('react-native', () => ({ Platform: mocks.platform }))
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => mocks.storage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      mocks.storage.set(key, value)
    },
    removeItem: async (key: string) => {
      mocks.storage.delete(key)
    },
  },
}))
vi.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: mocks.sdk,
  isErrorWithCode: (error: unknown) => !!error && typeof error === 'object' && 'code' in error,
  isSuccessResponse: (response: { type: string }) => response.type === 'success',
  statusCodes: {
    SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
    IN_PROGRESS: 'IN_PROGRESS',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY',
    SIGN_IN_REQUIRED: 'SIGN_IN_REQUIRED',
  },
}))

const noUi = vi.hoisted(() => ({
  source: null as null | ((email: string, scope: string, forceRefresh: boolean) => Promise<string>),
}))
vi.mock('./googleTokenNative', () => ({ noUiTokenSource: () => noUi.source }))

const { disconnectDrive, getDriveAccessToken, getDriveAccessTokenUnattended, restoreDriveAccount } =
  await import('./googleAuth')

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.platform.OS = 'android'
  mocks.storage.clear()
})

describe('getDriveAccessToken', () => {
  it('never overlaps SDK token calls, including forced refreshes', async () => {
    let active = 0
    let maxActive = 0
    const gates: ReturnType<typeof deferred<void>>[] = []
    mocks.sdk.getTokens.mockImplementation(async () => {
      active++
      maxActive = Math.max(maxActive, active)
      const gate = deferred<void>()
      gates.push(gate)
      await gate.promise
      active--
      return { accessToken: `token-${gates.length}`, idToken: '' }
    })
    const first = getDriveAccessToken({ forceRefresh: false })
    const shared = getDriveAccessToken({ forceRefresh: false })
    const forced = getDriveAccessToken({ forceRefresh: true })
    expect(shared).toBe(first)
    for (let i = 0; i < 3; i++) {
      await vi.waitFor(() => expect(gates.length).toBe(i + 1))
      gates[i].resolve()
    }
    expect(await first).toBe('token-1')
    expect(await forced).toBe('token-3')
    expect(maxActive).toBe(1)
    expect(mocks.sdk.clearCachedAccessToken).toHaveBeenCalledWith('token-2')
  })

  it('keeps serving tokens after a failed call', async () => {
    mocks.sdk.getTokens.mockRejectedValueOnce(
      Object.assign(new Error('boom'), { code: 'getTokens' }),
    )
    await expect(getDriveAccessToken({ forceRefresh: false })).rejects.toMatchObject({
      code: 'auth-required',
    })
    mocks.sdk.getTokens.mockResolvedValueOnce({ accessToken: 'next', idToken: '' })
    expect(await getDriveAccessToken({ forceRefresh: false })).toBe('next')
  })

  it('maps network failures to offline', async () => {
    mocks.sdk.getTokens.mockRejectedValueOnce(new Error('A network error occurred'))
    await expect(getDriveAccessToken({ forceRefresh: false })).rejects.toMatchObject({
      code: 'offline',
    })
  })

  it('asks iOS users to reconnect when a token is rejected', async () => {
    mocks.platform.OS = 'ios'
    await expect(getDriveAccessToken({ forceRefresh: true })).rejects.toMatchObject({
      code: 'auth-required',
    })
    expect(mocks.sdk.getTokens).not.toHaveBeenCalled()
  })
})

describe('connection state', () => {
  it('does not contact Google unless the user connected on this install', async () => {
    expect(await restoreDriveAccount()).toBeNull()
    expect(mocks.sdk.signInSilently).not.toHaveBeenCalled()
  })

  it('reports when revoking fails but still signs out', async () => {
    mocks.storage.set('finpal-drive-connected', '1')
    mocks.sdk.revokeAccess.mockRejectedValueOnce(new Error('offline'))
    expect(await disconnectDrive()).toEqual({ revoked: false })
    expect(mocks.sdk.signOut).toHaveBeenCalled()
    expect(mocks.storage.has('finpal-drive-connected')).toBe(false)
  })
})

describe('restoreDriveAccount', () => {
  it('reports offline for a saved connection so the screen can still offer Disconnect', async () => {
    mocks.storage.set('finpal-drive-connected', '1')
    mocks.sdk.signInSilently.mockRejectedValueOnce(
      new Error('The Internet connection appears to be offline.'),
    )
    await expect(restoreDriveAccount()).rejects.toMatchObject({ code: 'offline' })
  })

  it('returns null without throwing when the saved sign-in is no longer valid', async () => {
    mocks.storage.set('finpal-drive-connected', '1')
    mocks.sdk.signInSilently.mockRejectedValueOnce(
      Object.assign(new Error('revoked'), { code: 'SIGN_IN_REQUIRED' }),
    )
    expect(await restoreDriveAccount()).toBeNull()
  })
})

describe('getDriveAccessTokenUnattended', () => {
  beforeEach(() => {
    noUi.source = null
  })
  const driveUser = {
    user: { email: 'a@example.com' },
    scopes: ['https://www.googleapis.com/auth/drive.appdata'],
  }

  it('never asks for a token without a saved connection on this install', async () => {
    await expect(getDriveAccessTokenUnattended({ forceRefresh: false })).rejects.toMatchObject({
      code: 'auth-required',
    })
    expect(mocks.sdk.signInSilently).not.toHaveBeenCalled()
    expect(mocks.sdk.getTokens).not.toHaveBeenCalled()
  })

  it('stops before getTokens (which can open a consent screen) when the silent sign-in fails', async () => {
    mocks.storage.set('finpal-drive-connected', '1')
    mocks.sdk.signInSilently.mockRejectedValueOnce(
      Object.assign(new Error('revoked'), { code: 'SIGN_IN_REQUIRED' }),
    )
    await expect(getDriveAccessTokenUnattended({ forceRefresh: false })).rejects.toMatchObject({
      code: 'auth-required',
    })
    expect(mocks.sdk.getTokens).not.toHaveBeenCalled()
  })

  it('returns a token after a successful silent sign-in', async () => {
    mocks.storage.set('finpal-drive-connected', '1')
    mocks.sdk.signInSilently.mockResolvedValueOnce({ type: 'success', data: driveUser })
    mocks.sdk.getTokens.mockResolvedValueOnce({ accessToken: 'auto', idToken: '' })
    expect(await getDriveAccessTokenUnattended({ forceRefresh: false })).toBe('auto')
  })

  it('gives up on a getTokens call that never settles and frees the token queue', async () => {
    vi.useFakeTimers()
    try {
      mocks.storage.set('finpal-drive-connected', '1')
      mocks.sdk.signInSilently.mockResolvedValueOnce({ type: 'success', data: driveUser })
      mocks.sdk.getTokens.mockImplementationOnce(() => new Promise(() => {}))
      const stuck = getDriveAccessTokenUnattended({ forceRefresh: false })
      const assertion = expect(stuck).rejects.toMatchObject({ code: 'auth-required' })
      await vi.advanceTimersByTimeAsync(30_000)
      await assertion
      mocks.sdk.getTokens.mockResolvedValueOnce({ accessToken: 'later', idToken: '' })
      expect(await getDriveAccessToken({ forceRefresh: false })).toBe('later')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('getDriveAccessTokenUnattended on Android with the no-UI token call', () => {
  const driveUser = {
    user: { email: 'a@example.com' },
    scopes: ['https://www.googleapis.com/auth/drive.appdata'],
  }
  beforeEach(() => {
    mocks.storage.set('finpal-drive-connected', '1')
    mocks.sdk.signInSilently.mockResolvedValue({ type: 'success', data: driveUser })
  })

  it("uses Finpal's native call instead of the SDK's getTokens", async () => {
    const source = vi.fn(async () => 'native-token')
    noUi.source = source
    expect(await getDriveAccessTokenUnattended({ forceRefresh: true })).toBe('native-token')
    expect(source).toHaveBeenCalledWith(
      'a@example.com',
      'https://www.googleapis.com/auth/drive.appdata',
      true,
    )
    expect(mocks.sdk.getTokens).not.toHaveBeenCalled()
  })

  it('maps consent-needed to sign-in and network failures to offline', async () => {
    noUi.source = async () => {
      throw Object.assign(new Error('consent'), { code: 'ERR_GOOGLE_CONSENT' })
    }
    await expect(getDriveAccessTokenUnattended({ forceRefresh: false })).rejects.toMatchObject({
      code: 'auth-required',
    })
    noUi.source = async () => {
      throw Object.assign(new Error('net'), { code: 'ERR_GOOGLE_NETWORK' })
    }
    await expect(getDriveAccessTokenUnattended({ forceRefresh: false })).rejects.toMatchObject({
      code: 'offline',
    })
  })
})
