import { computeChapterVia, computeSalaryExemptions } from './deductions'
import { getRules } from './fy2026-27/rules'
import {
  apply87AMarginalRelief,
  clampNonNegative,
  computeCess,
  computeRebate87A,
  computeSurcharge,
  roundRupee,
  taxFromSlabs,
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

  let salaryExemptionsApplied = 0
  let hraExemption = 0
  let chapterViaApplied = 0

  if (regime === 'old') {
    // Exemptions cannot exceed gross salary
    salaryExemptionsApplied = Math.min(salaryEx.total, salaryIncome)
    hraExemption = salaryEx.hra
    chapterViaApplied = chapterVia.total
    notes.push(...chapterVia.notes)
    if (salaryEx.hra > 0) {
      notes.push(`HRA exemption of ₹${salaryEx.hra.toLocaleString('en-IN')} u/s 10(13A).`)
    }
    if (salaryEx.lta > 0) {
      notes.push(`LTA exemption of ₹${salaryEx.lta.toLocaleString('en-IN')}.`)
    }
    if (salaryEx.professionalTax > 0) {
      notes.push(
        `Professional tax of ₹${salaryEx.professionalTax.toLocaleString('en-IN')} u/s 16(iii).`,
      )
    }
    if (chapterViaApplied > 0) {
      notes.push(
        `Chapter VI-A deductions of ₹${chapterViaApplied.toLocaleString('en-IN')} applied (old regime).`,
      )
    }
  } else {
    // New regime: HRA/LTA/most 80C–80D not available
    const claimedEx =
      salaryEx.total > 0 ||
      chapterVia.total > 0 ||
      (input.deductions ?? 0) > 0
    if (claimedEx) {
      notes.push(
        'HRA, LTA, professional tax, and most Chapter VI-A deductions (80C, 80D, etc.) are not available under the new tax regime and were ignored.',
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

  // GTI for display: salary + other (common presentation before SD/VIA)
  const grossTotalIncome = roundRupee(salaryIncome + otherIncome)

  const taxableIncome = Math.max(
    0,
    roundRupee(
      salaryAfterExemptions + otherIncome - standardDeductionApplied - chapterViaApplied,
    ),
  )

  const slabs = getSlabs(regime, ageCategory, financialYear)
  const { tax: taxBeforeRebate, breakdown: slabBreakdown } = taxFromSlabs(taxableIncome, slabs)

  const rebateConfig = rules.rebate[regime]
  const isResident = residentialStatus === 'resident'
  const rebate87A = computeRebate87A(
    taxBeforeRebate,
    taxableIncome,
    rebateConfig,
    isResident,
  )

  let taxAfterRebate = Math.max(0, taxBeforeRebate - rebate87A)

  if (regime === 'new' && isResident) {
    const relieved = apply87AMarginalRelief(
      taxAfterRebate,
      taxableIncome,
      rebateConfig,
      true,
    )
    if (relieved < taxAfterRebate) {
      notes.push(
        'Marginal relief applied so tax does not exceed income above the ₹12 lakh rebate threshold.',
      )
      taxAfterRebate = relieved
    }
  }

  if (rebate87A > 0) {
    notes.push(`Rebate u/s 87A of ₹${rebate87A.toLocaleString('en-IN')} applied.`)
  }

  const surcharge = computeSurcharge(
    taxAfterRebate,
    taxableIncome,
    rules.surcharge[regime],
    rules,
    regime,
    (incomeAtThreshold) => {
      const { tax } = taxFromSlabs(incomeAtThreshold, slabs)
      const r = computeRebate87A(tax, incomeAtThreshold, rebateConfig, isResident)
      return Math.max(0, tax - r)
    },
  )

  if (surcharge > 0) {
    notes.push(`Surcharge of ₹${surcharge.toLocaleString('en-IN')} applied.`)
  }

  const cess = computeCess(taxAfterRebate + surcharge, rules.cessRate)
  const totalTax = taxAfterRebate + surcharge + cess

  return {
    financialYear: rules.financialYear,
    assessmentYear: rules.assessmentYear,
    regime,
    ageCategory,
    residentialStatus,
    grossTotalIncome,
    salaryExemptionsApplied,
    hraExemption,
    standardDeductionApplied,
    chapterViaApplied,
    deductionsApplied: chapterViaApplied,
    taxableIncome,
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
  const recommended: TaxRegime = neu.totalTax <= old.totalTax ? 'new' : 'old'
  const savings = Math.abs(old.totalTax - neu.totalTax)

  return {
    financialYear: old.financialYear,
    old,
    new: neu,
    recommended,
    savings,
  }
}
