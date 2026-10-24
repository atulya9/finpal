import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defaultAdvanceTaxValues } from '@/components/advance-tax/schema'
import { defaultCalculatorValues } from '@/components/income-tax/schema'
import { defaultHraValues } from '@/components/hra/schema'
import { defaultTakeHomeValues } from '@/components/take-home/schema'
import {
  applyAdvanceTaxTransfer,
  applyFireTransfer,
  applyIncomeTaxTransfer,
  buildCapitalGainsToIncomeTaxTransfer,
  buildHraToIncomeTaxTransfer,
  buildIncomeTaxToAdvanceTaxTransfer,
  buildLoanEmiToFireTransfer,
  buildTakeHomeToIncomeTaxTransfer,
  clearToolTransfer,
  consumeToolTransfer,
  hasPendingToolTransfer,
  mapLoanPrepaymentToFireExpense,
  parseToolTransfer,
  TOOL_TRANSFER_STORAGE_KEY,
  writeToolTransfer,
} from './index'
import { defaultFireValues } from '@/components/fire/schema'
import type { CapitalGainsBreakdown } from '@/capital-gains'

function installMemoryLocalStorage() {
  const store = new Map<string, string>()
  const api: Storage = {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null
    },
    key(index: number) {
      return [...store.keys()][index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, value)
    },
  }
  Object.defineProperty(globalThis, 'localStorage', {
    value: api,
    configurable: true,
    writable: true,
  })
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: api },
    configurable: true,
    writable: true,
  })
}

function sampleCgBreakdown(
  overrides: Partial<CapitalGainsBreakdown> = {},
): CapitalGainsBreakdown {
  return {
    financialYear: '2026-27',
    assessmentYear: '2027-28',
    lines: [],
    grossEquityStcg: 0,
    grossEquityLtcg: 200_000,
    grossOtherStcg: 50_000,
    grossOtherLtcg: 0,
    equityStcg: 10_000,
    equityLtcg: 180_000,
    otherStcg: 40_000,
    otherLtcg: 5_000,
    ltcg112AExemption: 125_000,
    equityLtcgTaxable: 55_000,
    equityLtcgExemptionUsed: 125_000,
    setOff: {
      currentYearStcl: 0,
      currentYearLtcl: 0,
      broughtForwardStcl: 0,
      broughtForwardLtcl: 0,
      stclAvailable: 0,
      ltclAvailable: 0,
      stclUsedAgainstStcg: 0,
      stclUsedAgainstLtcg: 0,
      ltclUsedAgainstLtcg: 0,
      stclUnabsorbed: 0,
      ltclUnabsorbed: 0,
    },
    taxEquityStcg: 0,
    taxEquityLtcg: 0,
    taxOtherStcg: 0,
    taxOtherLtcg: 0,
    taxBeforeCess: 0,
    cess: 0,
    totalTax: 0,
    rates: {
      equityStcg: 0.2,
      equityLtcg: 0.125,
      otherStcg: 0.2,
      otherLtcg: 0.125,
      cess: 0.04,
    },
    notes: [],
    ...overrides,
  }
}

