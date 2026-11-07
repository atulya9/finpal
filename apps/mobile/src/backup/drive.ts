import { MAX_BACKUP_FILE_BYTES } from './format'

export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
export const DRIVE_BACKUP_KEEP = 5

export type DriveFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: Uint8Array | string },
) => Promise<DriveResponse>

/** Minimal subset of the WHATWG Response used here (works with expo/fetch and Node fetch). */
export type DriveResponse = {
  ok: boolean
  status: number
  headers: { get(name: string): string | null }
  json(): Promise<unknown>
  text(): Promise<string>
  arrayBuffer(): Promise<ArrayBuffer>
}

/** Returns an OAuth access token. forceRefresh: the previous token was rejected (401); get a new one. */
export type TokenSource = (options: { forceRefresh: boolean }) => Promise<string>

export type DriveBackupFile = {
  id: string
  name: string
  createdTime: string
  size: number
  encrypted: boolean | null
}

export type DriveErrorCode =
  | 'auth-required'
  | 'insufficient-scope'
  | 'storage-full'
  | 'rate-limited'
  | 'offline'
  | 'not-found'
  | 'too-large'
  | 'server'
  | 'play-services' // raised by the auth layer: Google Play services missing (Android)

const DRIVE_ERROR_TEXT: Record<DriveErrorCode, string> = {
  'auth-required': 'Google sign-in is required.',
  'insufficient-scope': 'Google Drive permission is missing.',
  'storage-full': 'Google Drive storage is full.',
  'rate-limited': 'Google Drive rate limit was reached.',
  offline: 'Network request failed.',
  'not-found': 'Backup was not found.',
  'too-large': 'Backup exceeds the size limit.',
  server: 'Google Drive request failed.',
  'play-services': 'Google Play services unavailable.',
}

export class DriveError extends Error {
  constructor(
    readonly code: DriveErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'DriveError'
  }
}

const FILES_URL = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files'
const GOOGLE_API = 'https://www.googleapis.com/'
const BACKUP_PREFIX = 'finpal-backup-'
const BACKUP_SUFFIX = '.finpal'
const LIST_QUERY = "name contains 'finpal-backup-' and trashed = false"
const LIST_FIELDS = 'nextPageToken,files(id,name,createdTime,size,appProperties)'
const FILE_FIELDS = 'id,name,createdTime,size,appProperties'
const PAGE_CAP = 10

const SCOPE_REASONS = new Set([
  'insufficientPermissions',
  'ACCESS_TOKEN_SCOPE_INSUFFICIENT',
  'insufficientScopes',
])
const STORAGE_REASONS = new Set(['storageQuotaExceeded', 'quotaExceeded'])
const RATE_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded', 'dailyLimitExceeded'])

type UploadFile = { name: string; bytes: Uint8Array; encrypted: boolean; schemaVersion: number }

function driveFail(code: DriveErrorCode, status?: number): DriveError {
  return new DriveError(code, DRIVE_ERROR_TEXT[code], status)
}

