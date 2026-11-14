import { createHandoffFile, openHandoffFile } from '@finpal/shared'
import { describe, expect, it } from 'vitest'
import { computeTaxOverview } from '../tax/overview'
import { DEFAULT_TAX_PROFILE, type TaxMapping, type TaxProfile } from '../tax/types'
import type { ManualTransaction } from '../types'
import {
  DEFAULT_HANDOFF_OPTIONS,
  buildAppHandoff,
  handoffAccountName,
  monthlySpendFor,
  type HandoffExportOptions,
} from './build'

const RUPEE = 100

function at(year: number, month: number, day: number): string {
  return new Date(year, month - 1, day, 12).toISOString()
}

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
    createdAt: at(2026, 10, 15),
    ...over,
  }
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

/** Secrets that must never leave the phone, planted in every field that could carry them. */
const SECRETS = {
  smsBody:
    'Rs.50000 debited from A/c XX4821 on 04-May via UPI Ref 612345678901. Avl Bal Rs 1,23,456.78',
  smsSender: 'VM-HDFCBK',
  upiRef: '612345678901',
  upiId: 'ramesh.k@okhdfcbank',
  last4: '4821',
  counterpartyLast4: '9077',
  balance: '1,23,456',
  note: 'paid cash to Ramesh, keep receipt',
  institution: 'HDFC Bank Ltd',
}

const ROWS: ManualTransaction[] = [
  tx('lic', {
    amountPaise: 50_000 * RUPEE,
    labels: ['80C'],
    labelIds: ['l:80c'],
    category: 'Insurance',
    merchant: `LIC ${SECRETS.upiId}`,
    note: SECRETS.note,
    accountName: `HDFC ••${SECRETS.last4}`,
    accountLast4: SECRETS.last4,
    accountInstitution: SECRETS.institution,
    smsTexts: [{ sender: SECRETS.smsSender, body: SECRETS.smsBody }],
    originRef: `sms:${SECRETS.upiRef}`,
    instrument: 'upi',
    enrichment: {
      merchantId: 'm1',
      merchantKey: SECRETS.upiId,
      merchantName: 'LIC of India',
      remembered: true,
      fields: { upiRef: SECRETS.upiRef, balance: SECRETS.balance } as never,
    },
    createdAt: at(2026, 5, 4),
  }),
  tx('ppf', {
    amountPaise: 40_000 * RUPEE,
    kind: 'transfer',
    labels: ['80C'],
    labelIds: ['l:80c'],
    createdAt: at(2026, 6, 10),
  }),
  tx('rent', {
    amountPaise: 25_000 * RUPEE,
    labels: ['rent'],
    labelIds: ['l:rent'],
    merchant: `UPI/${SECRETS.upiId}/${SECRETS.upiRef}`,
    accountName: 'Salary account',
    counterpartyAccountName: `Landlord ${SECRETS.counterpartyLast4}`,
    counterpartyAccountLast4: SECRETS.counterpartyLast4,
    createdAt: at(2026, 7, 1),
  }),
  tx('swiggy', { amountPaise: 600 * RUPEE, category: 'Food', createdAt: at(2026, 7, 2) }),
  tx('salary', {
    amountPaise: 1_00_000 * RUPEE,
    direction: 'credit',
    kind: 'income',
    createdAt: at(2026, 4, 30),
  }),
]

const FILTERS = [
  { id: 'f:80c', name: '80C', filter: { version: 1 as const, labelIds: ['l:80c'] } },
  { id: 'f:rent', name: 'Rent', filter: { version: 1 as const, labelIds: ['l:rent'] } },
]

const PROFILE: TaxProfile = { ...DEFAULT_TAX_PROFILE, metro: true, regimeIntent: 'old' }

function build(options: Partial<HandoffExportOptions> = {}, now = new Date(2026, 10, 15, 9)) {
  const overview = computeTaxOverview({
    taxYear: '2026-27',
    profile: PROFILE,
    mappings: [
      mapping('deduction.investments', {
        savedFilterId: 'f:80c',
        manualAmountPaise: 10_000 * RUPEE,
        manualNote: `PPF at SBI a/c 30012345678 ${SECRETS.upiId}`,
      }),
      mapping('exemption.hra-rent', { savedFilterId: 'f:rent' }),
      mapping('deduction.retired-concept', { manualAmountPaise: 5 * RUPEE }),
    ],
    savedFilters: FILTERS,
    transactions: ROWS,
  })
  return buildAppHandoff({
    overview,
    profile: PROFILE,
    transactions: ROWS,
    options: { ...DEFAULT_HANDOFF_OPTIONS, ...options },
    appVersion: '0.7.0',
    schemaVersion: 32,
    now,
  })
}

