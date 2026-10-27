import { DriveError } from './drive'

export type AutoBackupFrequency = 'off' | 'daily' | 'weekly'
export type BackupLocation = 'drive' | 'local'
/** A folder the user picked once (Android SAF tree URI). Not secret. */
export type BackupFolder = { uri: string; name: string }
export type AutoBackupErrorCode =
  'sign-in' | 'offline' | 'storage-full' | 'no-passphrase' | 'folder' | 'failed'
/** Backup settings and status for this device. Never holds the passphrase. */
export type AutoBackupState = {
  location: BackupLocation
  localFolder: BackupFolder | null
  /** Applies to every backup. When on, the passphrase lives only in secure storage. */
  encrypt: boolean
  frequency: AutoBackupFrequency
  lastSuccessAt: string | null
  lastAttemptAt: string | null
  lastError: AutoBackupErrorCode | null
  turnedOffByRestore: boolean
}

export const DEFAULT_AUTO_BACKUP_STATE: AutoBackupState = {
  location: 'drive',
  localFolder: null,
  encrypt: false,
  frequency: 'off',
  lastSuccessAt: null,
  lastAttemptAt: null,
  lastError: null,
  turnedOffByRestore: false,
}

const DAY_MS = 24 * 60 * 60 * 1000
const RETRY_MS = 30 * 60 * 1000

function isoTime(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const match =
    /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(
      value,
    )
  if (!match || !Number.isFinite(Date.parse(value))) return null
  const day = new Date(`${match[1]}T00:00:00.000Z`)
  return day.toISOString().slice(0, 10) === match[1] ? value : null
}

function backupFolder(value: unknown): BackupFolder | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const { uri, name } = value as Record<string, unknown>
  if (typeof uri !== 'string' || uri.length === 0 || uri.length > 2048) return null
  if (typeof name !== 'string' || name.length > 256) return null
  return { uri, name }
}

const ERROR_CODES: readonly AutoBackupErrorCode[] = [
  'sign-in',
  'offline',
  'storage-full',
  'no-passphrase',
  'folder',
  'failed',
]

export function parseAutoBackupState(raw: unknown): AutoBackupState {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
      return { ...DEFAULT_AUTO_BACKUP_STATE }
    const value = raw as Record<string, unknown>
    const frequency = value.frequency
    const error = value.lastError
    return {
      location: value.location === 'local' ? 'local' : 'drive',
      localFolder: backupFolder(value.localFolder),
      // Records from before the encryption switch had always-encrypted schedules.
      encrypt:
        value.encrypt === true ||
        (!('encrypt' in value) && (frequency === 'daily' || frequency === 'weekly')),
      frequency: frequency === 'daily' || frequency === 'weekly' ? frequency : 'off',
      lastSuccessAt: isoTime(value.lastSuccessAt),
      lastAttemptAt: isoTime(value.lastAttemptAt),
      lastError: ERROR_CODES.includes(error as AutoBackupErrorCode)
        ? (error as AutoBackupErrorCode)
        : null,
      turnedOffByRestore: value.turnedOffByRestore === true,
    }
  } catch {
    return { ...DEFAULT_AUTO_BACKUP_STATE }
  }
}

export function autoBackupIntervalMs(frequency: AutoBackupFrequency): number {
  return frequency === 'off' ? Infinity : frequency === 'daily' ? DAY_MS : 7 * DAY_MS
}

export function backgroundMinimumIntervalMinutes(frequency: AutoBackupFrequency): number | null {
  return frequency === 'off' ? null : autoBackupIntervalMs(frequency) / 60_000
}

export function isAutoBackupDue(state: AutoBackupState, now: Date): boolean {
  if (state.frequency === 'off') return false
  if (state.lastSuccessAt === null) return true
  const elapsed = now.getTime() - Date.parse(state.lastSuccessAt)
  const interval = autoBackupIntervalMs(state.frequency)
  return elapsed < 0 || elapsed >= interval - interval / 12
}

export type AutoBackupTrigger = 'background' | 'foreground' | 'manual'

export function shouldAttempt(
  state: AutoBackupState,
  now: Date,
  trigger: AutoBackupTrigger,
): boolean {
  // Back up now works whatever the schedule.
  if (trigger === 'manual') return true
  if (state.frequency === 'off') return false
  if (!isAutoBackupDue(state, now)) return false
  if (state.lastError !== null && state.lastAttemptAt !== null) {
    const attempt = Date.parse(state.lastAttemptAt)
    const failed = state.lastSuccessAt === null || attempt > Date.parse(state.lastSuccessAt)
    if (failed && now.getTime() - attempt < RETRY_MS) return false
  }
  return true
}

export class MissingPassphraseError extends Error {
  constructor() {
    super('No saved backup passphrase.')
    this.name = 'MissingPassphraseError'
  }
}

/** Thrown by the backup step when scheduled backups were turned off before the upload started. */
export class AutoBackupCancelledError extends Error {
  constructor() {
    super('Scheduled backups were turned off.')
    this.name = 'AutoBackupCancelledError'
  }
}

/** The backup folder is missing, no longer writable, or was never chosen. */
export class BackupFolderError extends Error {
  constructor() {
    super('The backup folder is not available.')
    this.name = 'BackupFolderError'
  }
}

