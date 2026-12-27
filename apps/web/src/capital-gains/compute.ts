import { FY_2026_27 } from '../tax-engine/fy2026-27/rules'
import { taxLtcg112A, taxOtherCapitalGains } from '../tax-engine/math'
import { isEquity112AClass, longTermMonthsFor } from './asset-classes'
import { isGrandfatheringEligible } from './grandfathering'
import { applyCapitalLossSetOff, sumLossesByTerm } from './set-off'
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
 * Non-equity STCG special rate sketch (Budget 2024 simplified many assets to 20%).
 * Property/unlisted STCG is often slab rates in law — flagged in notes.
 */
export const OTHER_STCG_RATE = FY_2026_27.otherCapitalGainsRate
/** Non-equity LTCG special rate (12.5%, no 112A exemption). */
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
  if (isEquity112AClass(assetClass)) {
    return term === 'long' ? 'equityLtcg' : 'equityStcg'
  }
  return term === 'long' ? 'otherLtcg' : 'otherStcg'
}

/**
 * Capital gains tax sketch for tax year 2026–27.
 * Aggregates multiple disposals, applies §§70/74 loss set-off, then §112A exemption.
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
      debtMfAcquiredOnOrAfterApr2023: line.debtMfAcquiredOnOrAfterApr2023,
    })
    const term = resolved.term
    const bucket = bucketFor(line.assetClass, term)
    const grandfatheringEligible = isGrandfatheringEligible({
      assetClass: line.assetClass,
      term,
      buyDate: line.buyDate,
    })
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
      forcedShortTerm: resolved.forcedShort,
      longTermMonthsRequired: longTermMonthsFor(line.assetClass) ?? undefined,
      grandfatheringEligible: grandfatheringEligible || undefined,
    }
  })

  let grossEquityStcg = 0
  let grossEquityLtcg = 0
  let grossOtherStcg = 0
  let grossOtherLtcg = 0

  for (const line of lines) {
    const g = Math.max(0, line.netGain)
    switch (line.bucket) {
      case 'equityStcg':
        grossEquityStcg += g
        break
      case 'equityLtcg':
        grossEquityLtcg += g
        break
      case 'otherStcg':
        grossOtherStcg += g
        break
      case 'otherLtcg':
        grossOtherLtcg += g
        break
    }
  }

  grossEquityStcg = roundRupee(grossEquityStcg)
  grossEquityLtcg = roundRupee(grossEquityLtcg)
  grossOtherStcg = roundRupee(grossOtherStcg)
  grossOtherLtcg = roundRupee(grossOtherLtcg)

  const { stcl: currentYearStcl, ltcl: currentYearLtcl } = sumLossesByTerm(lines)

  const { nets, setOff } = applyCapitalLossSetOff({
    gains: {
      equityStcg: grossEquityStcg,
      otherStcg: grossOtherStcg,
      // External 112A gains participate in the equity LTCG pool for set-off + exemption.
      equityLtcg: grossEquityLtcg + otherEquityLtcg,
      otherLtcg: grossOtherLtcg,
    },
    currentYearStcl,
    currentYearLtcl,
    broughtForwardStcl: input.broughtForwardStcl,
    broughtForwardLtcl: input.broughtForwardLtcl,
  })

  const equityStcg = nets.equityStcg
  const otherStcg = nets.otherStcg
  const equityLtcg = nets.equityLtcg
  const otherLtcg = nets.otherLtcg

  const equityLtcgTaxable = Math.max(0, equityLtcg - EQUITY_LTCG_EXEMPTION)
  const equityLtcgExemptionUsed = Math.min(EQUITY_LTCG_EXEMPTION, equityLtcg)

  const taxEquityStcg = taxOtherCapitalGains(equityStcg, EQUITY_STCG_RATE)
  const taxEquityLtcg = taxLtcg112A(equityLtcg, EQUITY_LTCG_RATE, EQUITY_LTCG_EXEMPTION)
  const taxOtherStcg = taxOtherCapitalGains(otherStcg, OTHER_STCG_RATE)
  const taxOtherLtcg = taxOtherCapitalGains(otherLtcg, OTHER_LTCG_RATE)

  const taxBeforeCess = roundRupee(taxEquityStcg + taxEquityLtcg + taxOtherStcg + taxOtherLtcg)
  const cess = roundRupee(taxBeforeCess * cessRate)
  const totalTax = taxBeforeCess + cess

  notes.push(
    'Holding periods: listed equity / equity MF — more than 12 months for LTCG; unlisted shares, property, gold/bonds/other — more than 24 months. Exactly 12/24 months is still short-term.',
  )
  notes.push(
    'Equity (STT) rates: STCG 20% (§111A, now s.196); LTCG 12.5% above ₹1.25 lakh (§112A, now s.198). Non-equity: simplified STCG 20% / LTCG 12.5% (no §112A exemption).',
  )
  notes.push(
    'Loss set-off (§§70/74, now s.108 / s.111): short-term losses against any capital gain; long-term losses only against LTCG. Order: STCL→STCG, then LTCG; LTCL→LTCG. Non-equity LTCG absorbs losses before §112A equity LTCG.',
  )
  notes.push(
    'Non-equity STCG (property, unlisted shares, debt MFs) is taxed at slab rates in law. This tool has no other income, so it shows a flat 20% sketch; send gains to the income tax calculator to tax it at your slab rate.',
  )
  notes.push(
    'Debt/non-equity MF units acquired on/after 1 Apr 2023 are always short-term (Finance Act 2023). Uncheck the flag for older units to use the 24-month test.',
  )
  notes.push(
    '§112A grandfathering: if listed equity / equity MF was bought before 1 Feb 2018 and is long-term, enter Cost as tax COA under §55(2)(ac) (now s.90(7)) — max(actual cost, min(31 Jan 2018 FMV/NAV, sale)), usually from your broker CG report. This tool does not fetch market prices.',
  )
  notes.push(
    'Indexation (legacy) and surcharge are not modelled. Unabsorbed losses may be carried forward up to 8 years under §74 (now s.111); this tool does not schedule them.',
  )
  if (otherEquityLtcg > 0) {
    notes.push(
      'Other equity LTCG this year is included in the §112A pool for set-off and the annual exemption with equity LTCG lines above.',
    )
  }
  if (lines.some((l) => l.forcedShortTerm)) {
    notes.push('At least one debt MF line is forced short-term (acquired on/after 1 Apr 2023).')
  }
  if (lines.some((l) => l.grandfatheringEligible)) {
    notes.push(
      'At least one equity/MF line looks grandfathering-eligible (buy before 1 Feb 2018, long-term). Confirm Cost is the §55(2)(ac) tax COA, not only the raw purchase price.',
    )
  }
  if (setOff.stclAvailable > 0 || setOff.ltclAvailable > 0) {
    notes.push(
      `Set-off applied: STCL used ₹${setOff.stclUsedAgainstStcg + setOff.stclUsedAgainstLtcg} (of ₹${setOff.stclAvailable}); LTCL used ₹${setOff.ltclUsedAgainstLtcg} (of ₹${setOff.ltclAvailable}).`,
    )
  }
  if (setOff.stclUnabsorbed > 0 || setOff.ltclUnabsorbed > 0) {
    notes.push(
      `Unabsorbed capital losses (carry-forward eligible): STCL ₹${setOff.stclUnabsorbed}, LTCL ₹${setOff.ltclUnabsorbed}.`,
    )
  }

  return {
    financialYear: FY_2026_27.financialYear,
    assessmentYear: FY_2026_27.assessmentYear,
    lines,
    grossEquityStcg,
    grossEquityLtcg,
    grossOtherStcg,
    grossOtherLtcg,
    equityStcg,
    equityLtcg,
    otherStcg,
    otherLtcg,
    ltcg112AExemption: EQUITY_LTCG_EXEMPTION,
    equityLtcgTaxable: roundRupee(equityLtcgTaxable),
    equityLtcgExemptionUsed: roundRupee(equityLtcgExemptionUsed),
    setOff,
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

/** Months required for LTCG; null if asset is always short-term under current flags. */
export function longTermMonths(assetClass: CapitalAssetClass): number {
  return longTermMonthsFor(assetClass) ?? 24
}