describe('buildAppHandoff', () => {
  it('defaults to totals only: concept totals, manual amounts, profile, no rows', () => {
    const payload = build()
    expect(payload.include).toBe('totals')
    expect(payload.transactions).toEqual([])
    expect(payload.monthlySpend).toBeUndefined()
    expect(payload.profile).toEqual({
      ageBand: 'under60',
      parentsAgeBand: 'none',
      metro: true,
      regimeIntent: 'old',
    })
    const investments = payload.concepts.find((c) => c.id === 'deduction.investments')!
    // LIC counts; the PPF row is a transfer and is excluded by the #242 rules.
    expect(investments).toMatchObject({
      mapped: true,
      totalPaise: 60_000 * RUPEE,
      manualPaise: 10_000 * RUPEE,
      transactionCount: 1,
      transactionIds: [],
    })
    const rent = payload.concepts.find((c) => c.id === 'exemption.hra-rent')!
    expect(rent).toMatchObject({ mapped: true, totalPaise: 25_000 * RUPEE, transactionCount: 1 })
    const dividends = payload.concepts.find((c) => c.id === 'income.dividends')!
    expect(dividends).toMatchObject({ mapped: false, totalPaise: 0, transactionCount: 0 })
  })

  it('leaves out rolled-over concepts kept for review', () => {
    expect(build().concepts.map((c) => c.id)).not.toContain('deduction.retired-concept')
  })

  it('with transactions, sends only the rows concepts count', () => {
    const payload = build({ include: 'transactions' })
    expect(payload.transactions.map((t) => t.id).sort()).toEqual(['lic', 'rent'])
    expect(payload.transactions.find((t) => t.id === 'lic')).toEqual({
      id: 'lic',
      date: '2026-05-04',
      amountPaise: 50_000 * RUPEE,
      direction: 'debit',
      kind: 'spend',
      merchant: 'LIC of India',
      category: 'Insurance',
      labels: ['80C'],
      account: 'HDFC',
    })
    const investments = payload.concepts.find((c) => c.id === 'deduction.investments')!
    expect(investments.transactionIds).toEqual(['lic'])
    expect(investments.transactionCount).toBe(1)
  })

  it('adds monthly spend only when asked, and only with transactions', () => {
    expect(build({ monthlySpend: true }).monthlySpend).toBeUndefined()
    const payload = build({ include: 'transactions', monthlySpend: true })
    expect(payload.monthlySpend?.map((m) => m.month)).toEqual([
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
    ])
    expect(payload.monthlySpend?.find((m) => m.month === '2026-07')?.spendPaise).toBe(
      25_600 * RUPEE,
    )
    // Transfers and income are not spending.
    expect(payload.monthlySpend?.find((m) => m.month === '2026-06')?.spendPaise).toBe(0)
    expect(payload.monthlySpend?.find((m) => m.month === '2026-04')?.spendPaise).toBe(0)
  })

  it('never sends SMS text, UPI ids or refs, last-4 digits, balances, notes or institutions', () => {
    for (const include of ['totals', 'transactions'] as const) {
      const json = JSON.stringify(build({ include, monthlySpend: true }))
      for (const [name, secret] of Object.entries(SECRETS)) {
        expect(json, `${include}: ${name}`).not.toContain(secret)
      }
      expect(json).not.toMatch(
        /"(smsTexts|sender|body|originRef|enrichment|instrument|\w*balance\w*|\w*last4|note|institution)"/i,
      )
      // No run of six or more digits anywhere except amounts, which are JSON numbers.
      expect(json.replace(/"[a-zA-Z]+Paise":\d+/g, '')).not.toMatch(/\d{6,}/)
    }
  })

  it('keeps the useful part of a sanitized manual note', () => {
    const investments = build().concepts.find((c) => c.id === 'deduction.investments')!
    expect(investments.manualNote).toBe('PPF at SBI a/c')
  })
})

describe('handoffAccountName', () => {
  it.each([
    ['HDFC ••4821', '4821', 'HDFC'],
    ['ICICI XX4821 Salary', '4821', 'ICICI Salary'],
    ['Axis 4821', '4821', 'Axis'],
    ['Cash', null, 'Cash'],
    ['', null, undefined],
  ])('%s (last4 %s) → %s', (accountName, accountLast4, expected) => {
    expect(handoffAccountName(tx('x', { accountName, accountLast4 }))).toBe(expected)
  })
})

describe('monthlySpendFor', () => {
  it('lists all twelve months once the tax year is over', () => {
    expect(monthlySpendFor('2026-27', [], new Date(2027, 5, 1))).toHaveLength(12)
  })
})

describe('file round trip', () => {
  it('app payload → .finpal-handoff file → website parse', async () => {
    const payload = build({ include: 'transactions', monthlySpend: true })
    let seed = 5
    const file = await createHandoffFile({
      payload,
      code: '314159',
      randomBytes: (n) => Uint8Array.from({ length: n }, () => (seed = (seed * 97 + 13) % 256)),
      kdf: { N: 2 ** 10, r: 8, p: 1 },
    })
    expect(await openHandoffFile({ file, code: '314159' })).toEqual(payload)
  })
})
