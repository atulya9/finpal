import { describe, expect, it } from 'vitest'
import { BackupError, MIN_PASSPHRASE_LENGTH } from './format'
import { BACKUP_TABLE_LABELS, backupErrorMessage, formatBackupDate, formatBackupDateRange, passphraseValidationMessage } from './messages'

describe('export passphrase validation', () => {
  it.each(['', 'short', ' '.repeat(20), 'a'.repeat(MIN_PASSPHRASE_LENGTH - 1), '😀'.repeat(4)])(
    'rejects a weak passphrase', (passphrase) => {
      expect(passphraseValidationMessage(passphrase, passphrase)).toBe(
        `Use a passphrase with at least ${MIN_PASSPHRASE_LENGTH} characters.`,
      )
    },
  )

  it('requires matching confirmation without trimming meaningful spaces', () => {
    expect(passphraseValidationMessage(' abcdef ', 'abcdef')).toBe('The passphrases do not match.')
    expect(passphraseValidationMessage(' abcdef ', ' abcdef ')).toBeNull()
    expect(passphraseValidationMessage('a'.repeat(MIN_PASSPHRASE_LENGTH), 'a'.repeat(MIN_PASSPHRASE_LENGTH))).toBeNull()
  })

  it('uses the container’s normalized Unicode character count', () => {
    const decomposed = 'é'.repeat(4).normalize('NFD')
    expect(passphraseValidationMessage(decomposed, decomposed)).not.toBeNull()
    expect(passphraseValidationMessage('😀'.repeat(MIN_PASSPHRASE_LENGTH), '😀'.repeat(MIN_PASSPHRASE_LENGTH))).toBeNull()
    expect(passphraseValidationMessage('ｐａｓｓｗｏｒｄ', 'ｐａｓｓｗｏｒｄ')).toBeNull()
  })
})

describe('backup errors', () => {
  it.each([
    ['not-a-backup', 'This file is not a valid Finpal backup. Choose a Finpal backup file.'],
    ['unsupported-format', "This backup format isn't supported. Update Finpal, then try again."],
    ['newer-schema', 'This backup is from a newer version of Finpal. Update the app, then try again.'],
    ['pre-release', "This backup is from a pre-release build of Finpal and can't be restored."],
    ['passphrase-required', 'Enter the passphrase for this backup.'],
    ['wrong-passphrase-or-corrupt', 'The passphrase is incorrect or the backup is damaged. Check the passphrase or try another backup.'],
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
      expect(backupErrorMessage(error)).toBe("Finpal couldn't complete this step. Please try again.")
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

it('labels retained source events as bank texts in the preview', () => {
  expect(BACKUP_TABLE_LABELS).toEqual({
    transactions: 'Transactions', accounts: 'Accounts', categories: 'Categories',
    budgets: 'Budgets', labels: 'Labels', sms_events: 'Bank texts',
  })
})
