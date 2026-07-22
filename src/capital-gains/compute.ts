import { FY_2026_27 } from '@/tax-engine/fy2026-27/rules'
import { taxLtcg112A, taxOtherCapitalGains } from '@/tax-engine/math'
import type {
  CapitalAssetClass,
  CapitalGainLine,
  CapitalGainLineResult,
  CapitalGainsBreakdown,
  CapitalGainsInput,
  HoldingTerm,
  TermMode,
} from './types'

/** STCG u/s 111A (listed equity / equity MF with STT) — post Budget 2024. */
export const EQUITY_STCG_RATE = 0.2
/** LTCG u/s 112A rate. */
export const EQUITY_LTCG_RATE = FY_2026_27.ltcg112A.rate
/** Annual exemption under 112A. */
export const EQUITY_LTCG_EXEMPTION = FY_2026_27.ltcg112A.exemption
/**
 * Simplified rates for non-112A assets (debt MF, gold, etc. after indexation removal).
 * STCG often slab rates in law — we use a flat special-rate sketch aligned with the tax engine.
 */
export const OTHER_STCG_RATE = FY_2026_27.otherCapitalGainsRate
export const OTHER_LTCG_RATE = 0.125

function clampNonNeg(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0
  return n
}

function roundRupee(n: number): number {
  return Math.round(n)
}

function netGain(line: CapitalGainLine): number {
  return roundRupee(
    clampNonNeg(line.saleValue) -
      clampNonNeg(line.costOfAcquisition) -
      clampNonNeg(line.transferExpenses),
  )
}

function bucketFor(
  assetClass: CapitalAssetClass,
  term: HoldingTerm,
): CapitalGainLineResult['bucket'] {
  if (assetClass === 'listedEquityStt') {
    return term === 'long' ? 'equityLtcg' : 'equityStcg'
  }
  return term === 'long' ? 'otherLtcg' : 'otherStcg'
}

/**
 * Capital gains tax sketch for FY 2026–27.
 * Aggregates multiple disposals; applies §112A exemption once across equity LTCG.
 */
export function computeCapitalGains(input: CapitalGainsInput): CapitalGainsBreakdown {
  const notes: string[] = []
  const cessRate = input.cessRate ?? FY_2026_27.cessRate
  const otherEquityLtcg = roundRupee(clampNonNeg(input.otherEquityLtcgThisYear))

  const lines: CapitalGainLineResult[] = (input.lines ?? []).map((line) => {
    const gain = netGain(line)
    const resolved = resolveHoldingTerm({
      assetClass: line.assetClass,
      termMode: line.termMode ?? 'manual',
      manualTerm: line.term,
      buyDate: line.buyDate ?? null,
      sellDate: line.sellDate ?? null,
    })
    const term = resolved.term
    const bucket = bucketFor(line.assetClass, term)
    return {
      id: line.id,
      label: line.label?.trim() || 'Disposal',
      assetClass: line.assetClass,
      term,
      saleValue: roundRupee(clampNonNeg(line.saleValue)),
      costOfAcquisition: roundRupee(clampNonNeg(line.costOfAcquisition)),
      transferExpenses: roundRupee(clampNonNeg(line.transferExpenses)),
      netGain: gain,
      bucket,
      termMode: line.termMode,
      buyDate: line.buyDate,
      sellDate: line.sellDate,
      holdingDays: resolved.holdingDays,
    }
  })

  let equityStcg = 0
  let equityLtcg = 0
  let otherStcg = 0
  let otherLtcg = 0

  for (const line of lines) {
    // Only positive gains enter tax pools in this MVP (losses not set-off modelled).
    const g = Math.max(0, line.netGain)
    switch (line.bucket) {
      case 'equityStcg':
        equityStcg += g
        break
      case 'equityLtcg':
        equityLtcg += g
        break
      case 'otherStcg':
        otherStcg += g
        break
      case 'otherLtcg':
        otherLtcg += g
        break
    }
  }

  equityStcg = roundRupee(equityStcg)
  equityLtcg = roundRupee(equityLtcg)
  otherStcg = roundRupee(otherStcg)
  otherLtcg = roundRupee(otherLtcg)

  const equityLtcgPool = equityLtcg + otherEquityLtcg
  const equityLtcgTaxable = Math.max(0, equityLtcgPool - EQUITY_LTCG_EXEMPTION)
  const equityLtcgExemptionUsed = Math.min(EQUITY_LTCG_EXEMPTION, equityLtcgPool)

  const taxEquityStcg = taxOtherCapitalGains(equityStcg, EQUITY_STCG_RATE)
  const taxEquityLtcg = taxLtcg112A(equityLtcgPool, EQUITY_LTCG_RATE, EQUITY_LTCG_EXEMPTION)
  const taxOtherStcg = taxOtherCapitalGains(otherStcg, OTHER_STCG_RATE)
  const taxOtherLtcg = taxOtherCapitalGains(otherLtcg, OTHER_LTCG_RATE)

  const taxBeforeCess = roundRupee(
    taxEquityStcg + taxEquityLtcg + taxOtherStcg + taxOtherLtcg,
  )
  const cess = roundRupee(taxBeforeCess * cessRate)
  const totalTax = taxBeforeCess + cess

  notes.push(
    'FY 2026–27 rates: equity STCG (111A) 20%; equity LTCG (112A) 12.5% above ₹1.25 lakh exemption.',
  )
  notes.push(
    'Listed equity / equity MF assumes STT is paid. Holding: short < 12 months, long ≥ 12 months.',
  )
  notes.push(
    '“Other assets” use simplified special rates (STCG 20%, LTCG 12.5%) — actual treatment (e.g. property, unlisted, slab-rate STCG) may differ.',
  )
  notes.push(
    'Loss set-off, indexation (legacy), grandfathering, and surcharge on CG are not modelled here.',
  )
  if (otherEquityLtcg > 0) {
    notes.push(
      'Other equity LTCG this year is included in the §112A exemption pool with gains from the lines above.',
    )
  }
  if (lines.some((l) => l.netGain < 0)) {
    notes.push(
      'Negative net results are treated as losses and excluded from taxable pools in this MVP (no set-off engine).',
    )
  }

  return {
    financialYear: FY_2026_27.financialYear,
    assessmentYear: FY_2026_27.assessmentYear,
    lines,
    equityStcg,
    equityLtcg,
    otherStcg,
    otherLtcg,
    ltcg112AExemption: EQUITY_LTCG_EXEMPTION,
    equityLtcgTaxable: roundRupee(equityLtcgTaxable),
    equityLtcgExemptionUsed: roundRupee(equityLtcgExemptionUsed),
    taxEquityStcg,
    taxEquityLtcg,
    taxOtherStcg,
    taxOtherLtcg,
    taxBeforeCess,
    cess,
    totalTax,
    rates: {
      equityStcg: EQUITY_STCG_RATE,
      equityLtcg: EQUITY_LTCG_RATE,
      otherStcg: OTHER_STCG_RATE,
      otherLtcg: OTHER_LTCG_RATE,
      cess: cessRate,
    },
    notes,
  }
}