export function suggestedTerm(assetClass: CapitalAssetClass, holdingMonths: number): HoldingTerm {
  const m = clampNonNeg(holdingMonths)
  const need = longTermMonthsFor(assetClass)
  if (need == null) return 'short'
  // s.2(42A): long-term only if held for more than N months (exactly N is still short).
  return m > need ? 'long' : 'short'
}

function parseIsoDate(iso: string | null | undefined): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const d = new Date(`${iso}T00:00:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

export function holdingDaysBetween(buyIso: string, sellIso: string): number | null {
  const buy = parseIsoDate(buyIso)
  const sell = parseIsoDate(sellIso)
  if (!buy || !sell || sell < buy) return null
  return Math.floor((sell.getTime() - buy.getTime()) / 86_400_000)
}

export function isLongTermByDates(
  assetClass: CapitalAssetClass,
  buyIso: string,
  sellIso: string,
): boolean | null {
  const need = longTermMonthsFor(assetClass)
  if (need == null) return false
  const buy = parseIsoDate(buyIso)
  const sell = parseIsoDate(sellIso)
  if (!buy || !sell || sell < buy) return null
  const threshold = new Date(buy)
  threshold.setMonth(threshold.getMonth() + need)
  // Exactly N months is still short-term; long-term starts the day after the anniversary.
  return sell.getTime() > threshold.getTime()
}

export function resolveHoldingTerm(input: {
  assetClass: CapitalAssetClass
  termMode: TermMode
  manualTerm: HoldingTerm
  buyDate?: string | null
  sellDate?: string | null
  debtMfAcquiredOnOrAfterApr2023?: boolean
}): { term: HoldingTerm; holdingDays?: number; fromDates: boolean; forcedShort?: boolean } {
  // Debt MF acquired on/after 1 Apr 2023: always short-term (Finance Act 2023).
  if (input.assetClass === 'debtMf' && (input.debtMfAcquiredOnOrAfterApr2023 ?? true)) {
    const days =
      input.buyDate && input.sellDate
        ? (holdingDaysBetween(input.buyDate, input.sellDate) ?? undefined)
        : undefined
    return { term: 'short', holdingDays: days, fromDates: false, forcedShort: true }
  }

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

export { ASSET_CLASS_META, ASSET_CLASS_OPTIONS, isEquity112AClass } from './asset-classes'
