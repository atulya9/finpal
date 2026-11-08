import { describe, expect, it } from 'vitest'
import type { Filter } from '../filter'
import type { ManualTransaction } from '../types'
import { computeTaxOverview, conceptListFor, taxYearFilter, type OverviewInput } from './overview'
import { DEFAULT_TAX_PROFILE, type TaxMapping, type TaxProfile } from './types'

const RUPEE = 100

function tx(id: string, over: Partial<ManualTransaction> = {}): ManualTransaction {
  return {
    id,
    amountPaise: 1000 * RUPEE,
    direction: 'debit',
    kind: 'spend',
    note: '',
    category: '',
    categoryId: null,
    categoryEmoji: null,
    labels: [],
    labelIds: [],
    accountId: null,
    accountName: '',
    accountInstitution: null,
    accountIconKey: null,
    accountLast4: null,
    accountType: null,
    counterpartyAccountId: null,
    counterpartyAccountName: '',
    counterpartyAccountInstitution: null,
    counterpartyAccountIconKey: null,
    counterpartyAccountLast4: null,
    counterpartyAccountType: null,
    ignored: false,
    confirmed: true,
    smsTexts: [],
    // Local noon, mid tax year 2026-27.
    createdAt: new Date(2026, 9, 15, 12).toISOString(),
    ...over,
  }
}

function at(year: number, month: number, day: number): string {
  return new Date(year, month - 1, day, 12).toISOString()
}

function label(id: string): Filter {
  return { version: 1, labelIds: [id] }
}

function mapping(conceptId: string, over: Partial<TaxMapping> = {}): TaxMapping {
  return {
    conceptId,
    taxYear: '2026-27',
    savedFilterId: null,
    manualAmountPaise: 0,
    manualNote: null,
    updatedAt: '2026-11-01T00:00:00.000Z',
    ...over,
  }
}

const FILTERS = [
  { id: 'f:80c', name: '80C', filter: label('l:80c') },
  { id: 'f:80d', name: 'Health', filter: label('l:80d') },
  { id: 'f:parents', name: 'Parents', filter: label('l:parents') },
  { id: 'f:salary', name: 'Salary', filter: label('l:salary') },
  { id: 'f:savings', name: 'Savings interest', filter: label('l:sb') },
  { id: 'f:fd', name: 'FD interest', filter: label('l:fd') },
  { id: 'f:home', name: 'Home loan', filter: label('l:home') },
]

function overview(
  over: Partial<Omit<OverviewInput, 'profile'>> & { profile?: Partial<TaxProfile> } = {},
) {
  return computeTaxOverview({
    taxYear: '2026-27',
    mappings: [],
    savedFilters: FILTERS,
    transactions: [],
    ...over,
    profile: { ...DEFAULT_TAX_PROFILE, regimeIntent: 'old', ...over.profile },
  })
}

function concept(result: ReturnType<typeof overview>, id: string) {
  const found = result.concepts.find((c) => c.conceptId === id)
  if (!found) throw new Error(`no concept ${id}`)
  return found
}