/** Months threshold: equity 12, other assets 24 (simplified). */
export function longTermMonths(assetClass: CapitalAssetClass): number {
  return assetClass === 'listedEquityStt' ? 12 : 24
}

/** Suggested holding term for UI helper from whole months held. */
export function suggestedTerm(
  assetClass: CapitalAssetClass,
  holdingMonths: number,
): HoldingTerm {
  const m = clampNonNeg(holdingMonths)
  return m >= longTermMonths(assetClass) ? 'long' : 'short'
}

function parseIsoDate(iso: string | null | undefined): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const d = new Date(`${iso}T00:00:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Calendar days from buy to sell (sell − buy). */
export function holdingDaysBetween(buyIso: string, sellIso: string): number | null {
  const buy = parseIsoDate(buyIso)
  const sell = parseIsoDate(sellIso)
  if (!buy || !sell || sell < buy) return null
  return Math.floor((sell.getTime() - buy.getTime()) / 86_400_000)
}

/**
 * Long-term if sell date is on or after buy + N calendar months
 * (12 for listed equity / equity MF, 24 for other in this MVP).
 */
export function isLongTermByDates(
  assetClass: CapitalAssetClass,
  buyIso: string,
  sellIso: string,
): boolean | null {
  const buy = parseIsoDate(buyIso)
  const sell = parseIsoDate(sellIso)
  if (!buy || !sell || sell < buy) return null
  const threshold = new Date(buy)
  threshold.setMonth(threshold.getMonth() + longTermMonths(assetClass))
  return sell.getTime() >= threshold.getTime()
}

export function resolveHoldingTerm(input: {
  assetClass: CapitalAssetClass
  termMode: TermMode
  manualTerm: HoldingTerm
  buyDate?: string | null
  sellDate?: string | null
}): { term: HoldingTerm; holdingDays?: number; fromDates: boolean } {
  if (input.termMode === 'dates' && input.buyDate && input.sellDate) {
    const long = isLongTermByDates(input.assetClass, input.buyDate, input.sellDate)
    const days = holdingDaysBetween(input.buyDate, input.sellDate)
    if (long != null) {
      return {
        term: long ? 'long' : 'short',
        holdingDays: days ?? undefined,
        fromDates: true,
      }
    }
  }
  return { term: input.manualTerm, fromDates: false }
}
