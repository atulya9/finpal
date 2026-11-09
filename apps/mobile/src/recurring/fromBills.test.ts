import { describe, expect, it } from 'vitest'
import { billMatchesSeries, suggestFromBills, type BillText } from '.'

const TODAY = '2026-11-09'

function statement(patch: Partial<BillText> = {}): BillText {
  return {
    ref: 'sms:1',
    kind: 'card_bill',
    last4: '3306',
    institution: 'icici',
    merchant: null,
    family: 'ICICI',
    amountPaise: 2345678,
    minDuePaise: 118000,
    dueOn: '2026-11-27',
    receivedOn: '2026-11-08',
    ...patch,
  }
}

function notice(patch: Partial<BillText> = {}): BillText {
  return {
    ref: 'sms:2',
    kind: 'upcoming',
    last4: '1234',
    institution: 'hdfc',
    merchant: 'NETFLIX',
    family: 'HDFC',
    payeeKey: 'merchant:netflix',
    payeeName: 'Netflix',
    amountPaise: 64900,
    minDuePaise: null,
    dueOn: '2026-11-12',
    receivedOn: '2026-11-09',
    ...patch,
  }
}

describe('suggestFromBills', () => {
  it('turns a statement for an untracked card into a bill keyed like its payments', () => {
    expect(suggestFromBills([statement()], [], new Set(), TODAY)).toEqual([
      {
        key: 'unnamed:ICICI:3306:credit',
        name: 'ICICI card ••3306',
        merchantKey: 'unnamed:ICICI:3306:credit',
        kind: 'transfer',
        role: 'bill',
        categoryId: null,
        cadence: 'month',
        every: 1,
        startsOn: '2026-11-27',
        amountPaise: null,
        hits: 0,
        lastPaidOn: '2026-11-08',
      },
    ])
  })

  it('finishes a short card number from the one ledger card ending in it', () => {
    const keys = new Set(['unnamed:ICICI:3306:credit', 'unnamed:HSBC:2206:credit'])
    const [found] = suggestFromBills([statement({ last4: '06' })], [], keys, TODAY)
    expect(found?.merchantKey).toBe('unnamed:ICICI:3306:credit')
    expect(found?.name).toBe('ICICI card ••3306')
    expect(suggestFromBills([statement({ family: 'AXIS' })], [], keys, TODAY)[0]?.name).toBe(
      'Axis card ••3306',
    )
    const [open] = suggestFromBills([statement({ last4: '06' })], [], new Set(), TODAY)
    expect(open?.merchantKey).toBeNull()
    expect(open?.name).toBe('ICICI card ••06')
  })

  it('names a pre-debit notice after its payee, as an open amount', () => {
    const [found] = suggestFromBills([notice()], [], new Set(), TODAY)
    expect(found).toMatchObject({
      name: 'Netflix',
      merchantKey: 'merchant:netflix',
      kind: 'spend',
      role: 'bill',
      amountPaise: null,
      startsOn: '2026-11-12',
    })
    expect(
      suggestFromBills(
        [notice({ payeeName: 'ICCL', merchant: 'Indian Clearing' })],
        [],
        new Set(),
        TODAY,
      )[0],
    ).toMatchObject({ role: 'investment', kind: 'transfer' })
    expect(
      suggestFromBills([notice({ merchant: null, payeeName: null })], [], new Set(), TODAY),
    ).toEqual([])
  })

  it('skips bills a series or detected suggestion already follows, dismissed ones too', () => {
    const covered = [
      {
        direction: 'debit' as const,
        name: 'ICICI card bill',
        merchantKey: 'unnamed:ICICI:3306:credit',
      },
      { direction: 'debit' as const, name: 'Netflix', merchantKey: 'merchant:netflix' },
    ]
    expect(suggestFromBills([statement(), notice()], covered, new Set(), TODAY)).toEqual([])
  })

  it('ignores old texts and keeps one suggestion per bill', () => {
    expect(
      suggestFromBills([statement({ receivedOn: '2026-09-01' })], [], new Set(), TODAY),
    ).toEqual([])
    const both = suggestFromBills(
      [statement({ dueOn: '2026-10-27', receivedOn: '2026-10-08' }), statement()],
      [],
      new Set(),
      TODAY,
    )
    expect(both).toHaveLength(1)
    expect(both[0]?.startsOn).toBe('2026-11-27')
  })

  it('suggests bills that match their own statements once tracked', () => {
    for (const [bill, keys] of [
      [statement(), new Set<string>()],
      [statement({ last4: '06' }), new Set<string>()],
      [statement({ last4: '06' }), new Set(['unnamed:ICICI:3306:credit'])],
      [statement({ last4: '406', institution: 'yesbank', family: 'YESBNK' }), new Set<string>()],
      [notice(), new Set<string>()],
    ] as const) {
      const [found] = suggestFromBills([bill], [], keys, TODAY)
      expect(found).toBeDefined()
      const series = {
        direction: 'debit' as const,
        name: found!.name,
        merchantKey: found!.merchantKey,
      }
      expect(billMatchesSeries(series, bill)).toBe(true)
      // Tracked or dismissed, it covers the text: no second suggestion.
      expect(suggestFromBills([bill], [series], keys, TODAY)).toEqual([])
    }
  })
})