export function createDriveClient(deps: { fetch: DriveFetch; getToken: TokenSource }): {
  uploadBackup(file: UploadFile): Promise<DriveBackupFile>
  listBackups(): Promise<DriveBackupFile[]>
  downloadBackup(file: Pick<DriveBackupFile, 'id' | 'size'>): Promise<Uint8Array>
  deleteBackup(id: string): Promise<void>
  pruneBackups(keep?: number): Promise<string[]>
} {
  async function request(
    method: string,
    url: string,
    headers: Record<string, string> = {},
    body?: Uint8Array | string,
  ): Promise<DriveResponse> {
    // Token stays local to this call. A 401 refreshes once, then the same call is retried.
    const token = await deps.getToken({ forceRefresh: false })
    let response = await call(url, method, headers, body, token)
    if (response.status !== 401) return response
    const refreshed = await deps.getToken({ forceRefresh: true })
    response = await call(url, method, headers, body, refreshed)
    if (response.status === 401) throw driveFail('auth-required', 401)
    return response
  }

  async function call(
    url: string,
    method: string,
    headers: Record<string, string>,
    body: Uint8Array | string | undefined,
    token: string,
  ): Promise<DriveResponse> {
    const init: { method: string; headers: Record<string, string>; body?: Uint8Array | string } = {
      method,
      headers: { ...headers, Authorization: `Bearer ${token}` },
    }
    if (body !== undefined) init.body = body
    try {
      return await deps.fetch(url, init)
    } catch (error) {
      if (error instanceof DriveError) throw error
      throw driveFail('offline')
    }
  }

  async function requestOk(
    method: string,
    url: string,
    headers: Record<string, string> = {},
    body?: Uint8Array | string,
  ): Promise<DriveResponse> {
    const response = await request(method, url, headers, body)
    if (!response.ok) throw await toDriveError(response)
    return response
  }

  async function uploadBackup(file: UploadFile): Promise<DriveBackupFile> {
    if (file.bytes.length > MAX_BACKUP_FILE_BYTES) throw driveFail('too-large')
    const started = await requestOk(
      'POST',
      withQuery(UPLOAD_URL, {
        uploadType: 'resumable',
        fields: FILE_FIELDS,
      }),
      {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'application/octet-stream',
        'X-Upload-Content-Length': String(file.bytes.length),
      },
      JSON.stringify({
        name: file.name,
        parents: ['appDataFolder'],
        mimeType: 'application/octet-stream',
        appProperties: {
          finpal: '1',
          encrypted: file.encrypted ? 'yes' : 'no',
          schemaVersion: String(file.schemaVersion),
        },
      }),
    )
    const location = sessionUri(started)
    const uploaded = await requestOk(
      'PUT',
      location,
      {
        // The HTTP stack sets Content-Length from the body.
        'Content-Type': 'application/octet-stream',
      },
      file.bytes,
    )
    return requiredFile(await readJson(uploaded), uploaded.status)
  }

  async function listBackups(): Promise<DriveBackupFile[]> {
    const files: DriveBackupFile[] = []
    let pageToken: string | undefined
    for (let page = 0; page < PAGE_CAP; page++) {
      const params: Record<string, string> = {
        spaces: 'appDataFolder',
        orderBy: 'createdTime desc',
        pageSize: '100',
        fields: LIST_FIELDS,
        q: LIST_QUERY,
      }
      if (pageToken) params.pageToken = pageToken
      const response = await requestOk('GET', withQuery(FILES_URL, params))
      const listed = parsePage(await readJson(response), response.status)
      files.push(...listed.files)
      pageToken = listed.nextPageToken
      if (!pageToken) break
    }
    files.sort(byNewest)
    return files
  }

  async function downloadBackup(file: Pick<DriveBackupFile, 'id' | 'size'>): Promise<Uint8Array> {
    if (file.size > MAX_BACKUP_FILE_BYTES) throw driveFail('too-large')
    const response = await requestOk(
      'GET',
      withQuery(`${FILES_URL}/${encodeURIComponent(file.id)}`, { alt: 'media' }),
    )
    const bytes = await readBytes(response)
    if (bytes.length > MAX_BACKUP_FILE_BYTES) throw driveFail('too-large')
    return bytes
  }

  async function deleteBackup(id: string): Promise<void> {
    const response = await request('DELETE', `${FILES_URL}/${encodeURIComponent(id)}`)
    if (response.status === 404 || response.ok) return
    throw await toDriveError(response)
  }

  /** Delete every Finpal backup after the newest `keep`. Failed deletes are skipped. */
  async function pruneBackups(keep = DRIVE_BACKUP_KEEP): Promise<string[]> {
    const files = await listBackups()
    const deleted: string[] = []
    for (const file of files.slice(Math.max(0, keep))) {
      try {
        await deleteBackup(file.id)
        deleted.push(file.id)
      } catch {
        // One failure should not leave the older copies in place.
      }
    }
    return deleted
  }

  return { uploadBackup, listBackups, downloadBackup, deleteBackup, pruneBackups }
}

function withQuery(url: string, params: Record<string, string>): string {
  return `${url}?${new URLSearchParams(params)}`
}

function header(response: DriveResponse, name: string): string | null {
  return response.headers.get(name) ?? response.headers.get(name.toLowerCase())
}

/** Resumable session URIs are only followed on Google's host. */
function sessionUri(response: DriveResponse): string {
  const location = header(response, 'Location')
  if (!location || !location.startsWith(GOOGLE_API)) throw driveFail('server', response.status)
  try {
    const url = new URL(location)
    if (url.protocol === 'https:' && url.hostname === 'www.googleapis.com') return location
  } catch {
    // Not a URL we can send the backup to.
  }
  throw driveFail('server', response.status)
}

async function readJson(response: DriveResponse): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    throw driveFail('server', response.status)
  }
}

async function readBytes(response: DriveResponse): Promise<Uint8Array> {
  try {
    return new Uint8Array(await response.arrayBuffer())
  } catch {
    throw driveFail('server', response.status)
  }
}

