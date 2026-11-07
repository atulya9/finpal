import { computeChapterVia, computeSalaryExemptions, computeSection80Ccd2 } from './deductions'
import { getRules } from './fy2026-27/rules'
import {
  apply87AMarginalRelief,
  clampNonNegative,
  finiteOrZero,
  computeCess,
  computeRebate87A,
  computeSurcharge,
  surchargeRateForIncome,
  roundRupee,
  taxFromSlabs,
  taxLtcg112A,
  taxOtherCapitalGains,
} from './math'
import type {
  AgeCategory,
  RegimeComparison,
  ResidentialStatus,
  TaxInput,
  TaxRegime,
  TaxResult,
} from './types'

function resolveAge(age?: AgeCategory): AgeCategory {
  return age ?? 'below60'
}

function resolveResidency(status?: ResidentialStatus): ResidentialStatus {
  return status ?? 'resident'
}

/** Resident and RNOR qualify for §87A; non-residents do not. */
export function isResidentFor87A(status: ResidentialStatus): boolean {
  return status === 'resident' || status === 'rnor'
}

function getSlabs(regime: TaxRegime, age: AgeCategory, financialYear: string) {
  const rules = getRules(financialYear)
  return regime === 'new' ? rules.slabs.new : rules.slabs.old[age]
}

/**
 * Compute income tax for an individual under old or new regime.
 * Pure function — safe to call from UI, workers, or tests.
 */