describe('tool-transfer', () => {
  beforeEach(() => {
    installMemoryLocalStorage()
  })

  afterEach(() => {
    clearToolTransfer()
  })

  describe('#parseToolTransfer', () => {
    it('accepts a valid advance-tax payload', () => {
      const raw = {
        version: 1,
        source: 'income-tax',
        target: 'advance-tax',
        createdAt: '2026-07-24T00:00:00.000Z',
        summary: 'test',
        fields: { estimatedTotalTax: 120_000 },
      }
      const parsed = parseToolTransfer(raw)
      expect(parsed).toEqual(raw)
    })

    it('rejects corrupt or incomplete payloads', () => {
      expect(parseToolTransfer(null)).toBeNull()
      expect(parseToolTransfer({ version: 2 })).toBeNull()
      expect(
        parseToolTransfer({
          version: 1,
          source: 'income-tax',
          target: 'advance-tax',
          createdAt: 'x',
          summary: 's',
          fields: { estimatedTotalTax: -1 },
        }),
      ).toBeNull()
      expect(
        parseToolTransfer({
          version: 1,
          source: 'hra',
          target: 'income-tax',
          createdAt: 'x',
          summary: 's',
          fields: {},
        }),
      ).toBeNull()
    })
  })

  describe('#writeToolTransfer / #consumeToolTransfer', () => {
    it('round-trips and clears storage (one-shot)', () => {
      const transfer = buildIncomeTaxToAdvanceTaxTransfer(99_000)
      writeToolTransfer(transfer)
      expect(hasPendingToolTransfer()).toBe(true)

      const first = consumeToolTransfer('advance-tax')
      expect(first).not.toBeNull()
      expect(first!.fields.estimatedTotalTax).toBe(99_000)
      expect(hasPendingToolTransfer()).toBe(false)

      const second = consumeToolTransfer('advance-tax')
      expect(second).toBeNull()
    })

    it('returns null for wrong target but still clears storage', () => {
      writeToolTransfer(buildIncomeTaxToAdvanceTaxTransfer(50_000))
      expect(consumeToolTransfer('income-tax')).toBeNull()
      expect(hasPendingToolTransfer()).toBe(false)
    })

    it('clears corrupt JSON', () => {
      localStorage.setItem(TOOL_TRANSFER_STORAGE_KEY, '{not-json')
      expect(consumeToolTransfer('advance-tax')).toBeNull()
      expect(localStorage.getItem(TOOL_TRANSFER_STORAGE_KEY)).toBeNull()
    })
  })

  describe('#applyAdvanceTaxTransfer', () => {
    it('overwrites estimated total tax only', () => {
      const base = { ...defaultAdvanceTaxValues, tdsTcsCredit: 12_000, paidByJune: 5_000 }
      const transfer = buildIncomeTaxToAdvanceTaxTransfer(200_000)
      const next = applyAdvanceTaxTransfer(base, transfer)
      expect(next.estimatedTotalTax).toBe(200_000)
      expect(next.tdsTcsCredit).toBe(12_000)
      expect(next.paidByJune).toBe(5_000)
    })
  })

  describe('#applyIncomeTaxTransfer', () => {
    it('clears slab STCG when an older capital-gains payload lacks it', () => {
      const base = { ...defaultCalculatorValues, slabCapitalGains: 40_000 }
      const transfer = buildCapitalGainsToIncomeTaxTransfer(sampleCgBreakdown())
      const { slabCapitalGains: _omit, ...oldFields } = transfer.fields
      const next = applyIncomeTaxTransfer(base, { ...transfer, fields: oldFields })
      expect(next.slabCapitalGains).toBe(0)
      expect(applyIncomeTaxTransfer(base, transfer).slabCapitalGains).toBe(40_000)
    })

    it('leaves slab STCG alone for handoffs without capital gains', () => {
      const base = { ...defaultCalculatorValues, slabCapitalGains: 40_000 }
      const transfer = buildHraToIncomeTaxTransfer(defaultHraValues)
      expect(applyIncomeTaxTransfer(base, transfer).slabCapitalGains).toBe(40_000)
    })

    it('merges partial fields into base values', () => {
      const transfer = buildHraToIncomeTaxTransfer({
        ...defaultHraValues,
        hraReceivedAnnual: 300_000,
        rentPaidAnnual: 360_000,
        basicAnnual: 700_000,
        dearnessAllowanceAnnual: 50_000,
        commissionAnnual: 0,
        cityType: 'nonMetro',
      })
      const next = applyIncomeTaxTransfer(defaultCalculatorValues, transfer)
      expect(next.hraReceived).toBe(300_000)
      expect(next.rentPaid).toBe(360_000)
      expect(next.basicAndDa).toBe(750_000)
      expect(next.npsBasicAndDa).toBe(750_000)
      expect(next.isMetro).toBe(false)
      expect(next.salaryIncome).toBe(defaultCalculatorValues.salaryIncome)
    })

    it('keeps HRA Rule 2A salary (with commission) off the 80CCD(2) base', () => {
      const transfer = buildHraToIncomeTaxTransfer({
        ...defaultHraValues,
        basicAnnual: 600_000,
        dearnessAllowanceAnnual: 0,
        commissionAnnual: 100_000,
        cityType: 'metro',
      })
      const next = applyIncomeTaxTransfer(defaultCalculatorValues, transfer)
      expect(next.basicAndDa).toBe(700_000)
      expect(next.npsBasicAndDa).toBe(600_000)
    })
  })

  describe('builders', () => {
    it('builds capital-gains → income-tax fields from breakdown buckets', () => {
      const transfer = buildCapitalGainsToIncomeTaxTransfer(sampleCgBreakdown())
      expect(transfer.target).toBe('income-tax')
      expect(transfer.fields).toEqual({
        ltcg112A: 180_000,
        otherCapitalGains: 15_000, // equity STCG 10k + other LTCG 5k
        slabCapitalGains: 40_000, // non-equity STCG
      })
    })

    it('builds take-home → income-tax salary fields', () => {
      const transfer = buildTakeHomeToIncomeTaxTransfer({
        ...defaultTakeHomeValues,
        annualCtc: 2_400_000,
        professionalTaxAnnual: 2_500,
        employerNpsAnnual: 50_000,
        ageCategory: 'senior',
      })
      expect(transfer.fields).toMatchObject({
        salaryIncome: 2_400_000,
        professionalTax: 2_500,
        section80Ccd2: 50_000,
        ageCategory: 'senior',
        npsBasicAndDa: defaultTakeHomeValues.basicAnnual,
      })
      expect(transfer.fields.basicAndDa).toBeUndefined()
    })
  })

  describe('loan EMI → FIRE (prepays + finite horizon)', () => {
    it('maps after-schedule prepay to once expense with yearsFromNow', () => {
      const { expense } = mapLoanPrepaymentToFireExpense({
        id: '1',
        label: 'Bonus',
        amount: 200_000,
        schedule: 'after',
        atYear: 2,
        atMonth: 3,
      })
      // instalment month 15 → floor(14/12) = 1
      expect(expense).toMatchObject({
        label: 'Bonus (one-time)',
        amount: 200_000,
        frequency: 'once',
        inflationPercent: 0,
        yearsFromNow: 1,
      })
    })

    it('maps every 12 months to every + everyMonths 12', () => {
      const { expense, note } = mapLoanPrepaymentToFireExpense({
        id: '1',
        label: 'Annual bonus',
        amount: 100_000,
        schedule: 'every',
        everyMonths: 12,
      })
      expect(note).toBeUndefined()
      expect(expense).toMatchObject({
        amount: 100_000,
        frequency: 'every',
        everyMonths: 12,
        inflationPercent: 0,
      })
    })

    it('maps every 6 months exactly (no annualisation)', () => {
      const { expense, note } = mapLoanPrepaymentToFireExpense({
        id: '1',
        label: 'Semi',
        amount: 50_000,
        schedule: 'every',
        everyMonths: 6,
      })
      expect(note).toBeUndefined()
      expect(expense).toMatchObject({
        amount: 50_000,
        frequency: 'every',
        everyMonths: 6,
      })
    })

    it('maps every 1 month to every + everyMonths 1', () => {
      const { expense } = mapLoanPrepaymentToFireExpense({
        id: '1',
        label: 'Extra',
        amount: 5_000,
        schedule: 'every',
        everyMonths: 1,
      })
      expect(expense).toMatchObject({
        amount: 5_000,
        frequency: 'every',
        everyMonths: 1,
      })
    })

    it('maps non-divisor intervals exactly', () => {
      const { expense, note } = mapLoanPrepaymentToFireExpense({
        id: '1',
        label: 'Odd',
        amount: 30_000,
        schedule: 'every',
        everyMonths: 5,
      })
      expect(note).toBeUndefined()
      expect(expense).toMatchObject({
        amount: 30_000,
        frequency: 'every',
        everyMonths: 5,
      })
    })

    it('ignores zero-amount prepays', () => {
      const { expense } = mapLoanPrepaymentToFireExpense({
        id: '1',
        label: 'Empty',
        amount: 0,
        schedule: 'every',
        everyMonths: 12,
      })
      expect(expense).toBeNull()
    })

    it('drops one-time prepays after the loan horizon', () => {
      const { expense } = mapLoanPrepaymentToFireExpense(
        {
          id: '1',
          label: 'Late',
          amount: 100_000,
          schedule: 'after',
          atYear: 20,
          atMonth: 1,
        },
        { durationMonths: 120 },
      )
      expect(expense).toBeNull()
    })

    it('sets endAfter on recurring prepays from loan horizon', () => {
      const { expense } = mapLoanPrepaymentToFireExpense(
        {
          id: '1',
          label: 'Bonus',
          amount: 50_000,
          schedule: 'every',
          everyMonths: 12,
        },
        { durationMonths: 196 },
      )
      expect(expense).toMatchObject({
        frequency: 'every',
        everyMonths: 12,
        endAfterYears: 16,
        endAfterMonths: 4,
      })
    })

    it('builds transfer with EMI + prepay expenses, finite horizon, and summary', () => {
      const transfer = buildLoanEmiToFireTransfer({
        emi: 43_391,
        principal: 5_000_000,
        prepayments: [
          {
            id: 'a',
            label: 'Bonus',
            amount: 100_000,
            schedule: 'every',
            everyMonths: 12,
          },
          {
            id: 'b',
            label: 'Lump',
            amount: 200_000,
            schedule: 'after',
            atYear: 1,
            atMonth: 6,
          },
          {
            id: 'z',
            label: 'Skip',
            amount: 0,
            schedule: 'every',
            everyMonths: 12,
          },
        ],
        monthsToClose: 196,
        tenureMonths: 240,
        totalPrepayments: 1_500_000,
        interestSaved: 400_000,
        prepaymentImpact: 'reduceTenure',
      })
      expect(transfer.target).toBe('fire')
      expect(transfer.source).toBe('loan-emi')
      const expenses = transfer.fields.expenses ?? []
      expect(expenses).toHaveLength(3) // EMI + 2 prepays
      expect(expenses[0]).toMatchObject({
        label: 'Loan EMI',
        amount: 43_391,
        frequency: 'every',
        everyMonths: 1,
        inflationPercent: 0,
        endAfterYears: 16,
        endAfterMonths: 4,
      })
      expect(
        expenses.some(
          (e) =>
            e.frequency === 'every' &&
            e.everyMonths === 12 &&
            e.amount === 100_000 &&
            e.endAfterYears === 16 &&
            e.endAfterMonths === 4,
        ),
      ).toBe(true)
      expect(expenses.some((e) => e.frequency === 'once' && e.amount === 200_000)).toBe(
        true,
      )
      expect(transfer.summary).toMatch(/Loan EMI/)
      expect(transfer.summary).toMatch(/prepayment/)
      expect(transfer.summary).toMatch(/closes early/i)
      expect(transfer.summary).not.toMatch(/Phase A/i)
    })

    it('falls back to tenureMonths when monthsToClose is missing', () => {
      const transfer = buildLoanEmiToFireTransfer({
        emi: 10_000,
        principal: 1_000_000,
        tenureMonths: 240,
      })
      expect(transfer.fields.expenses?.[0]).toMatchObject({
        endAfterYears: 20,
        endAfterMonths: 0,
      })
      expect(transfer.summary).toMatch(/20 years/)
    })

    it('applyFireTransfer appends expense lines with ends', () => {
      const transfer = buildLoanEmiToFireTransfer({
        emi: 10_000,
        principal: 1_000_000,
        monthsToClose: 120,
        tenureMonths: 240,
        prepayments: [
          {
            id: 'a',
            label: 'Bonus',
            amount: 50_000,
            schedule: 'every',
            everyMonths: 12,
          },
        ],
      })
      const next = applyFireTransfer(defaultFireValues, transfer)
      expect(next.expenses.length).toBe(
        defaultFireValues.expenses.length + (transfer.fields.expenses?.length ?? 0),
      )
      const emi = next.expenses.find((e) => e.label === 'Loan EMI')
      expect(emi).toMatchObject({
        frequency: 'every',
        everyMonths: 1,
        endAfterYears: 10,
        endAfterMonths: 0,
      })
      expect(next.expenses.some((e) => e.label.includes('Bonus'))).toBe(true)
    })

    it('preserves endAfter years/months through parse and apply', () => {
      const raw = {
        version: 1 as const,
        source: 'loan-emi' as const,
        target: 'fire' as const,
        createdAt: new Date().toISOString(),
        summary: 'EMI with horizon',
        fields: {
          expenses: [
            {
              label: 'Loan EMI',
              amount: 40_000,
              frequency: 'every',
              everyMonths: 1,
              inflationPercent: 0,
              yearsFromNow: 0,
              endAfterYears: 12,
              endAfterMonths: 6,
            },
          ],
        },
      }
      const parsed = parseToolTransfer(raw)
      expect(parsed?.target).toBe('fire')
      if (parsed?.target !== 'fire') return
      expect(parsed.fields.expenses?.[0]).toMatchObject({
        endAfterYears: 12,
        endAfterMonths: 6,
        everyMonths: 1,
      })
      const next = applyFireTransfer(defaultFireValues, parsed)
      const emi = next.expenses.find((e) => e.label === 'Loan EMI')
      expect(emi).toMatchObject({
        frequency: 'every',
        everyMonths: 1,
        endAfterYears: 12,
        endAfterMonths: 6,
      })
    })
  })
})