async function toDriveError(response: DriveResponse): Promise<DriveError> {
  const details = await errorDetails(response)
  return driveFail(codeFor(response.status, details.reason, details.status), response.status)
}

async function errorDetails(
  response: DriveResponse,
): Promise<{ reason?: string; status?: string }> {
  let body: unknown
  try {
    body = await response.json()
  } catch {
    return {}
  }
  if (!body || typeof body !== 'object') return {}
  const error = (body as { error?: unknown }).error
  if (!error || typeof error !== 'object' || Array.isArray(error)) return {}
  const record = error as { status?: unknown; errors?: unknown }
  const status = typeof record.status === 'string' ? record.status : undefined
  const first = Array.isArray(record.errors) ? record.errors[0] : undefined
  const reason =
    first &&
    typeof first === 'object' &&
    !Array.isArray(first) &&
    typeof (first as { reason?: unknown }).reason === 'string'
      ? (first as { reason: string }).reason
      : undefined
  return { reason, status }
}

function hasReason(
  reason: string | undefined,
  status: string | undefined,
  reasons: Set<string>,
): boolean {
  return (
    (reason !== undefined && reasons.has(reason)) || (status !== undefined && reasons.has(status))
  )
}

function codeFor(httpStatus: number, reason?: string, statusText?: string): DriveErrorCode {
  if (httpStatus === 401) return 'auth-required'
  if (httpStatus === 404) return 'not-found'
  if (httpStatus === 429) return 'rate-limited'
  if (httpStatus === 403) {
    if (hasReason(reason, statusText, SCOPE_REASONS)) return 'insufficient-scope'
    if (hasReason(reason, statusText, STORAGE_REASONS)) return 'storage-full'
    if (hasReason(reason, statusText, RATE_REASONS)) return 'rate-limited'
  }
  return 'server'
}

function isBackupName(name: string): boolean {
  return name.startsWith(BACKUP_PREFIX) && name.endsWith(BACKUP_SUFFIX)
}

function sizeOf(value: unknown): number {
  if (typeof value !== 'string' && typeof value !== 'number') return 0
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) return 0
  return Math.trunc(parsed)
}

function encryptedOf(value: unknown): boolean | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const encrypted = (value as Record<string, unknown>).encrypted
  if (encrypted === 'yes') return true
  if (encrypted === 'no') return false
  return null
}

function readFile(value: unknown): DriveBackupFile | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (
    typeof record.id !== 'string' ||
    typeof record.name !== 'string' ||
    typeof record.createdTime !== 'string'
  ) {
    return null
  }
  return {
    id: record.id,
    name: record.name,
    createdTime: record.createdTime,
    size: sizeOf(record.size),
    encrypted: encryptedOf(record.appProperties),
  }
}

function requiredFile(value: unknown, status: number): DriveBackupFile {
  const file = readFile(value)
  if (!file) throw driveFail('server', status)
  return file
}

function parsePage(
  value: unknown,
  status: number,
): { files: DriveBackupFile[]; nextPageToken?: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw driveFail('server', status)
  const page = value as Record<string, unknown>
  const rawFiles = page.files === undefined ? [] : page.files
  if (!Array.isArray(rawFiles)) throw driveFail('server', status)
  if (page.nextPageToken !== undefined && typeof page.nextPageToken !== 'string')
    throw driveFail('server', status)
  const files: DriveBackupFile[] = []
  for (const item of rawFiles) {
    const file = listedFile(item, status)
    if (file) files.push(file)
  }
  const nextPageToken =
    typeof page.nextPageToken === 'string' && page.nextPageToken ? page.nextPageToken : undefined
  return { files, nextPageToken }
}

function listedFile(value: unknown, status: number): DriveBackupFile | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw driveFail('server', status)
  const name = (value as Record<string, unknown>).name
  if (typeof name !== 'string') throw driveFail('server', status)
  if (!isBackupName(name)) return null
  const file = readFile(value)
  if (!file) throw driveFail('server', status)
  return file
}

function byNewest(a: DriveBackupFile, b: DriveBackupFile): number {
  const aTime = Date.parse(a.createdTime)
  const bTime = Date.parse(b.createdTime)
  if (Number.isFinite(aTime) && Number.isFinite(bTime)) return aTime === bTime ? 0 : bTime - aTime
  if (a.createdTime === b.createdTime) return 0
  return a.createdTime < b.createdTime ? 1 : -1
}