export function computeTax(input: TaxInput): TaxResult {
  const financialYear = input.financialYear ?? '2026-27'
  const rules = getRules(financialYear)
  const regime = input.regime
  const ageCategory = resolveAge(input.ageCategory)
  const residentialStatus = resolveResidency(input.residentialStatus)
  const notes: string[] = []

  const salaryIncome = clampNonNegative(input.salaryIncome ?? 0)
  const otherIncome = clampNonNegative(input.otherIncome ?? 0)
  const housePropertyIncome = finiteOrZero(input.housePropertyIncome ?? 0)
  const businessIncome = finiteOrZero(input.businessIncome ?? 0)
  const ltcg112A = clampNonNegative(input.ltcg112A ?? 0)
  const otherCapitalGains = clampNonNegative(input.otherCapitalGains ?? 0)
  const slabCapitalGains = clampNonNegative(input.slabCapitalGains ?? 0)

  if (housePropertyIncome !== 0) {
    notes.push(
      housePropertyIncome < 0
        ? 'House property loss is taken as the net figure you entered (no automatic 30% / interest / ₹2 lakh SOP set-off cap).'
        : 'House property income is taken as the net figure you entered (no automatic 30% / interest adjustment).',
    )
  }
  if (businessIncome !== 0) {
    notes.push(
      businessIncome < 0
        ? 'Business/profession loss is taken as the net figure you entered (simplified — no automatic set-off limits).'
        : 'Business/profession income is taken as the net taxable figure you entered (simplified).',
    )
  }

  const salaryEx = computeSalaryExemptions({
    hra: input.hra,
    ltaExemption: input.ltaExemption,
    professionalTax: input.professionalTax,
    otherExemptions: input.otherSalaryExemptions,
  })

  const chapterVia = computeChapterVia({
    section80C: input.section80C,
    section80Ccd1b: input.section80Ccd1b,
    section80DSelf: input.section80DSelf,
    section80DParents: input.section80DParents,
    section80DParentsSenior: input.section80DParentsSenior,
    section80E: input.section80E,
    section80G: input.section80G,
    section80Tta: input.section80Tta,
    section80Ttb: input.section80Ttb,
    section80Other: (input.section80Other ?? 0) + (input.deductions ?? 0),
    ageCategory,
  })

  const salaryFor80Ccd2 = clampNonNegative(input.salaryFor80Ccd2 ?? 0)
  const ccd2 = computeSection80Ccd2(input.section80Ccd2, salaryFor80Ccd2, {
    regime,
    employerKind: input.employerKind ?? 'private',
  })

  let salaryExemptionsApplied = 0
  let hraExemption = 0
  let chapterViaApplied = 0
  let section80Ccd2Applied = 0

  if (regime === 'old') {
    salaryExemptionsApplied = Math.min(salaryEx.total, salaryIncome)
    hraExemption = salaryEx.hra
    chapterViaApplied = chapterVia.total
    section80Ccd2Applied = ccd2.amount
    notes.push(...chapterVia.notes)
    notes.push(...ccd2.notes)
    if (salaryEx.hra > 0) {
      notes.push(
        `HRA exemption of ₹${salaryEx.hra.toLocaleString('en-IN')} under §10(13A) (now Sch. III (11)).`,
      )
    }
    if (salaryEx.lta > 0) {
      notes.push(`LTA exemption of ₹${salaryEx.lta.toLocaleString('en-IN')}.`)
    }
    if (salaryEx.professionalTax > 0) {
      notes.push(
        `Professional tax of ₹${salaryEx.professionalTax.toLocaleString('en-IN')} under §16(iii) (now s.19(1)).`,
      )
    }
    if (chapterViaApplied > 0) {
      notes.push(
        `Chapter VI-A deductions of ₹${chapterViaApplied.toLocaleString('en-IN')} applied (old regime).`,
      )
    }
    if (section80Ccd2Applied > 0) {
      notes.push(
        `Employer NPS under §80CCD(2) (now s.124(1)) of ₹${section80Ccd2Applied.toLocaleString('en-IN')} applied.`,
      )
    }
  } else {
    // New regime: HRA/LTA/PT/most VIA ignored; 80CCD(2) allowed
    section80Ccd2Applied = ccd2.amount
    notes.push(...ccd2.notes)
    const claimedOldOnly = salaryEx.total > 0 || chapterVia.total > 0 || (input.deductions ?? 0) > 0
    if (claimedOldOnly) {
      notes.push(
        'HRA, LTA, professional tax, and most Chapter VI-A (now Chapter VIII) deductions (§80C, §80D, etc.) are not available under the new tax regime and were ignored.',
      )
    }
    if (section80Ccd2Applied > 0) {
      notes.push(
        `Employer NPS under §80CCD(2) (now s.124(1)) of ₹${section80Ccd2Applied.toLocaleString('en-IN')} applied (allowed under new regime).`,
      )
    }
  }

  const salaryAfterExemptions = Math.max(0, salaryIncome - salaryExemptionsApplied)
  const applySd = input.applyStandardDeduction ?? salaryIncome > 0
  const sdLimit = regime === 'new' ? rules.standardDeduction.new : rules.standardDeduction.old
  const standardDeductionApplied = applySd ? Math.min(salaryAfterExemptions, sdLimit) : 0
  if (applySd && salaryIncome > 0) {
    notes.push(
      `Standard deduction of ₹${standardDeductionApplied.toLocaleString('en-IN')} applied under ${regime} regime.`,
    )
  }

  const grossOrdinaryIncome = roundRupee(
    salaryIncome + otherIncome + housePropertyIncome + businessIncome + slabCapitalGains,
  )
  const capitalGainsIncome = roundRupee(ltcg112A + otherCapitalGains)

  const ordinaryTaxableIncome = Math.max(
    0,
    roundRupee(
      salaryAfterExemptions +
        otherIncome +
        slabCapitalGains +
        housePropertyIncome +
        businessIncome -
        standardDeductionApplied -
        chapterViaApplied -
        section80Ccd2Applied,
    ),
  )

  // Total income for 87A threshold / surcharge base (includes special-rate heads)
  const totalIncomeForThresholds = ordinaryTaxableIncome + capitalGainsIncome

  const slabs = getSlabs(regime, ageCategory, financialYear)
  const { tax: taxOnOrdinaryIncome, breakdown: slabBreakdown } = taxFromSlabs(
    ordinaryTaxableIncome,
    slabs,
  )

  const taxOnLtcg112A = taxLtcg112A(ltcg112A, rules.ltcg112A.rate, rules.ltcg112A.exemption)
  const taxOnOtherCg = taxOtherCapitalGains(otherCapitalGains, rules.otherCapitalGainsRate)
  const taxOnCapitalGains = taxOnLtcg112A + taxOnOtherCg

  if (ltcg112A > 0) {
    notes.push(
      `LTCG under §112A (now s.198): ${(rules.ltcg112A.rate * 100).toFixed(1)}% on gains above ₹${rules.ltcg112A.exemption.toLocaleString('en-IN')} (tax ₹${taxOnLtcg112A.toLocaleString('en-IN')}).`,
    )
  }
  if (slabCapitalGains > 0) {
    notes.push(
      `Non-equity STCG of ₹${slabCapitalGains.toLocaleString('en-IN')} taxed at your slab rate (no automatic loss set-off).`,
    )
  }
  if (otherCapitalGains > 0) {
    notes.push(
      `Other capital gains: simplified ${rules.otherCapitalGainsRate * 100}% special rate (tax ₹${taxOnOtherCg.toLocaleString('en-IN')}). Other LTCG is usually 12.5%; enter non-equity STCG separately so it is taxed at slab rates.`,
    )
  }

  // 87A applies to tax on ordinary income only when total income ≤ limit
  const rebateConfig = rules.rebate[regime]
  const residentForRebate = isResidentFor87A(residentialStatus)
  let rebate87A = computeRebate87A(
    taxOnOrdinaryIncome,
    totalIncomeForThresholds,
    rebateConfig,
    residentForRebate,
  )

  let taxOrdinaryAfterRebate = Math.max(0, taxOnOrdinaryIncome - rebate87A)

  if (regime === 'new' && residentForRebate) {
    const relieved = apply87AMarginalRelief(
      taxOrdinaryAfterRebate,
      totalIncomeForThresholds,
      rebateConfig,
      true,
    )
    // Marginal relief is on total tax vs excess income — apply to ordinary+CG stack carefully.
    // Standard practice: total tax (incl special) after relief cannot exceed excess over threshold.
    // Simplified: apply relief to ordinary tax only, then re-cap total.
    if (relieved < taxOrdinaryAfterRebate) {
      notes.push(
        'Marginal relief applied so tax does not exceed income above the ₹12 lakh rebate threshold.',
      )
      taxOrdinaryAfterRebate = relieved
    }
    // If CG tax exists and total still high just above 12L, cap combined tax before surcharge
    if (totalIncomeForThresholds > rebateConfig.maxIncome) {
      const excess = totalIncomeForThresholds - rebateConfig.maxIncome
      const combined = taxOrdinaryAfterRebate + taxOnCapitalGains
      if (combined > excess) {
        // Prefer reducing ordinary tax first (already relieved); then CG if needed
        const maxOrdinary = Math.max(0, excess - taxOnCapitalGains)
        if (taxOrdinaryAfterRebate > maxOrdinary) {
          taxOrdinaryAfterRebate = maxOrdinary
        }
      }
    }
  }

  if (rebate87A > 0) {
    notes.push(
      `Rebate under §87A (now s.156) of ₹${rebate87A.toLocaleString('en-IN')} applied on slab tax.`,
    )
  }

  const taxAfterRebate = taxOrdinaryAfterRebate + taxOnCapitalGains
  const taxBeforeRebate = taxOnOrdinaryIncome + taxOnCapitalGains

  let surcharge = computeSurcharge(
    taxAfterRebate,
    totalIncomeForThresholds,
    rules.surcharge[regime],
    (incomeAtThreshold) => {
      // Approximate tax at threshold as slab tax on ordinary only (CG not re-modeled at threshold)
      const ordinaryAt = Math.min(ordinaryTaxableIncome, incomeAtThreshold)
      const { tax } = taxFromSlabs(ordinaryAt, slabs)
      const r = computeRebate87A(tax, incomeAtThreshold, rebateConfig, residentForRebate)
      return Math.max(0, tax - r)
    },
  )

  // Bands above 15% (25% / 37%) are tested on income excluding special-rate
  // capital gains, and surcharge on capital-gains tax itself never exceeds 15%.
  // Threshold relief above is an upper bound too, so keep whichever is lower.
  const surchargeRate = surchargeRateForIncome(totalIncomeForThresholds, rules.surcharge[regime])
  const cap = rules.capitalGainsSurchargeCap
  const cgSurchargeRate = Math.min(surchargeRate, cap)
  const ordinarySurchargeRate = Math.max(
    cgSurchargeRate,
    surchargeRateForIncome(ordinaryTaxableIncome, rules.surcharge[regime]),
  )
  if (taxOnCapitalGains > 0 && cgSurchargeRate < surchargeRate) {
    const split = roundRupee(
      taxOrdinaryAfterRebate * ordinarySurchargeRate + taxOnCapitalGains * cgSurchargeRate,
    )
    if (split < surcharge) {
      surcharge = split
      notes.push(
        `Surcharge on capital-gains tax capped at ${cgSurchargeRate * 100}%; other tax at ${ordinarySurchargeRate * 100}% (bands above 15% exclude capital gains). Dividends are not capped here.`,
      )
    }
  }

  if (surcharge > 0) {
    notes.push(`Surcharge of ₹${surcharge.toLocaleString('en-IN')} applied.`)
  }

  const cess = computeCess(taxAfterRebate + surcharge, rules.cessRate)
  const totalTax = taxAfterRebate + surcharge + cess

  const deductionsApplied = chapterViaApplied + section80Ccd2Applied

  return {
    financialYear: rules.financialYear,
    assessmentYear: rules.assessmentYear,
    regime,
    ageCategory,
    residentialStatus,
    grossOrdinaryIncome,
    capitalGainsIncome,
    grossTotalIncome: grossOrdinaryIncome + capitalGainsIncome,
    salaryExemptionsApplied,
    hraExemption,
    standardDeductionApplied,
    chapterViaApplied,
    section80Ccd2Applied,
    deductionsApplied,
    ordinaryTaxableIncome,
    taxableIncome: totalIncomeForThresholds,
    taxOnOrdinaryIncome,
    taxOnCapitalGains,
    taxBeforeRebate,
    rebate87A,
    taxAfterRebate,
    surcharge,
    cess,
    totalTax,
    slabBreakdown,
    notes,
  }
}

export function compareRegimes(input: Omit<TaxInput, 'regime'>): RegimeComparison {
  const old = computeTax({ ...input, regime: 'old' })
  const neu = computeTax({ ...input, regime: 'new' })
  const isTie = old.totalTax === neu.totalTax
  const recommended: TaxRegime | 'either' = isTie
    ? 'either'
    : neu.totalTax < old.totalTax
      ? 'new'
      : 'old'
  const savings = Math.abs(old.totalTax - neu.totalTax)

  return {
    financialYear: old.financialYear,
    old,
    new: neu,
    recommended,
    savings,
    isTie,
  }
}
