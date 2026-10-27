import { afterEach, describe, expect, it } from 'vitest'
import {
  DRIVE_APPDATA_SCOPE,
  DRIVE_BACKUP_KEEP,
  DriveError,
  createDriveClient,
  type DriveBackupFile,
  type DriveErrorCode,
  type DriveFetch,
  type DriveResponse,
  type TokenSource,
} from './drive'
import {
  DRIVE_APPDATA_SCOPE as SCOPE_EXPORT,
  DRIVE_BACKUP_KEEP as KEEP_EXPORT,
  DriveError as DriveErrorExport,
  createDriveClient as createDriveClientExport,
} from './index'
import { MAX_BACKUP_FILE_BYTES } from './messages'

const TOKEN = 'ya29.secret-token'
const REFRESHED = 'ya29.secret-refreshed'
const LIST_QUERY = "name contains 'finpal-backup-' and trashed = false"
const LIST_FIELDS = 'nextPageToken,files(id,name,createdTime,size,appProperties)'

type Call = {
  url: string
  init: { method: string; headers: Record<string, string>; body?: Uint8Array | string }
}

let calls: Call[] = []

afterEach(() => {
  for (const call of calls) {
    expect(call.url).not.toContain('ya29.')
    expect(new URL(call.url).hostname).toBe('www.googleapis.com')
    expect(call.init.headers.Authorization?.startsWith('Bearer ya29.')).toBe(true)
  }
  calls = []
})

function response(
  status: number,
  body: unknown,
  extra: { headers?: Record<string, string>; bytes?: Uint8Array; jsonThrows?: boolean } = {},
): DriveResponse {
  const headers = new Map(
    Object.entries(extra.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value]),
  )
  const bytes = extra.bytes ?? new Uint8Array()
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers.get(name.toLowerCase()) ?? null },
    json: async () => {
      if (extra.jsonThrows) throw new SyntaxError('not json')
      return body
    },
    text: async () => (extra.jsonThrows ? 'not json' : JSON.stringify(body ?? '')),
    arrayBuffer: async () => {
      const copy = new Uint8Array(bytes.length)
      copy.set(bytes)
      return copy.buffer
    },
  }
}

function harness(
  scripts: Array<DriveResponse | Error>,
  options?: { tokenError?: Error; refreshError?: Error },
) {
  const tokenCalls: Array<{ forceRefresh: boolean }> = []
  const seen: Call[] = []
  calls = seen
  const getToken: TokenSource = async (request) => {
    tokenCalls.push(request)
    if (!request.forceRefresh && options?.tokenError) throw options.tokenError
    if (request.forceRefresh && options?.refreshError) throw options.refreshError
    return request.forceRefresh ? REFRESHED : TOKEN
  }
  const fetch: DriveFetch = async (url, init) => {
    seen.push({ url, init: { method: init.method, headers: { ...init.headers }, body: init.body } })
    const next = scripts[seen.length - 1]
    if (!next) throw new Error(`no scripted response for ${init.method} ${url}`)
    if (next instanceof Error) throw next
    return next
  }
  return { client: createDriveClient({ fetch, getToken }), calls: seen, tokenCalls }
}

async function failure(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(DriveError)
    return error as DriveError
  }
  throw new Error('expected a DriveError')
}

function driveFile(
  id: string,
  name: string,
  createdTime: string,
  extra: { size?: string; encrypted?: 'yes' | 'no' | 'absent' } = {},
): Record<string, unknown> {
  const file: Record<string, unknown> = { id, name, createdTime }
  if (extra.size !== undefined) file.size = extra.size
  if (extra.encrypted === 'yes' || extra.encrypted === 'no')
    file.appProperties = { encrypted: extra.encrypted }
  if (extra.encrypted === 'absent') file.appProperties = { finpal: '1' }
  return file
}

const backupName = 'finpal-backup-2026-10-20-1200.finpal'
const session =
  'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=abc'
const uploaded = {
  id: 'file-1',
  name: backupName,
  createdTime: '2026-10-20T12:00:00.000Z',
  size: '128',
  appProperties: { encrypted: 'yes', finpal: '1', schemaVersion: '20' },
}

