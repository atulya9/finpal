import { BackupError, MIN_PASSPHRASE_LENGTH, PRE_RELEASE_BACKUP_MESSAGE } from './format'

export const MAX_BACKUP_FILE_BYTES = 100 * 1024 * 1024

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

export function passphraseValidationMessage(passphrase: string, confirmation: string): string | null {
  const normalized = passphrase.normalize('NFKC')
  if (!normalized.trim() || Array.from(normalized).length < MIN_PASSPHRASE_LENGTH) {
    return WEAK_PASSPHRASE
  }
  return passphrase === confirmation ? null : 'The passphrases do not match.'
}

export function backupErrorMessage(error: unknown): string {
  if (!(error instanceof BackupError)) return "Finpal couldn't complete this step. Please try again."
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

export function formatBackupDate(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Unknown date'
    : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatBackupDateRange(firstDate: string | null, lastDate: string | null): string {
  if (!firstDate || !lastDate) return 'No transactions'
  const first = formatBackupDate(firstDate)
  const last = formatBackupDate(lastDate)
  return first === last ? first : `${first} – ${last}`
}
