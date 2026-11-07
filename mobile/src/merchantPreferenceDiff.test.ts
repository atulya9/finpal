import { describe, expect, it } from 'vitest'
import {
  changedFields,
  defaultRememberSelection,
  differsFromPreference,
  pastCountText,
  rememberFieldsText,
  rememberOffer,
  rememberSubject,
  unnamedGroup,
} from './merchantPreferenceDiff'
import type { MerchantPreferenceStatus } from './db/merchantPreferences'

const preference: NonNullable<MerchantPreferenceStatus['preference']> = {
  name: 'Lunch',
  category: 'food',
  labels: ['work', 'reimbursable'],
  kind: 'spend',
  ignored: false,
  fields: ['name', 'category', 'labels', 'kind', 'ignored'],
}
const current = { ...preference, name: 'Lunch', category: 'food' }

describe('differsFromPreference', () => {
  it('differs when no preference exists, including for an empty selection', () => {
    expect(differsFromPreference(null, current)).toBe(true)
    expect(differsFromPreference(null, { ...current, name: '', category: '', labels: [] })).toBe(
      true,
    )
  })

  it('matches unchanged fields, trimmed names and case-insensitive unordered labels', () => {
    expect(differsFromPreference(preference, current)).toBe(false)
    expect(
      differsFromPreference(
        { ...preference, name: ' Lunch ' },
        { ...current, name: '  Lunch  ', labels: ['REIMBURSABLE', 'Work'] },
      ),
    ).toBe(false)
    expect(
      differsFromPreference(preference, { ...current, labels: ['work', 'WORK', 'reimbursable'] }),
    ).toBe(false)
    expect(current.labels).toEqual(['work', 'reimbursable'])
  })

  it('treats empty names and categories as null', () => {
    expect(
      differsFromPreference(
        { ...preference, name: null, category: null },
        { ...current, name: '  ', category: '' },
      ),
    ).toBe(false)
    expect(
      differsFromPreference(
        { ...preference, name: '', category: '' },
        { ...current, name: '', category: '' },
      ),
    ).toBe(false)
  })

  it.each([
    { name: 'Dinner' },
    { name: 'lunch' },
    { category: 'shopping' },
    { category: '' },
    { labels: ['work'] },
    { labels: [] },
    { labels: ['work', 'personal'] },
    { kind: 'income' as const },
    { kind: 'transfer' as const },
    { ignored: true },
  ])('detects a changed field: %j', (change) => {
    expect(differsFromPreference(preference, { ...current, ...change })).toBe(true)
  })
})

describe('partial preferences', () => {
  const categoryOnly = { ...preference, fields: ['category' as const] }

  it('differs when a field is not remembered, even with the same value', () => {
    expect(differsFromPreference(categoryOnly, current)).toBe(true)
  })

  it('offers only fields changed this visit that are not already remembered with that value', () => {
    const opened = { ...current, category: 'shopping', name: 'Old' }
    expect(changedFields(opened, current)).toEqual(['name', 'category'])
    expect(rememberOffer(categoryOnly, opened, current)).toEqual(['name'])
    expect(rememberOffer(null, opened, current)).toEqual(['name', 'category'])
    expect(rememberOffer(preference, opened, current)).toEqual([])
  })

  it('preselects remembered fields plus the offer, in display order', () => {
    expect(defaultRememberSelection(categoryOnly, ['ignored', 'name'])).toEqual([
      'name',
      'category',
      'ignored',
    ])
    expect(defaultRememberSelection(null, [])).toEqual([])
  })

  it('names fields for the bar', () => {
    expect(rememberFieldsText(['name', 'category', 'kind'])).toBe('Name, category, type')
  })
})

describe('pastCountText', () => {
  it('pluralises', () => {
    expect(pastCountText(1)).toBe('1 past transaction')
    expect(pastCountText(12)).toBe('12 past transactions')
  })
})

describe('rememberSubject', () => {
  it('keeps the named-merchant wording', () => {
    expect(rememberSubject({ merchantKey: 'raw:ZOMATO' }, 'Zomato')).toEqual({
      plural: 'Zomato texts',
      one: 'Zomato text',
      group: 'Zomato',
    })
  })

  it('describes an unnamed bank, account and direction', () => {
    expect(rememberSubject({ merchantKey: 'unnamed:HDFC:1234:credit' }, 'x')).toEqual({
      plural: 'unnamed HDFC x1234 credits',
      one: 'unnamed HDFC x1234 credit',
      group: 'unnamed HDFC x1234 credits',
    })
    expect(rememberSubject({ merchantKey: 'unnamed:ICICIBK:-:debit' }, 'x').plural).toBe(
      'unnamed ICICI debits',
    )
  })

  it('does not treat other keys as unnamed groups', () => {
    expect(unnamedGroup('raw:UNNAMED:HDFC:1:debit')).toBeNull()
    expect(unnamedGroup('unnamed:HDFC:1234:sideways')).toBeNull()
  })
})
