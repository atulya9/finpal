import { DriveError } from './drive'
import { BackupError, MIN_PASSPHRASE_LENGTH, PRE_RELEASE_BACKUP_MESSAGE } from './format'

export { MAX_BACKUP_FILE_BYTES } from './format'

export const BACKUP_TABLE_LABELS = {
  transactions: 'Transactions',
  accounts: 'Accounts',
  categories: 'Categories',
  budgets: 'Budgets',
  labels: 'Labels',
  sms_events: 'Bank texts',
} as const

export type BackupPreview = {
  counts: Record<keyof typeof BACKUP_TABLE_LABELS, number>
  firstDate: string | null
  lastDate: string | null
}

const WEAK_PASSPHRASE = `Use a passphrase with at least ${MIN_PASSPHRASE_LENGTH} characters.`

export function passphraseValidationMessage(
  passphrase: string,
  confirmation: string,
): string | null {
  const normalized = passphrase.normalize('NFKC')
  if (!normalized.trim() || Array.from(normalized).length < MIN_PASSPHRASE_LENGTH) {
    return WEAK_PASSPHRASE
  }
  return passphrase === confirmation ? null : 'The passphrases do not match.'
}

export function backupErrorMessage(error: unknown): string {
  if (!(error instanceof BackupError))
    return "Finpal couldn't complete this step. Please try again."
  switch (error.code) {
    case 'not-a-backup':
      return 'This file is not a valid Finpal backup. Choose a Finpal backup file.'
    case 'unsupported-format':
      return "This backup format isn't supported. Update Finpal, then try again."
    case 'newer-schema':
      return 'This backup is from a newer version of Finpal. Update the app, then try again.'
    case 'pre-release':
      return PRE_RELEASE_BACKUP_MESSAGE
    case 'migration-failed':
      return error.message
    case 'passphrase-required':
      return 'Enter the passphrase for this backup.'
    case 'wrong-passphrase-or-corrupt':
      return 'The passphrase is incorrect or the backup is damaged. Check the passphrase or try another backup.'
    case 'weak-passphrase':
      return WEAK_PASSPHRASE
  }
}

export function driveErrorMessage(error: unknown): string {
  if (!(error instanceof DriveError)) return backupErrorMessage(error)
  switch (error.code) {
    case 'auth-required':
      return 'Your Google sign-in expired. Connect Google Drive again.'
    case 'insufficient-scope':
      return 'Finpal needs permission to use its Google Drive folder. Connect Google Drive again and allow access.'
    case 'storage-full':
      return 'Your Google Drive is full. Free up space, then try again.'
    case 'rate-limited':
      return 'Google Drive is busy right now. Wait a minute, then try again.'
    case 'offline':
      return "You're offline. Check your internet connection, then try again."
    case 'not-found':
      return 'That backup is no longer in Google Drive. Refresh the list and try again.'
    case 'too-large':
      return 'This backup is larger than the 100 MB limit for Finpal backups.'
    case 'server':
      return "Google Drive couldn't complete this step. Please try again."
    case 'play-services':
      return 'Google Drive backup needs Google Play services on this phone.'
  }
}

const KILOBYTE = 1024
const MEGABYTE = 1024 * 1024

export function formatBackupSize(bytes: number): string {
  const size = Number.isFinite(bytes) && bytes > 0 ? bytes : 0
  if (size < MEGABYTE) return `${Math.round(size / KILOBYTE)} KB`
  return `${(size / MEGABYTE).toFixed(1)} MB`
}

export function formatBackupDate(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Unknown date'
    : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Date and time, e.g. "20 Oct 2026, 3:15 pm". */
export function formatBackupDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unknown date'
  return date
    .toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .replaceAll('\u202f', ' ')
    .replaceAll('\u00a0', ' ')
}

export function formatBackupDateRange(firstDate: string | null, lastDate: string | null): string {
  if (!firstDate || !lastDate) return 'No transactions'
  const first = formatBackupDate(firstDate)
  const last = formatBackupDate(lastDate)
  return first === last ? first : `${first} – ${last}`
}
