import { describe, expect, it } from 'vitest'
import {
  durationMonthsFromEndAfter,
  fireFormSchema,
  parseFireFormValues,
  toFireInput,
} from './schema'

describe('fire schema end after years+months', () => {
  it('migrates legacy monthly/annual and maps open-ended ends', () => {
    const raw = {
      currentAge: 30,
      fireAge: 50,
      expectedLife: null,
      investments: [
        {
          id: 'i1',
          label: 'SIP',
          amount: 10_000,
          frequency: 'monthly' as const,
          returnPercent: 12,
          stepUpPercent: 5,
        },
      ],
      expenses: [
        {
          id: 'e1',
          label: 'Insurance',
          amount: 50_000,
          frequency: 'annual' as const,
          inflationPercent: 6,
          yearsFromNow: 0,
        },
      ],
      withdrawalRates: [{ id: 'w', label: 'Base', ratePercent: 4 }],
    }
    const parsed = parseFireFormValues(raw)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return
    expect(parsed.data.investments[0]!.frequency).toBe('every')
    expect(parsed.data.investments[0]!.everyMonths).toBe(1)
    expect(parsed.data.expenses[0]!.frequency).toBe('every')
    expect(parsed.data.expenses[0]!.everyMonths).toBe(12)
    expect(parsed.data.investments[0]!.endAfterYears).toBeNull()
    expect(parsed.data.investments[0]!.endAfterMonths).toBeNull()
    const input = toFireInput(parsed.data)
    expect(input.expenses[0]!.durationMonths).toBeNull()
    expect(input.investments[0]!.durationMonths).toBeNull()
    expect(input.investments[0]!.everyMonths).toBe(1)
    expect(input.expenses[0]!.everyMonths).toBe(12)
  })

  it('maps years + months to durationMonths', () => {
    expect(durationMonthsFromEndAfter('every', 5, 6)).toBe(5 * 12 + 6)
    expect(durationMonthsFromEndAfter('every', null, null)).toBeNull()
    expect(durationMonthsFromEndAfter('every', 0, 0)).toBeNull()
    expect(durationMonthsFromEndAfter('once', 10, 0)).toBeNull()

    const raw = {
      currentAge: 30,
      fireAge: 50,
      expectedLife: null,
      investments: [
        {
          id: 'i1',
          label: 'SIP',
          amount: 10_000,
          frequency: 'every' as const,
          everyMonths: 1,
          returnPercent: 12,
          stepUpPercent: 5,
          endAfterYears: 10,
          endAfterMonths: 0,
        },
      ],
      expenses: [
        {
          id: 'e1',
          label: 'EMI',
          amount: 40_000,
          frequency: 'every' as const,
          everyMonths: 1,
          inflationPercent: 0,
          yearsFromNow: 0,
          endAfterYears: 15,
          endAfterMonths: 6,
        },
      ],
      withdrawalRates: [{ id: 'w', label: 'Base', ratePercent: 4 }],
    }
    const parsed = parseFireFormValues(raw)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return
    const input = toFireInput(parsed.data)
    expect(input.investments[0]!.durationMonths).toBe(120)
    expect(input.expenses[0]!.durationMonths).toBe(15 * 12 + 6)
  })

  it('rejects unmigrated legacy frequency on strict schema', () => {
    const strict = fireFormSchema.safeParse({
      currentAge: 30,
      fireAge: 50,
      expectedLife: null,
      investments: [
        {
          id: 'i1',
          label: 'SIP',
          amount: 10_000,
          frequency: 'monthly',
          returnPercent: 12,
          stepUpPercent: 5,
        },
      ],
      expenses: [
        {
          id: 'e1',
          label: 'Live',
          amount: 50_000,
          frequency: 'every',
          everyMonths: 1,
          inflationPercent: 6,
          yearsFromNow: 0,
        },
      ],
      withdrawalRates: [{ id: 'w', label: 'Base', ratePercent: 4 }],
    })
    expect(strict.success).toBe(false)
  })
})
