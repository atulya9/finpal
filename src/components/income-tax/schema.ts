import { z } from 'zod'
import { compactToTaxEngineHra } from '@/components/hra/mapping'
import type { ResidentialStatus, TaxInput } from '@/tax-engine'
import { moneyField, signedMoneyField } from '@/lib/form-schemas'

const houseCountField = z
  .number({ error: 'Enter a valid count' })
  .int('Must be a whole number')
  .min(0, 'Cannot be negative')
  .max(50, 'Too many properties')
  .finite()

export const calculatorFormSchema = z.object({
  salaryIncome: moneyField,
  otherIncome: moneyField,
  ageCategory: z.enum(['below60', 'senior', 'superSenior']),
  residentialStatus: z.enum(['resident', 'rnor', 'nonResident']),
  applyStandardDeduction: z.boolean(),

  hraReceived: moneyField,
  rentPaid: moneyField,
  basicAndDa: moneyField,
  isMetro: z.boolean(),
  ltaExemption: moneyField,
  professionalTax: moneyField,
  otherSalaryExemptions: moneyField,

  section80C: moneyField,
  section80Ccd1b: moneyField,
  section80Ccd2: moneyField,
  /** Basic + DA only for the 80CCD(2) cap — not HRA Rule 2A salary (no commission). */
  npsBasicAndDa: moneyField,
  /** Central/State government employer — 14% 80CCD(2) even under the old regime. */
  isGovernmentEmployer: z.boolean(),
  section80DSelf: moneyField,
  section80DParents: moneyField,
  section80DParentsSenior: z.boolean(),
  section80E: moneyField,
  section80G: moneyField,
  section80Tta: moneyField,
  section80Ttb: moneyField,
  section80Other: moneyField,

  housePropertyIncome: signedMoneyField,
  housePropertyCount: houseCountField,
  businessIncome: signedMoneyField,
  usesPresumptiveTaxation: z.boolean(),
  ltcg112A: moneyField,
  otherCapitalGains: moneyField,
  /** Non-equity STCG (property, unlisted shares, debt MFs) — slab rates. */
  slabCapitalGains: moneyField,
  agriculturalIncomeAbove5k: z.boolean(),
  isCompanyDirector: z.boolean(),
  heldUnlistedEquityShares: z.boolean(),
  hasForeignAssetsOrIncome: z.boolean(),
  hasBroughtForwardLoss: z.boolean(),
  hasEsopTaxDeferred: z.boolean(),
})

export type CalculatorFormValues = z.infer<typeof calculatorFormSchema>

export const defaultCalculatorValues: CalculatorFormValues = {
  salaryIncome: 1_500_000,
  otherIncome: 0,
  ageCategory: 'below60',
  residentialStatus: 'resident',
  applyStandardDeduction: true,
  hraReceived: 0,
  rentPaid: 0,
  basicAndDa: 0,
  isMetro: true,
  ltaExemption: 0,
  professionalTax: 0,
  otherSalaryExemptions: 0,
  section80C: 0,
  section80Ccd1b: 0,
  section80Ccd2: 0,
  npsBasicAndDa: 0,
  isGovernmentEmployer: false,
  section80DSelf: 0,
  section80DParents: 0,
  section80DParentsSenior: false,
  section80E: 0,
  section80G: 0,
  section80Tta: 0,
  section80Ttb: 0,
  section80Other: 0,
  housePropertyIncome: 0,
  housePropertyCount: 0,
  businessIncome: 0,
  usesPresumptiveTaxation: false,
  ltcg112A: 0,
  otherCapitalGains: 0,
  slabCapitalGains: 0,
  agriculturalIncomeAbove5k: false,
  isCompanyDirector: false,
  heldUnlistedEquityShares: false,
  hasForeignAssetsOrIncome: false,
  hasBroughtForwardLoss: false,
  hasEsopTaxDeferred: false,
}

/** Map form values → tax engine input. */
export function toTaxEngineInput(values: CalculatorFormValues): Omit<TaxInput, 'regime'> {
  return {
    financialYear: '2026-27',
    salaryIncome: values.salaryIncome,
    otherIncome: values.otherIncome,
    housePropertyIncome: values.housePropertyIncome,
    businessIncome: values.businessIncome,
    ltcg112A: values.ltcg112A,
    otherCapitalGains: values.otherCapitalGains,
    slabCapitalGains: values.slabCapitalGains,
    ageCategory: values.ageCategory,
    residentialStatus: values.residentialStatus as ResidentialStatus,
    applyStandardDeduction: values.applyStandardDeduction,
    hra: compactToTaxEngineHra({
      hraReceived: values.hraReceived,
      rentPaid: values.rentPaid,
      basicAndDa: values.basicAndDa,
      isMetro: values.isMetro,
    }),
    ltaExemption: values.ltaExemption,
    professionalTax: values.professionalTax,
    otherSalaryExemptions: values.otherSalaryExemptions,
    section80C: values.section80C,
    section80Ccd1b: values.section80Ccd1b,
    section80Ccd2: values.section80Ccd2,
    salaryFor80Ccd2: values.npsBasicAndDa,
    employerKind: values.isGovernmentEmployer ? 'government' : 'private',
    section80DSelf: values.section80DSelf,
    section80DParents: values.section80DParents,
    section80DParentsSenior: values.section80DParentsSenior,
    section80E: values.section80E,
    section80G: values.section80G,
    section80Tta: values.section80Tta,
    section80Ttb: values.section80Ttb,
    section80Other: values.section80Other,
  }
}

export function hasAdvancedItrAnswers(values: CalculatorFormValues): boolean {
  return (
    values.housePropertyIncome !== 0 ||
    values.housePropertyCount > 0 ||
    values.businessIncome !== 0 ||
    values.usesPresumptiveTaxation ||
    values.ltcg112A > 0 ||
    values.otherCapitalGains > 0 ||
    values.slabCapitalGains > 0 ||
    values.agriculturalIncomeAbove5k ||
    values.isCompanyDirector ||
    values.heldUnlistedEquityShares ||
    values.hasForeignAssetsOrIncome ||
    values.hasBroughtForwardLoss ||
    values.hasEsopTaxDeferred
  )
}