describe('concept totals', () => {
  it('sums rows matching the saved filter plus the manual amount', () => {
    const result = overview({
      mappings: [
        mapping('deduction.investments', {
          savedFilterId: 'f:80c',
          manualAmountPaise: 21_600 * RUPEE,
          manualNote: 'EPF via salary',
        }),
      ],
      transactions: [
        tx('ppf', { amountPaise: 50_000 * RUPEE, labelIds: ['l:80c'] }),
        tx('lic', { amountPaise: 12_000 * RUPEE, labelIds: ['l:80c', 'l:other'] }),
        tx('food', { amountPaise: 500 * RUPEE, labelIds: ['l:other'] }),
      ],
    })
    const investments = concept(result, 'deduction.investments')
    expect(investments).toMatchObject({
      status: 'mapped',
      savedFilterName: '80C',
      matchedPaise: 62_000 * RUPEE,
      manualPaise: 21_600 * RUPEE,
      manualNote: 'EPF via salary',
      totalPaise: 83_600 * RUPEE,
      transactionIds: ['ppf', 'lic'],
      needsReview: false,
    })
    expect(investments.cap).toMatchObject({
      regime: 'old',
      limit: { kind: 'amount', paise: 150_000 * RUPEE },
      usedPaise: 83_600 * RUPEE,
      remainingPaise: 66_400 * RUPEE,
      overPaise: 0,
      sharedWith: [],
    })
    expect(result.warnings).toEqual([])
  })

  it('lists every concept for the year in order, unmapped ones as not mapped', () => {
    const result = overview()
    expect(result.provisional).toBe(false)
    expect(result.concepts.map((c) => c.conceptId)).toEqual(
      conceptListFor('2026-27').concepts.map((c) => c.id),
    )
    expect(result.concepts.every((c) => c.status === 'not-mapped' && c.totalPaise === 0)).toBe(true)
  })

  it('uses the tax year window, not the saved filter date', () => {
    const lastMonth: Filter = { version: 1, labelIds: ['l:80c'], date: { preset: 'lastMonth' } }
    const result = overview({
      savedFilters: [{ id: 'f:80c', name: '80C', filter: lastMonth }],
      mappings: [mapping('deduction.investments', { savedFilterId: 'f:80c' })],
      transactions: [
        tx('before', { labelIds: ['l:80c'], createdAt: at(2026, 3, 31) }),
        tx('first', { labelIds: ['l:80c'], createdAt: new Date(2026, 3, 1).toISOString() }),
        tx('mid', { labelIds: ['l:80c'], createdAt: at(2026, 6, 10) }),
        tx('last', { labelIds: ['l:80c'], createdAt: new Date(2027, 2, 31, 23, 59).toISOString() }),
        tx('after', { labelIds: ['l:80c'], createdAt: new Date(2027, 3, 1).toISOString() }),
      ],
    })
    expect(concept(result, 'deduction.investments').transactionIds).toEqual([
      'first',
      'mid',
      'last',
    ])
    expect(taxYearFilter(lastMonth, '2026-27').date).toEqual({ preset: 'taxYear', year: '2026-27' })
  })

  it('ignores mappings for other tax years', () => {
    const result = overview({
      mappings: [mapping('deduction.investments', { taxYear: '2027-28', manualAmountPaise: 5 })],
    })
    expect(concept(result, 'deduction.investments').status).toBe('not-mapped')
  })

  it('never counts ignored or pending rows', () => {
    const result = overview({
      mappings: [mapping('deduction.investments', { savedFilterId: 'f:80c' })],
      transactions: [
        tx('ok', { labelIds: ['l:80c'] }),
        tx('ignored', { labelIds: ['l:80c'], ignored: true }),
        tx('pending', { labelIds: ['l:80c'], confirmed: false }),
        tx('ignored-transfer', { labelIds: ['l:80c'], ignored: true, kind: 'transfer' }),
      ],
    })
    expect(concept(result, 'deduction.investments').transactionIds).toEqual(['ok'])
    expect(result.warnings).toEqual([])
  })

  it('shows manual-only when there is a manual amount but no filter', () => {
    const result = overview({
      mappings: [mapping('deduction.donations', { manualAmountPaise: 2_000 * RUPEE })],
    })
    expect(concept(result, 'deduction.donations')).toMatchObject({
      status: 'manual-only',
      totalPaise: 2_000 * RUPEE,
      cap: { limit: { kind: 'varies' }, remainingPaise: null },
    })
  })

  it('treats a mapping whose saved filter is gone as not mapped, keeping the manual amount', () => {
    const result = overview({
      savedFilters: [],
      mappings: [
        mapping('deduction.investments', { savedFilterId: 'f:deleted' }),
        mapping('deduction.nps-extra', { savedFilterId: null, manualAmountPaise: 100 }),
      ],
      transactions: [tx('ppf', { labelIds: ['l:80c'] })],
    })
    expect(concept(result, 'deduction.investments')).toMatchObject({
      status: 'not-mapped',
      savedFilterId: null,
      totalPaise: 0,
    })
    expect(concept(result, 'deduction.nps-extra')).toMatchObject({
      status: 'manual-only',
      totalPaise: 100,
    })
  })
})