export function autoBackupErrorCode(error: unknown): AutoBackupErrorCode {
  if (error instanceof MissingPassphraseError) return 'no-passphrase'
  if (error instanceof BackupFolderError) return 'folder'
  if (error instanceof DriveError) {
    switch (error.code) {
      case 'auth-required':
      case 'insufficient-scope':
      case 'play-services':
        return 'sign-in'
      case 'offline':
        return 'offline'
      case 'storage-full':
        return 'storage-full'
    }
  }
  return 'failed'
}

export function autoBackupErrorMessage(code: AutoBackupErrorCode): string {
  switch (code) {
    case 'sign-in':
      return "Couldn't back up: sign in to Google Drive again"
    case 'offline':
      return "Couldn't back up: no internet"
    case 'storage-full':
      return "Couldn't back up: Drive is full"
    case 'no-passphrase':
      return "Couldn't back up: set your backup passphrase again"
    case 'folder':
      return "Couldn't back up: choose your backup folder again"
    case 'failed':
      return "Couldn't back up. Finpal will try again."
  }
}

export type BackupLock = {
  run<T>(fn: () => Promise<T>): Promise<{ ran: true; value: T } | { ran: false }>
  isHeld(): boolean
}

export function createBackupLock(): BackupLock {
  let held = false
  return {
    isHeld: () => held,
    async run(fn) {
      if (held) return { ran: false }
      held = true
      try {
        return { ran: true, value: await fn() }
      } finally {
        held = false
      }
    },
  }
}

export const backupLock = createBackupLock()

export type AutoBackupDeps = {
  loadState(): Promise<AutoBackupState>
  saveState(patch: Partial<AutoBackupState>): Promise<void>
  readPassphrase(): Promise<string | null>
  isRestoring(): boolean
  isMigrating(): boolean
  trackDbWork<T>(fn: () => Promise<T>): Promise<T>
  /**
   * Write one backup to `state.location`, encrypted when `passphrase` is set. Wrap only the ledger
   * snapshot in `trackDbWork`, not the upload, so a restore isn't blocked by a slow network.
   */
  backup(
    passphrase: string | undefined,
    state: AutoBackupState,
    trackDbWork: <T>(fn: () => Promise<T>) => Promise<T>,
  ): Promise<void>
  lock: BackupLock
  now(): Date
}

export type AutoBackupResult =
  | { outcome: 'skipped'; reason: 'off' | 'not-due' | 'busy' | 'locked' }
  | { outcome: 'success'; at: string }
  | { outcome: 'failed'; code: AutoBackupErrorCode }

export async function runAutoBackup(
  deps: AutoBackupDeps,
  options: { trigger: AutoBackupTrigger; now?: Date },
): Promise<AutoBackupResult> {
  async function save(patch: Partial<AutoBackupState>) {
    try {
      await deps.saveState(patch)
    } catch {
      // A status write must not fail the backup job.
    }
  }
  const busy = () => deps.isRestoring() || deps.isMigrating()
  try {
    const scheduled = options.trigger !== 'manual'
    const initial = await deps.loadState()
    if (scheduled && initial.frequency === 'off') return { outcome: 'skipped', reason: 'off' }
    if (busy()) return { outcome: 'skipped', reason: 'busy' }
    const now = options.now ?? deps.now()
    if (!shouldAttempt(initial, now, options.trigger))
      return { outcome: 'skipped', reason: 'not-due' }
    const result = await deps.lock.run<AutoBackupResult>(async () => {
      if (busy()) return { outcome: 'skipped', reason: 'busy' }
      // Settings change only under this lock, so this read holds for the whole run.
      const state = await deps.loadState()
      if (scheduled && state.frequency === 'off') return { outcome: 'skipped', reason: 'off' }
      await save({ lastAttemptAt: now.toISOString() })
      try {
        const passphrase = state.encrypt ? await deps.readPassphrase() : null
        if (busy()) return { outcome: 'skipped', reason: 'busy' }
        if (state.encrypt && !passphrase) throw new MissingPassphraseError()
        await deps.backup(passphrase ?? undefined, state, (fn) => deps.trackDbWork(fn))
        if (deps.isRestoring()) return { outcome: 'skipped', reason: 'busy' }
        const at = deps.now().toISOString()
        await save({ lastSuccessAt: at, lastError: null })
        return { outcome: 'success', at }
      } catch (error) {
        if (deps.isRestoring()) return { outcome: 'skipped', reason: 'busy' }
        if (error instanceof AutoBackupCancelledError) return { outcome: 'skipped', reason: 'off' }
        const code = autoBackupErrorCode(error)
        // Back up now reports its failure on screen; only unattended failures need a lasting status.
        if (scheduled) await save({ lastError: code })
        return { outcome: 'failed', code }
      }
    })
    return result.ran ? result.value : { outcome: 'skipped', reason: 'locked' }
  } catch (error) {
    if (deps.isRestoring()) return { outcome: 'skipped', reason: 'busy' }
    const code = autoBackupErrorCode(error)
    if (options.trigger !== 'manual') await save({ lastError: code })
    return { outcome: 'failed', code }
  }
}