describe('drive client', () => {
  it('re-exports the client from the backup barrel', () => {
    expect(DRIVE_APPDATA_SCOPE).toBe('https://www.googleapis.com/auth/drive.appdata')
    expect(DRIVE_BACKUP_KEEP).toBe(5)
    expect(SCOPE_EXPORT).toBe(DRIVE_APPDATA_SCOPE)
    expect(KEEP_EXPORT).toBe(DRIVE_BACKUP_KEEP)
    expect(DriveErrorExport).toBe(DriveError)
    expect(createDriveClientExport).toBe(createDriveClient)
  })

  it('uploads through a resumable session and parses the file', async () => {
    const bytes = new Uint8Array([1, 2, 3, 4])
    const {
      client,
      calls: sent,
      tokenCalls,
    } = harness([response(200, null, { headers: { Location: session } }), response(200, uploaded)])
    const file = await client.uploadBackup({
      name: backupName,
      bytes,
      encrypted: true,
      schemaVersion: 20,
    })

    expect(file).toEqual({
      id: 'file-1',
      name: backupName,
      createdTime: '2026-10-20T12:00:00.000Z',
      size: 128,
      encrypted: true,
    })
    expect(tokenCalls).toEqual([{ forceRefresh: false }, { forceRefresh: false }])

    const start = new URL(sent[0].url)
    expect(sent[0].init.method).toBe('POST')
    expect(`${start.origin}${start.pathname}`).toBe(
      'https://www.googleapis.com/upload/drive/v3/files',
    )
    expect(start.searchParams.get('uploadType')).toBe('resumable')
    expect(start.searchParams.get('fields')).toBe('id,name,createdTime,size,appProperties')
    expect(sent[0].init.headers).toEqual({
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': 'application/octet-stream',
      'X-Upload-Content-Length': '4',
    })
    expect(JSON.parse(String(sent[0].init.body))).toEqual({
      name: backupName,
      parents: ['appDataFolder'],
      mimeType: 'application/octet-stream',
      appProperties: { finpal: '1', encrypted: 'yes', schemaVersion: '20' },
    })

    expect(sent[1].url).toBe(session)
    expect(sent[1].init.method).toBe('PUT')
    expect(sent[1].init.body).toBe(bytes)
    expect(sent[1].init.headers).toEqual({
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/octet-stream',
    })
  })

  it('records an unencrypted backup as no', async () => {
    const { client, calls: sent } = harness([
      response(200, null, { headers: { Location: session } }),
      response(201, { ...uploaded, appProperties: { encrypted: 'no' } }),
    ])
    const file = await client.uploadBackup({
      name: backupName,
      bytes: new Uint8Array([1]),
      encrypted: false,
      schemaVersion: 20,
    })
    expect(JSON.parse(String(sent[0].init.body)).appProperties.encrypted).toBe('no')
    expect(file.encrypted).toBe(false)
  })

  it('rejects a missing or foreign upload location without sending the file', async () => {
    const bytes = new Uint8Array([1, 2, 3])
    const missing = harness([response(200, {})])
    expect(
      (
        await failure(
          missing.client.uploadBackup({
            name: backupName,
            bytes,
            encrypted: true,
            schemaVersion: 1,
          }),
        )
      ).code,
    ).toBe('server')
    expect(missing.calls).toHaveLength(1)

    for (const location of [
      'https://evil.example/upload',
      'https://www.googleapis.com.evil/upload',
      'http://www.googleapis.com/upload',
    ]) {
      const { client, calls: sent } = harness([
        response(200, null, { headers: { Location: location } }),
      ])
      const error = await failure(
        client.uploadBackup({ name: backupName, bytes, encrypted: false, schemaVersion: 1 }),
      )
      expect(error.code).toBe('server')
      expect(sent).toHaveLength(1)
      expect(sent[0].init.method).toBe('POST')
    }
  })

  it('refuses a backup larger than 100 MB before any request', async () => {
    let fetches = 0
    let tokens = 0
    const client = createDriveClient({
      fetch: async () => {
        fetches += 1
        throw new Error('fetch should not be called')
      },
      getToken: async () => {
        tokens += 1
        return TOKEN
      },
    })
    const error = await failure(
      client.uploadBackup({
        name: backupName,
        bytes: new Uint8Array(MAX_BACKUP_FILE_BYTES + 1),
        encrypted: true,
        schemaVersion: 20,
      }),
    )
    expect(error.code).toBe('too-large')
    expect(error.status).toBeUndefined()
    expect(fetches).toBe(0)
    expect(tokens).toBe(0)
  })

  it('retries a 401 once with a refreshed token', async () => {
    const {
      client,
      calls: sent,
      tokenCalls,
    } = harness([
      response(401, { error: { code: 401, message: 'expired ya29.secret-token' } }),
      response(200, { files: [] }),
    ])
    await expect(client.listBackups()).resolves.toEqual([])
    expect(tokenCalls).toEqual([{ forceRefresh: false }, { forceRefresh: true }])
    expect(sent).toHaveLength(2)
    expect(sent[0].url).toBe(sent[1].url)
    expect(sent[0].init.headers.Authorization).toBe(`Bearer ${TOKEN}`)
    expect(sent[1].init.headers.Authorization).toBe(`Bearer ${REFRESHED}`)
  })

  it('retries the upload step that was rejected and does not reuse the token', async () => {
    const bytes = new Uint8Array([9])
    const {
      client,
      calls: sent,
      tokenCalls,
    } = harness([
      response(200, null, { headers: { Location: session } }),
      response(401, {}),
      response(200, uploaded),
    ])
    await client.uploadBackup({ name: backupName, bytes, encrypted: true, schemaVersion: 20 })
    expect(tokenCalls).toEqual([
      { forceRefresh: false },
      { forceRefresh: false },
      { forceRefresh: true },
    ])
    expect(sent.map((call) => call.init.method)).toEqual(['POST', 'PUT', 'PUT'])
    expect(sent[1].url).toBe(session)
    expect(sent[2].url).toBe(session)
    expect(sent[1].init.body).toBe(bytes)
    expect(sent[2].init.body).toBe(bytes)
    expect(sent[2].init.headers.Authorization).toBe(`Bearer ${REFRESHED}`)
  })

  it('stops after a second 401', async () => {
    const {
      client,
      calls: sent,
      tokenCalls,
    } = harness([
      response(401, {}),
      response(401, { error: { message: 'still ya29.secret-token' } }),
    ])
    const error = await failure(client.listBackups())
    expect(error).toMatchObject({ name: 'DriveError', code: 'auth-required', status: 401 })
    expect(error.message).not.toContain('ya29')
    expect(tokenCalls).toEqual([{ forceRefresh: false }, { forceRefresh: true }])
    expect(sent).toHaveLength(2)
  })

  it('lets the token source own sign-in failures', async () => {
    const signIn = new Error('sign-in-required')
    const first = harness([], { tokenError: signIn })
    await expect(first.client.listBackups()).rejects.toBe(signIn)
    expect(first.calls).toHaveLength(0)

    const expired = new Error('sign-in-required')
    const second = harness([response(401, {})], { refreshError: expired })
    await expect(second.client.listBackups()).rejects.toBe(expired)
    expect(second.calls).toHaveLength(1)
    expect(second.tokenCalls).toEqual([{ forceRefresh: false }, { forceRefresh: true }])
  })

  it.each([
    [
      403,
      { error: { errors: [{ reason: 'insufficientPermissions', message: 'ya29.secret-token' }] } },
      'insufficient-scope',
    ],
    [
      403,
      { error: { errors: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] } },
      'insufficient-scope',
    ],
    [403, { error: { status: 'insufficientScopes' } }, 'insufficient-scope'],
    [403, { error: { errors: [{ reason: 'storageQuotaExceeded' }] } }, 'storage-full'],
    [
      403,
      { error: { status: 'quotaExceeded', message: 'full ya29.secret-token' } },
      'storage-full',
    ],
    [403, { error: { errors: [{ reason: 'rateLimitExceeded' }] } }, 'rate-limited'],
    [403, { error: { errors: [{ reason: 'userRateLimitExceeded' }] } }, 'rate-limited'],
    [403, { error: { errors: [{ reason: 'dailyLimitExceeded' }] } }, 'rate-limited'],
    [429, {}, 'rate-limited'],
    [500, { error: { message: 'boom ya29.secret-token' } }, 'server'],
    [404, { error: { message: 'gone' } }, 'not-found'],
    [403, { error: { errors: [{ reason: 'forbidden' }] } }, 'server'],
  ] as const)('maps HTTP %s %j to %s', async (status, body, code: DriveErrorCode) => {
    const { client } = harness([response(status, body)])
    const error = await failure(client.downloadBackup({ id: 'file-1', size: 1 }))
    expect(error.code).toBe(code)
    expect(error.status).toBe(status)
    expect(error.message).not.toContain('ya29')
    expect(error.message).not.toContain('boom')
  })

  it('classifies non-JSON error bodies from the status code', async () => {
    const broken = response(429, null, { jsonThrows: true })
    const { client } = harness([broken])
    expect((await failure(client.listBackups())).code).toBe('rate-limited')

    const { client: serverClient } = harness([response(502, '<html>', { jsonThrows: true })])
    const error = await failure(serverClient.listBackups())
    expect(error.code).toBe('server')
    expect(error.message).not.toContain('html')
  })

  it('reports a rejected fetch as offline', async () => {
    const { client } = harness([new TypeError('Failed to fetch ya29.secret-token')])
    const error = await failure(client.listBackups())
    expect(error.code).toBe('offline')
    expect(error.status).toBeUndefined()
    expect(error.message).not.toContain('ya29')
    expect(error.message).not.toContain('Failed to fetch')
  })

  it('lists appDataFolder backups, newest first, across pages', async () => {
    const pageOne = {
      nextPageToken: 'page/2',
      files: [
        driveFile('same-a', 'finpal-backup-2024-01-01-0000.finpal', '2024-01-01T00:00:00.000Z', {
          encrypted: 'no',
        }),
        driveFile('same-b', 'finpal-backup-2024-01-01-0001.finpal', '2024-01-01T00:00:00.000Z', {
          encrypted: 'absent',
          size: 'nope',
        }),
        driveFile('notes', 'finpal-backup-notes.txt', '2026-06-01T00:00:00.000Z', { size: '5' }),
        driveFile('other', 'random.finpal', '2026-08-01T00:00:00.000Z'),
        driveFile('old', 'finpal-backup-2020-01-01-0000.finpal', '2020-01-01T00:00:00.000Z', {
          size: '15',
          encrypted: 'no',
        }),
      ],
    }
    const pageTwo = {
      files: [
        driveFile('newer', 'finpal-backup-2026-10-20-1200.finpal', '2026-10-20T12:00:00.000Z', {
          size: '2048',
          encrypted: 'yes',
        }),
        driveFile('prefix', 'x-finpal-backup-y.finpal', '2026-11-01T00:00:00.000Z'),
      ],
    }
    const { client, calls: sent } = harness([response(200, pageOne), response(200, pageTwo)])
    const files = await client.listBackups()

    expect(files).toEqual<DriveBackupFile[]>([
      {
        id: 'newer',
        name: 'finpal-backup-2026-10-20-1200.finpal',
        createdTime: '2026-10-20T12:00:00.000Z',
        size: 2048,
        encrypted: true,
      },
      {
        id: 'same-a',
        name: 'finpal-backup-2024-01-01-0000.finpal',
        createdTime: '2024-01-01T00:00:00.000Z',
        size: 0,
        encrypted: false,
      },
      {
        id: 'same-b',
        name: 'finpal-backup-2024-01-01-0001.finpal',
        createdTime: '2024-01-01T00:00:00.000Z',
        size: 0,
        encrypted: null,
      },
      {
        id: 'old',
        name: 'finpal-backup-2020-01-01-0000.finpal',
        createdTime: '2020-01-01T00:00:00.000Z',
        size: 15,
        encrypted: false,
      },
    ])

    const first = new URL(sent[0].url)
    expect(`${first.origin}${first.pathname}`).toBe('https://www.googleapis.com/drive/v3/files')
    expect(first.searchParams.get('spaces')).toBe('appDataFolder')
    expect(first.searchParams.get('orderBy')).toBe('createdTime desc')
    expect(first.searchParams.get('pageSize')).toBe('100')
    expect(first.searchParams.get('fields')).toBe(LIST_FIELDS)
    expect(first.searchParams.get('q')).toBe(LIST_QUERY)
    expect(first.searchParams.has('pageToken')).toBe(false)
    expect(sent[0].init.method).toBe('GET')
    expect(sent[0].init.body).toBeUndefined()

    const second = new URL(sent[1].url)
    expect(second.searchParams.get('pageToken')).toBe('page/2')
    expect(second.searchParams.get('q')).toBe(LIST_QUERY)
    expect(second.searchParams.get('spaces')).toBe('appDataFolder')
  })

  it('stops after 10 list pages', async () => {
    const scripts = Array.from({ length: 11 }, (_, index) =>
      response(200, {
        nextPageToken: `page-${index + 1}`,
        files: [
          driveFile(
            `id-${index}`,
            `finpal-backup-${index}.finpal`,
            `2026-01-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
            { size: '1' },
          ),
        ],
      }),
    )
    const { client, calls: sent } = harness(scripts)
    const files = await client.listBackups()
    expect(sent).toHaveLength(10)
    expect(files.map((file) => file.id)).toEqual([
      'id-9',
      'id-8',
      'id-7',
      'id-6',
      'id-5',
      'id-4',
      'id-3',
      'id-2',
      'id-1',
      'id-0',
    ])
  })

  it('treats a malformed list as a server error', async () => {
    const { client } = harness([response(200, { files: { id: 'nope' } })])
    expect((await failure(client.listBackups())).code).toBe('server')
  })

  it('downloads media bytes for an encoded id', async () => {
    const id = 'folder/file id'
    const payload = new Uint8Array([9, 8, 7])
    const { client, calls: sent } = harness([response(200, null, { bytes: payload })])
    await expect(client.downloadBackup({ id, size: payload.length })).resolves.toEqual(payload)
    expect(sent[0].url).toBe(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`,
    )
    expect(sent[0].init.method).toBe('GET')
    expect(sent[0].init.headers).toEqual({ Authorization: `Bearer ${TOKEN}` })
  })

  it('rejects an oversized download from metadata without fetching', async () => {
    let fetches = 0
    const client = createDriveClient({
      fetch: async () => {
        fetches += 1
        throw new Error('fetch should not be called')
      },
      getToken: async () => TOKEN,
    })
    const error = await failure(
      client.downloadBackup({ id: 'big', size: MAX_BACKUP_FILE_BYTES + 1 }),
    )
    expect(error.code).toBe('too-large')
    expect(fetches).toBe(0)
    const allowed = harness([response(200, null, { bytes: new Uint8Array([1]) })])
    await expect(
      allowed.client.downloadBackup({ id: 'edge', size: MAX_BACKUP_FILE_BYTES }),
    ).resolves.toEqual(new Uint8Array([1]))
  })

  it('rejects a download whose body exceeds 100 MB', async () => {
    const { client, calls: sent } = harness([
      response(200, null, { bytes: new Uint8Array(MAX_BACKUP_FILE_BYTES + 1) }),
    ])
    const error = await failure(client.downloadBackup({ id: 'big', size: 1 }))
    expect(error.code).toBe('too-large')
    expect(sent).toHaveLength(1)
  })

  it('treats a missing delete as already gone', async () => {
    const { client, calls: sent } = harness([response(404, { error: { message: 'not found' } })])
    await expect(client.deleteBackup('gone/id')).resolves.toBeUndefined()
    expect(sent[0].init.method).toBe('DELETE')
    expect(sent[0].url).toBe(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent('gone/id')}`,
    )
  })

  it('keeps the 5 newest backups and continues past a failed delete', async () => {
    const files = [
      driveFile('a', 'finpal-backup-2026-01-01-0000.finpal', '2026-01-01T00:00:00.000Z'),
      driveFile('b', 'finpal-backup-2026-07-01-0000.finpal', '2026-07-01T00:00:00.000Z'),
      driveFile('c', 'finpal-backup-2026-03-01-0000.finpal', '2026-03-01T00:00:00.000Z'),
      driveFile('d', 'finpal-backup-2026-08-01-0000.finpal', '2026-08-01T00:00:00.000Z'),
      driveFile('e', 'finpal-backup-2026-02-01-0000.finpal', '2026-02-01T00:00:00.000Z'),
      driveFile('f', 'finpal-backup-2026-09-01-0000.finpal', '2026-09-01T00:00:00.000Z'),
      driveFile('g', 'finpal-backup-2026-04-01-0000.finpal', '2026-04-01T00:00:00.000Z'),
    ]
    const { client, calls: sent } = harness([
      response(200, { files }),
      response(500, { error: { message: 'nope' } }),
      response(204, null),
    ])
    await expect(client.pruneBackups()).resolves.toEqual(['a'])
    expect(sent.map((call) => call.init.method)).toEqual(['GET', 'DELETE', 'DELETE'])
    expect(sent[1].url).toBe('https://www.googleapis.com/drive/v3/files/e')
    expect(sent[2].url).toBe('https://www.googleapis.com/drive/v3/files/a')
  })

  it('never puts the access token in a request URL', async () => {
    const bytes = new Uint8Array([1])
    const { client, calls: sent } = harness([
      response(200, null, { headers: { Location: session } }),
      response(200, uploaded),
      response(200, {
        files: [
          driveFile('file-1', backupName, '2026-10-20T12:00:00.000Z', {
            size: '1',
            encrypted: 'yes',
          }),
        ],
      }),
      response(200, null, { bytes }),
      response(204, null),
    ])
    await client.uploadBackup({ name: backupName, bytes, encrypted: true, schemaVersion: 20 })
    const [file] = await client.listBackups()
    await client.downloadBackup(file)
    await client.deleteBackup(file.id)
    expect(sent.length).toBeGreaterThan(0)
    for (const call of sent) {
      expect(new URL(call.url).hostname).toBe('www.googleapis.com')
      expect(call.url).not.toContain(TOKEN)
      expect(call.url).not.toContain(REFRESHED)
      expect(new URL(call.url).searchParams.get('access_token')).toBeNull()
    }
  })
})