describe('transfer exclusion', () => {
  it('warns when a matching PPF or ELSS payment is a transfer, so it cannot drop out of 80C silently', () => {
    const result = overview({
      mappings: [mapping('deduction.investments', { savedFilterId: 'f:80c' })],
      transactions: [
        tx('lic', { amountPaise: 12_000 * RUPEE, labelIds: ['l:80c'] }),
        tx('ppf', {
          amountPaise: 50_000 * RUPEE,
          kind: 'transfer',
          labelIds: ['l:80c'],
          accountId: 'a:bank',
          counterpartyAccountId: 'a:ppf',
        }),
        tx('elss', { amountPaise: 25_000 * RUPEE, kind: 'transfer', labelIds: ['l:80c'] }),
      ],
    })
    const investments = concept(result, 'deduction.investments')
    expect(investments.totalPaise).toBe(12_000 * RUPEE)
    expect(investments.transfersExcluded).toEqual({
      transactionIds: ['ppf', 'elss'],
      paise: 75_000 * RUPEE,
    })
    expect(result.warnings).toEqual([
      {
        kind: 'transfer-excluded',
        conceptId: 'deduction.investments',
        transactionIds: ['ppf', 'elss'],
        paise: 75_000 * RUPEE,
      },
    ])
  })

  it('warns even when the saved filter asks for transfers only', () => {
    const result = overview({
      savedFilters: [{ id: 'f:sip', name: 'SIP', filter: { version: 1, kinds: ['transfer'] } }],
      mappings: [mapping('deduction.investments', { savedFilterId: 'f:sip' })],
      transactions: [tx('sip', { kind: 'transfer' }), tx('food')],
    })
    expect(concept(result, 'deduction.investments').totalPaise).toBe(0)
    expect(result.warnings).toEqual([
      expect.objectContaining({ kind: 'transfer-excluded', transactionIds: ['sip'] }),
    ])
  })
})

describe('flow warning', () => {
  it('does not count credits on a payment concept and warns about them', () => {
    const result = overview({
      mappings: [mapping('deduction.health-self', { savedFilterId: 'f:80d' })],
      transactions: [
        tx('premium', { amountPaise: 20_000 * RUPEE, labelIds: ['l:80d'] }),
        tx('refund', {
          amountPaise: 2_000 * RUPEE,
          kind: 'income',
          direction: 'credit',
          labelIds: ['l:80d'],
        }),
      ],
    })
    expect(concept(result, 'deduction.health-self')).toMatchObject({
      totalPaise: 20_000 * RUPEE,
      wrongFlow: { transactionIds: ['refund'], paise: 2_000 * RUPEE },
    })
    expect(result.warnings).toEqual([
      {
        kind: 'flow',
        conceptId: 'deduction.health-self',
        expected: 'outflow',
        transactionIds: ['refund'],
        paise: 2_000 * RUPEE,
      },
    ])
  })

  it('flags debits on an income concept, reading unknown rows by direction', () => {
    const result = overview({
      mappings: [mapping('income.salary', { savedFilterId: 'f:salary' })],
      transactions: [
        tx('pay', { kind: 'income', direction: 'credit', labelIds: ['l:salary'] }),
        tx('unknown-credit', { kind: 'unknown', direction: 'credit', labelIds: ['l:salary'] }),
        tx('unknown-debit', { kind: 'unknown', direction: 'debit', labelIds: ['l:salary'] }),
      ],
    })
    expect(concept(result, 'income.salary').transactionIds).toEqual(['pay', 'unknown-credit'])
    expect(result.warnings).toEqual([
      expect.objectContaining({
        kind: 'flow',
        expected: 'inflow',
        transactionIds: ['unknown-debit'],
      }),
    ])
  })
})

describe('double counting', () => {
  it('lists rows counted by more than one concept, without blocking either total', () => {
    const result = overview({
      mappings: [
        mapping('deduction.investments', { savedFilterId: 'f:80c' }),
        mapping('loan.home-interest', { savedFilterId: 'f:home' }),
      ],
      transactions: [
        tx('emi', { amountPaise: 40_000 * RUPEE, labelIds: ['l:80c', 'l:home'] }),
        tx('ppf', { labelIds: ['l:80c'] }),
      ],
    })
    expect(concept(result, 'deduction.investments').transactionIds).toEqual(['emi', 'ppf'])
    expect(concept(result, 'loan.home-interest').transactionIds).toEqual(['emi'])
    expect(result.warnings).toEqual([
      {
        kind: 'double-count',
        transactionId: 'emi',
        conceptIds: ['deduction.investments', 'loan.home-interest'],
      },
    ])
  })

  it('does not count a transfer-excluded row as a double count', () => {
    const result = overview({
      mappings: [
        mapping('deduction.investments', { savedFilterId: 'f:80c' }),
        mapping('loan.home-interest', { savedFilterId: 'f:home' }),
      ],
      transactions: [tx('t', { kind: 'transfer', labelIds: ['l:80c', 'l:home'] })],
    })
    expect(result.warnings.map((w) => w.kind)).toEqual(['transfer-excluded', 'transfer-excluded'])
  })
})

