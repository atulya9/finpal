import { describe, expect, it } from 'vitest'
import { DriveError, type DriveErrorCode } from './drive'
import { BackupError, MIN_PASSPHRASE_LENGTH } from './format'
import {
  BACKUP_TABLE_LABELS,
  backupErrorMessage,
  driveErrorMessage,
  formatBackupDate,
  formatBackupDateRange,
  formatBackupDateTime,
  formatBackupSize,
  passphraseValidationMessage,
} from './messages'

describe('export passphrase validation', () => {
  it.each(['', 'short', ' '.repeat(20), 'a'.repeat(MIN_PASSPHRASE_LENGTH - 1), '😀'.repeat(4)])(
    'rejects a weak passphrase',
    (passphrase) => {
      expect(passphraseValidationMessage(passphrase, passphrase)).toBe(
        `Use a passphrase with at least ${MIN_PASSPHRASE_LENGTH} characters.`,
      )
    },
  )

  it('requires matching confirmation without trimming meaningful spaces', () => {
    expect(passphraseValidationMessage(' abcdef ', 'abcdef')).toBe('The passphrases do not match.')
    expect(passphraseValidationMessage(' abcdef ', ' abcdef ')).toBeNull()
    expect(
      passphraseValidationMessage(
        'a'.repeat(MIN_PASSPHRASE_LENGTH),
        'a'.repeat(MIN_PASSPHRASE_LENGTH),
      ),
    ).toBeNull()
  })

  it('uses the container’s normalized Unicode character count', () => {
    const decomposed = 'é'.repeat(4).normalize('NFD')
    expect(passphraseValidationMessage(decomposed, decomposed)).not.toBeNull()
    expect(
      passphraseValidationMessage(
        '😀'.repeat(MIN_PASSPHRASE_LENGTH),
        '😀'.repeat(MIN_PASSPHRASE_LENGTH),
      ),
    ).toBeNull()
    expect(passphraseValidationMessage('ｐａｓｓｗｏｒｄ', 'ｐａｓｓｗｏｒｄ')).toBeNull()
  })
})

describe('backup errors', () => {
  it.each([
    ['not-a-backup', 'This file is not a valid Finpal backup. Choose a Finpal backup file.'],
    ['unsupported-format', "This backup format isn't supported. Update Finpal, then try again."],
    [
      'newer-schema',
      'This backup is from a newer version of Finpal. Update the app, then try again.',
    ],
    ['pre-release', "This backup is from a pre-release build of Finpal and can't be restored."],
    ['passphrase-required', 'Enter the passphrase for this backup.'],
    [
      'wrong-passphrase-or-corrupt',
      'The passphrase is incorrect or the backup is damaged. Check the passphrase or try another backup.',
    ],
    ['weak-passphrase', `Use a passphrase with at least ${MIN_PASSPHRASE_LENGTH} characters.`],
  ] as const)('explains %s in plain words', (code, message) => {
    expect(backupErrorMessage(new BackupError(code, 'internal details'))).toBe(message)
  })

  it('shows a failed upgrade in the words the schema check produced', () => {
    const message = 'Finpal could not upgrade its database.'
    expect(backupErrorMessage(new BackupError('migration-failed', message))).toBe(message)
  })

  it('does not expose native error details or unknown values', () => {
    for (const error of [new Error('private file path'), null, 'secret']) {
      expect(backupErrorMessage(error)).toBe(
        "Finpal couldn't complete this step. Please try again.",
      )
    }
  })
})

describe('backup preview dates', () => {
  const first = new Date(2026, 0, 2, 12).toISOString()
  const last = new Date(2026, 9, 19, 12).toISOString()

  it('formats backup dates and transaction ranges', () => {
    expect(formatBackupDate(first)).toBe('2 Jan 2026')
    expect(formatBackupDateRange(first, last)).toBe('2 Jan 2026 – 19 Oct 2026')
    expect(formatBackupDateRange(first, first)).toBe('2 Jan 2026')
  })

  it('handles an empty ledger and invalid dates', () => {
    expect(formatBackupDateRange(null, null)).toBe('No transactions')
    expect(formatBackupDateRange(first, null)).toBe('No transactions')
    expect(formatBackupDate('invalid')).toBe('Unknown date')
  })
})

describe('drive backup date and time', () => {
  const afternoon = new Date(2026, 9, 20, 15, 15).toISOString()
  const morning = new Date(2026, 9, 20, 3, 5).toISOString()

  it('formats the backup date and time', () => {
    expect(formatBackupDateTime(afternoon)).toBe('20 Oct 2026, 3:15 pm')
    expect(formatBackupDateTime(morning)).toBe('20 Oct 2026, 3:05 am')
  })

  it('uses unknown date for invalid values', () => {
    expect(formatBackupDateTime('invalid')).toBe('Unknown date')
    expect(formatBackupDateTime('')).toBe('Unknown date')
  })
})

describe('drive errors', () => {
  it.each([
    ['auth-required', 'Your Google sign-in expired. Connect Google Drive again.'],
    [
      'insufficient-scope',
      'Finpal needs permission to use its Google Drive folder. Connect Google Drive again and allow access.',
    ],
    ['storage-full', 'Your Google Drive is full. Free up space, then try again.'],
    ['rate-limited', 'Google Drive is busy right now. Wait a minute, then try again.'],
    ['offline', "You're offline. Check your internet connection, then try again."],
    ['not-found', 'That backup is no longer in Google Drive. Refresh the list and try again.'],
    ['too-large', 'This backup is larger than the 100 MB limit for Finpal backups.'],
    ['play-services', 'Google Drive backup needs Google Play services on this phone.'],
    ['server', "Google Drive couldn't complete this step. Please try again."],
  ] as const satisfies ReadonlyArray<readonly [DriveErrorCode, string]>)(
    'explains %s',
    (code, message) => {
      expect(driveErrorMessage(new DriveError(code, 'ya29.secret internal'))).toBe(message)
    },
  )

  it('delegates backup errors and hides anything else', () => {
    expect(driveErrorMessage(new BackupError('passphrase-required', 'internal'))).toBe(
      'Enter the passphrase for this backup.',
    )
    expect(driveErrorMessage(new Error('ya29.secret-token'))).toBe(
      "Finpal couldn't complete this step. Please try again.",
    )
    expect(driveErrorMessage({ code: 'offline' })).toBe(
      "Finpal couldn't complete this step. Please try again.",
    )
  })
})

describe('backup size', () => {
  const mb = 1024 * 1024

  it('rounds kilobytes and shows megabytes to one decimal', () => {
    expect(formatBackupSize(0)).toBe('0 KB')
    expect(formatBackupSize(512)).toBe('1 KB')
    expect(formatBackupSize(512 * 1024)).toBe('512 KB')
    expect(formatBackupSize(1536)).toBe('2 KB')
    expect(formatBackupSize(mb)).toBe('1.0 MB')
    expect(formatBackupSize(Math.round(3.4 * mb))).toBe('3.4 MB')
  })
})

it('labels retained source events as bank texts in the preview', () => {
  expect(BACKUP_TABLE_LABELS).toEqual({
    transactions: 'Transactions',
    accounts: 'Accounts',
    categories: 'Categories',
    budgets: 'Budgets',
    labels: 'Labels',
    sms_events: 'Bank texts',
  })
})
