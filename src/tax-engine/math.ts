import type {
  FinancialYearRules,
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
 * Section 87A rebate for resident individuals.
 * Full rebate (capped) only when taxable income ≤ maxIncome.
 */
export function computeRebate87A(
  taxBeforeRebate: number,
  taxableIncome: number,
  config: RebateConfig,
  isResident: boolean,
): number {
  if (!isResident) return 0
  if (taxableIncome > config.maxIncome) return 0
  return Math.min(taxBeforeRebate, config.maxAmount)
}

/**
 * Marginal relief when income just exceeds the 87A threshold under the new regime.
 * Tax (before cess) cannot exceed (taxableIncome − rebateMaxIncome).
 * See ClearTax / standard practice for incomes slightly above ₹12 lakh.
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
 * tax+surcharge on income I must not exceed tax(threshold) + (I − threshold).
 */
export function computeSurcharge(
  taxAfterRebate: number,
  totalIncome: number,
  brackets: SurchargeBracket[],
  rules: FinancialYearRules,
  regime: 'old' | 'new',
  computeTaxAtIncome: (income: number) => number,
): number {
  const rate = surchargeRateForIncome(totalIncome, brackets)
  if (rate === 0 || taxAfterRebate === 0) return 0

  let surcharge = roundRupee(taxAfterRebate * rate)

  // Apply marginal relief at the highest threshold that income exceeds.
  const applicable = [...brackets].filter((b) => totalIncome > b.above).pop()
  if (!applicable) return 0

  const threshold = applicable.above
  const taxAtThreshold = computeTaxAtIncome(threshold)
  // Tax at threshold has no surcharge (threshold itself is not "above").
  const maxPayable = taxAtThreshold + (totalIncome - threshold)
  const withoutRelief = taxAfterRebate + surcharge
  if (withoutRelief > maxPayable) {
    surcharge = Math.max(0, roundRupee(maxPayable - taxAfterRebate))
  }

  // Silence unused — reserved if we need regime-specific tweaks later.
  void rules
  void regime

  return surcharge
}

export function computeCess(taxPlusSurcharge: number, cessRate: number): number {
  return roundRupee(taxPlusSurcharge * cessRate)
}