describe('regime warning', () => {
  const mapped = [
    mapping('deduction.investments', { manualAmountPaise: 100 }),
    mapping('income.salary', { savedFilterId: 'f:salary' }),
    mapping('income.savings-interest', { savedFilterId: 'f:savings' }),
  ]

  it('warns on a new-regime intent for mapped old-regime deductions', () => {
    const result = overview({ mappings: mapped, profile: { regimeIntent: 'new' } })
    expect(result.warnings).toEqual([
      {
        kind: 'regime',
        regimeIntent: 'new',
        conceptIds: ['deduction.investments', 'income.savings-interest'],
      },
    ])
    expect(concept(result, 'deduction.investments').cap).toMatchObject({
      regime: 'new',
      limit: { kind: 'none' },
    })
  })

  it('notes it while undecided, with old-regime caps', () => {
    const result = overview({ mappings: mapped, profile: { regimeIntent: 'undecided' } })
    expect(result.warnings).toEqual([
      expect.objectContaining({ kind: 'regime', regimeIntent: 'undecided' }),
    ])
    expect(concept(result, 'deduction.investments').cap?.regime).toBe('old')
  })

  it('stays quiet on the old regime or with nothing mapped', () => {
    expect(overview({ mappings: mapped, profile: { regimeIntent: 'old' } }).warnings).toEqual([])
    expect(overview({ profile: { regimeIntent: 'new' } }).warnings).toEqual([])
  })
  it('skips concepts the old regime would not give either for this profile', () => {
    // FD interest under 60: no senior-citizen deduction in either regime.
    const fd = [mapping('income.fd-interest', { savedFilterId: 'f:fd' })]
    const young = overview({ mappings: fd, profile: { regimeIntent: 'new' } })
    expect(young.warnings).toEqual([])
    expect(concept(young, 'income.fd-interest').notDeductible).toBe(true)
    // At 60 or older it is a real old-regime deduction, so the regime warning is back.
    const senior = overview({ mappings: fd, profile: { regimeIntent: 'new', ageBand: '60to80' } })
    expect(senior.warnings).toEqual([
      { kind: 'regime', regimeIntent: 'new', conceptIds: ['income.fd-interest'] },
    ])
    expect(concept(senior, 'income.fd-interest').notDeductible).toBe(false)
  })
})

describe('not deductible for the profile', () => {
  const parents = [mapping('deduction.health-parents', { savedFilterId: 'f:parents' })]

  it("flags parents' health insurance when the profile has no parents, instead of a regime warning", () => {
    for (const regimeIntent of ['old', 'new', 'undecided'] as const) {
      const result = overview({
        mappings: parents,
        profile: { regimeIntent, parentsAgeBand: 'none' },
      })
      expect(result.warnings).toEqual([
        { kind: 'not-deductible', conceptIds: ['deduction.health-parents'] },
      ])
      expect(concept(result, 'deduction.health-parents').notDeductible).toBe(true)
    }
  })

  it('clears once parents are set, and stays off for unmapped concepts and plain income', () => {
    const set = overview({ mappings: parents, profile: { parentsAgeBand: 'over60' } })
    expect(set.warnings).toEqual([])
    expect(concept(set, 'deduction.health-parents').notDeductible).toBe(false)
    expect(overview({ profile: { parentsAgeBand: 'none' } }).warnings).toEqual([])
    // Income with no deduction attached is flagged on the concept but not warned about.
    const fd = overview({ mappings: [mapping('income.fd-interest', { savedFilterId: 'f:fd' })] })
    expect(fd.warnings).toEqual([])
    expect(concept(fd, 'income.salary').notDeductible).toBe(false)
  })
})

