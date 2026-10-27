import { describe, expect, it } from 'vitest'
import {
  matchableIdentities,
  survivorAccountId,
  tombstoneIdentities,
  type AccountLinkRow,
} from './accountLink'

function row(id: string, patch: Partial<AccountLinkRow> = {}): AccountLinkRow {
  return {
    id,
    name: id,
    type: 'bank',
    institution: null,
    last4: null,
    icon_key: null,
    emoji: null,
    archived_at: null,
    merged_into_id: null,
    ...patch,
  }
}

describe('survivorAccountId', () => {
  const rows = [
    row('salary'),
    row('hdfc', { archived_at: '2026-10-01', merged_into_id: 'salary' }),
    row('old', { archived_at: '2026-10-01', merged_into_id: 'hdfc' }),
    row('gone', { archived_at: '2026-10-01' }),
    row('loop-a', { archived_at: '2026-10-01', merged_into_id: 'loop-b' }),
    row('loop-b', { archived_at: '2026-10-01', merged_into_id: 'loop-a' }),
  ]

  it('keeps a visible account', () => {
    expect(survivorAccountId('salary', rows)).toBe('salary')
  })

  it('follows a merge, including a chain', () => {
    expect(survivorAccountId('hdfc', rows)).toBe('salary')
    expect(survivorAccountId('old', rows)).toBe('salary')
  })

  it('returns null for a deleted account, a loop, or an unknown id', () => {
    expect(survivorAccountId('gone', rows)).toBeNull()
    expect(survivorAccountId('loop-a', rows)).toBeNull()
    expect(survivorAccountId('missing', rows)).toBeNull()
  })
})

describe('matchable and tombstone identities', () => {
  const rows = [
    row('salary', { last4: '2222', icon_key: 'sbi' }),
    row('hdfc', {
      last4: '1111',
      icon_key: 'hdfc',
      archived_at: '2026-10-01',
      merged_into_id: 'salary',
    }),
    row('gone', { last4: '3333', icon_key: 'axis', archived_at: '2026-10-01' }),
  ]

  it('matches a merged account under its own id and omits a deleted one', () => {
    expect(matchableIdentities(rows).map((account) => account.id)).toEqual(['salary', 'hdfc'])
    expect(tombstoneIdentities(rows).map((account) => account.id)).toEqual(['gone'])
  })

  it('treats a merged account as deleted once its keeper is gone', () => {
    const deletedKeeper = rows.map((account) =>
      account.id === 'salary'
        ? { ...account, archived_at: '2026-10-02', merged_into_id: null }
        : account,
    )
    expect(matchableIdentities(deletedKeeper)).toEqual([])
    expect(
      tombstoneIdentities(deletedKeeper)
        .map((account) => account.id)
        .sort(),
    ).toEqual(['gone', 'hdfc', 'salary'])
  })
})
