import { z } from 'zod'
import { resolveHoldingTerm, type CapitalGainsInput } from '@/capital-gains'

const moneyField = z
  .number({ error: 'Enter a valid amount' })
  .min(0, 'Cannot be negative')
  .max(1_000_000_000, 'Amount is too large')
  .finite()

const isoDate = z
  .string()
  .refine((s) => s === '' || /^\d{4}-\d{2}-\d{2}$/.test(s), 'Use YYYY-MM-DD')

/** Asset classes matching post–Budget 2024 / FA 2023 holding-period buckets. */
export const assetClassSchema = z.enum([
  'listedEquityStt',
  'equityOrientedMf',
  'unlistedShares',
  'immovableProperty',
  'goldBondsOther',
  'debtMf',
])

export const capitalGainLineSchema = z.object({
  id: z.string(),
  label: z.string(),
  assetClass: assetClassSchema,
  /** Manual ST/LT; overwritten automatically when both buy & sell dates are set. */
  term: z.enum(['short', 'long']),
  buyDate: isoDate,
  sellDate: isoDate,
  saleValue: moneyField,
  costOfAcquisition: moneyField,
  transferExpenses: moneyField,
  /**
   * Debt MF only: units acquired on/after 1 Apr 2023 are always short-term.
   * Defaults true; set false for legacy units (24-month LTCG test).
   */
  debtMfAcquiredOnOrAfterApr2023: z.boolean(),
})

export const capitalGainsFormSchema = z.object({
  lines: z.array(capitalGainLineSchema).min(1),
  otherEquityLtcgThisYear: moneyField,
  /** Brought-forward STCL (§74) — set off against any capital gain. */
  broughtForwardStcl: moneyField,
  /** Brought-forward LTCL (§74) — set off against LTCG only. */
  broughtForwardLtcl: moneyField,
})

export type CapitalGainsFormValues = z.infer<typeof capitalGainsFormSchema>
export type CapitalGainLineForm = z.infer<typeof capitalGainLineSchema>

export function newGainLine(): CapitalGainLineForm {
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `line-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
  return {
    id,
    label: '',
    assetClass: 'listedEquityStt',
    term: 'long',
    buyDate: '',
    sellDate: '',
    saleValue: 500_000,
    costOfAcquisition: 300_000,
    transferExpenses: 0,
    debtMfAcquiredOnOrAfterApr2023: true,
  }
}

export const defaultCapitalGainsValues: CapitalGainsFormValues = {
  lines: [newGainLine()],
  otherEquityLtcgThisYear: 0,
  broughtForwardStcl: 0,
  broughtForwardLtcl: 0,
}

/** Both buy and sell dates present and form a valid range. */
export function hasBothDates(buyDate: string, sellDate: string): boolean {
  return Boolean(
    buyDate &&
      sellDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(buyDate) &&
      /^\d{4}-\d{2}-\d{2}$/.test(sellDate) &&
      sellDate >= buyDate,
  )
}

export function toCapitalGainsInput(values: CapitalGainsFormValues): CapitalGainsInput {
  return {
    lines: values.lines.map((l) => {
      const useDates = hasBothDates(l.buyDate, l.sellDate)
      const debtFlag =
        l.assetClass === 'debtMf' ? l.debtMfAcquiredOnOrAfterApr2023 : undefined
      const resolved = resolveHoldingTerm({
        assetClass: l.assetClass,
        termMode: useDates ? 'dates' : 'manual',
        manualTerm: l.term,
        buyDate: l.buyDate || null,
        sellDate: l.sellDate || null,
        debtMfAcquiredOnOrAfterApr2023: debtFlag,
      })
      return {
        id: l.id,
        label: l.label,
        assetClass: l.assetClass,
        term: resolved.term,
        saleValue: l.saleValue,
        costOfAcquisition: l.costOfAcquisition,
        transferExpenses: l.transferExpenses,
        buyDate: l.buyDate || undefined,
        sellDate: l.sellDate || undefined,
        termMode: useDates ? 'dates' : 'manual',
        debtMfAcquiredOnOrAfterApr2023: debtFlag,
      }
    }),
    otherEquityLtcgThisYear: values.otherEquityLtcgThisYear,
    broughtForwardStcl: values.broughtForwardStcl,
    broughtForwardLtcl: values.broughtForwardLtcl,
  }
}