describe('cap usage', () => {
  it('reads 80D caps from the age bands', () => {
    const mappings = [
      mapping('deduction.health-self', { manualAmountPaise: 30_000 * RUPEE }),
      mapping('deduction.health-parents', { manualAmountPaise: 30_000 * RUPEE }),
    ]
    const young = overview({ mappings })
    expect(concept(young, 'deduction.health-self').cap).toMatchObject({
      limit: { kind: 'amount', paise: 25_000 * RUPEE },
      remainingPaise: 0,
      overPaise: 5_000 * RUPEE,
    })
    expect(concept(young, 'deduction.health-parents').cap?.limit).toEqual({ kind: 'none' })

    const senior = overview({
      mappings,
      profile: { ageBand: '60to80', parentsAgeBand: 'over60' },
    })
    expect(concept(senior, 'deduction.health-self').cap).toMatchObject({
      limit: { kind: 'amount', paise: 50_000 * RUPEE },
      remainingPaise: 20_000 * RUPEE,
    })
    expect(concept(senior, 'deduction.health-parents').cap).toMatchObject({
      limit: { kind: 'amount', paise: 50_000 * RUPEE },
      usedPaise: 30_000 * RUPEE,
    })
  })

  it('shows a shared cap as shared, with the group total', () => {
    const mappings = [
      mapping('income.savings-interest', { manualAmountPaise: 15_000 * RUPEE }),
      mapping('income.fd-interest', { manualAmountPaise: 40_000 * RUPEE }),
    ]
    const senior = overview({ mappings, profile: { ageBand: 'over80' } })
    for (const id of ['income.savings-interest', 'income.fd-interest']) {
      expect(concept(senior, id).cap).toMatchObject({
        limit: { kind: 'amount', paise: 50_000 * RUPEE, sharedGroup: 'deposit-interest-senior' },
        usedPaise: 55_000 * RUPEE,
        remainingPaise: 0,
        overPaise: 5_000 * RUPEE,
      })
    }
    expect(concept(senior, 'income.savings-interest').cap?.sharedWith).toEqual([
      'income.fd-interest',
    ])
    expect(concept(senior, 'income.fd-interest').cap?.sharedWith).toEqual([
      'income.savings-interest',
    ])

    // Under 60, savings interest has its own ₹10k cap and FD interest none.
    const young = overview({ mappings })
    expect(concept(young, 'income.savings-interest').cap).toMatchObject({
      limit: { kind: 'amount', paise: 10_000 * RUPEE },
      usedPaise: 15_000 * RUPEE,
      sharedWith: [],
    })
    expect(concept(young, 'income.fd-interest').cap?.limit).toEqual({ kind: 'none' })
  })

  it('has no cap for plain income', () => {
    expect(concept(overview(), 'income.salary').cap).toBeNull()
  })
})

describe('year rollover review', () => {
  it('keeps and flags a mapping whose concept the year no longer has', () => {
    const result = overview({
      mappings: [mapping('deduction.retired', { savedFilterId: 'f:80c', manualAmountPaise: 7 })],
      transactions: [
        tx('a', { labelIds: ['l:80c'] }),
        tx('b', { labelIds: ['l:80c'], kind: 'income', direction: 'credit' }),
      ],
    })
    const retired = concept(result, 'deduction.retired')
    expect(retired).toMatchObject({
      concept: null,
      needsReview: true,
      status: 'mapped',
      transactionIds: ['a', 'b'],
      totalPaise: 2000 * RUPEE + 7,
      cap: null,
    })
    expect(result.concepts.at(-1)?.conceptId).toBe('deduction.retired')
    expect(result.warnings).toEqual([{ kind: 'needs-review', conceptIds: ['deduction.retired'] }])
  })

  it('borrows the newest concept list for a later year this build does not know yet', () => {
    expect(conceptListFor('2027-28').provisional).toBe(true)
    expect(conceptListFor('2027-28').concepts).toBe(conceptListFor('2026-27').concepts)
    expect(conceptListFor('2025-26')).toEqual({ concepts: [], provisional: false })

    const result = computeTaxOverview({
      taxYear: '2027-28',
      profile: DEFAULT_TAX_PROFILE,
      mappings: [mapping('deduction.investments', { taxYear: '2027-28', savedFilterId: 'f:80c' })],
      savedFilters: FILTERS,
      transactions: [
        tx('old', { labelIds: ['l:80c'] }),
        tx('new', { labelIds: ['l:80c'], createdAt: at(2027, 4, 2) }),
      ],
    })
    expect(result.provisional).toBe(true)
    expect(concept(result, 'deduction.investments')).toMatchObject({
      needsReview: false,
      transactionIds: ['new'],
    })
  })
})
