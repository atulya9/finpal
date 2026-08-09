import type {
  RebateConfig,
  SlabTaxBreakdown,
  SurchargeBracket,
  TaxSlab,
} from './types'

/** Round to nearest rupee (Indian tax computations typically use whole rupees). */
export function roundRupee(amount: number): number {
  return Math.round(amount)
}

export function clampNonNegative(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0
  return n
}

/** Finite number including negatives (house-property / business net). Invalid → 0. */
export function finiteOrZero(n: number): number {
  if (!Number.isFinite(n)) return 0
  return n
}

/** Progressive slab tax on `taxableIncome`. */
export function taxFromSlabs(
  taxableIncome: number,
  slabs: TaxSlab[],
): { tax: number; breakdown: SlabTaxBreakdown[] } {
  const income = clampNonNegative(taxableIncome)
  const breakdown: SlabTaxBreakdown[] = []
  let tax = 0

  for (const slab of slabs) {
    const upper = slab.to ?? Number.POSITIVE_INFINITY
    if (income <= slab.from) {
      breakdown.push({
        from: slab.from,
        to: slab.to ?? null,
        rate: slab.rate,
        taxableInSlab: 0,
        taxInSlab: 0,
      })
      continue
    }

    const taxableInSlab = Math.min(income, upper) - slab.from
    const taxInSlab = taxableInSlab * slab.rate
    tax += taxInSlab
    breakdown.push({
      from: slab.from,
      to: slab.to ?? null,
      rate: slab.rate,
      taxableInSlab,
      taxInSlab: roundRupee(taxInSlab),
    })
  }

  return { tax: roundRupee(tax), breakdown }
}

/**
 * Section 87A rebate for resident individuals (including RNOR).
 * Full rebate (capped) only when taxable income ≤ maxIncome.
 */
export function computeRebate87A(
  taxBeforeRebate: number,
  taxableIncome: number,
  config: RebateConfig,
  isResidentForRebate: boolean,
): number {
  if (!isResidentForRebate) return 0
  if (taxableIncome > config.maxIncome) return 0
  return Math.min(taxBeforeRebate, config.maxAmount)
}

/**
 * Marginal relief when income just exceeds the 87A threshold under the new regime.
 * Tax (before cess) cannot exceed (taxableIncome − rebateMaxIncome).
 */
export function apply87AMarginalRelief(
  taxAfterRebate: number,
  taxableIncome: number,
  config: RebateConfig,
  enabled: boolean,
): number {
  if (!enabled) return taxAfterRebate
  if (taxableIncome <= config.maxIncome) return taxAfterRebate
  const excessIncome = taxableIncome - config.maxIncome
  return Math.min(taxAfterRebate, excessIncome)
}

/** Surcharge rate for a given total income and regime brackets. */
export function surchargeRateForIncome(
  totalIncome: number,
  brackets: SurchargeBracket[],
): number {
  let rate = 0
  for (const b of brackets) {
    if (totalIncome > b.above) rate = b.rate
  }
  return rate
}

/**
 * Surcharge with threshold marginal relief:
 * tax+surcharge on income I must not exceed
 * (tax+surcharge at threshold) + (I − threshold).
 *
 * At exact threshold T, surcharge uses the rate for income ≤ T
 * (i.e. the highest bracket with above < T, or 0 if none).
 */
export function computeSurcharge(
  taxAfterRebate: number,
  totalIncome: number,
  brackets: SurchargeBracket[],
  computeTaxAtIncome: (income: number) => number,
): number {
  const rate = surchargeRateForIncome(totalIncome, brackets)
  if (rate === 0 || taxAfterRebate === 0) return 0

  let surcharge = roundRupee(taxAfterRebate * rate)

  const applicable = [...brackets].filter((b) => totalIncome > b.above).pop()
  if (!applicable) return 0

  const threshold = applicable.above
  const taxAtThreshold = computeTaxAtIncome(threshold)
  const rateAtThreshold = surchargeRateForIncome(threshold, brackets)
  const surchargeAtThreshold = roundRupee(taxAtThreshold * rateAtThreshold)
  const maxPayable = taxAtThreshold + surchargeAtThreshold + (totalIncome - threshold)
  const withoutRelief = taxAfterRebate + surcharge
  if (withoutRelief > maxPayable) {
    surcharge = Math.max(0, roundRupee(maxPayable - taxAfterRebate))
  }

  return surcharge
}

export function computeCess(taxPlusSurcharge: number, cessRate: number): number {
  return roundRupee(taxPlusSurcharge * cessRate)
}

/** LTCG u/s 112A: rate on gains above annual exemption. */
export function taxLtcg112A(
  gains: number,
  rate: number,
  exemption: number,
): number {
  const taxable = Math.max(0, clampNonNegative(gains) - exemption)
  return roundRupee(taxable * rate)
}

/** Other capital gains at a flat special rate (simplified). */
export function taxOtherCapitalGains(gains: number, rate: number): number {
  return roundRupee(clampNonNegative(gains) * rate)
}
