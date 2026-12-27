import { HRA_METRO_CITIES_LABEL } from '../lib/metro-cities'
import type { HraBreakdown, HraInput } from './types'

function clampNonNeg(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0
  return n
}

function roundRupee(n: number): number {
  return Math.round(n)
}

/**
 * HRA exemption under Section 10(13A) read with Rule 2A.
 * Exempt amount = least of:
 * 1. Actual HRA received
 * 2. Rent paid − 10% of salary
 * 3. 50% of salary (metro) or 40% (non-metro)
 *
 * “Salary” = basic + DA (if the terms of employment provide for it) + commission
 * as a percentage of turnover.
 *
 * Metro cities (tax year 2026–27, Rule 279 of the Income-tax Rules, 2026): Delhi, Mumbai, Kolkata, Chennai, Bengaluru,
 * Hyderabad, Pune, Ahmedabad.
 */
export function computeHraExemption(input: HraInput): HraBreakdown {
  const notes: string[] = []
  const basic = clampNonNeg(input.basicAnnual)
  const da = clampNonNeg(input.dearnessAllowanceAnnual)
  const commission = clampNonNeg(input.commissionAnnual)
  const hraReceived = clampNonNeg(input.hraReceivedAnnual)
  const rentPaid = clampNonNeg(input.rentPaidAnnual)
  const cityType = input.cityType

  const salaryForHra = roundRupee(basic + da + commission)
  const actualHra = roundRupee(hraReceived)
  const rentMinus10PercentSalary = roundRupee(Math.max(0, rentPaid - 0.1 * salaryForHra))
  const percentRate = cityType === 'metro' ? 0.5 : 0.4
  const percentOfSalary = roundRupee(percentRate * salaryForHra)

  if (basic <= 0 && hraReceived <= 0 && rentPaid <= 0) {
    return emptyBreakdown(cityType, notes)
  }

  if (rentPaid <= 0) {
    notes.push('No rent paid — HRA exemption is zero (you must pay rent to claim).')
  }
  if (hraReceived <= 0) {
    notes.push(
      'No HRA received from employer — nothing to exempt under §10(13A) (now Sch. III (11)).',
    )
  }

  const legs = {
    actualHra,
    rentMinus10: rentMinus10PercentSalary,
    percentOfSalary,
  }
  const exemptHra = roundRupee(Math.min(legs.actualHra, legs.rentMinus10, legs.percentOfSalary))
  const taxableHra = Math.max(0, actualHra - exemptHra)

  const limitingFactors: HraBreakdown['limitingFactors'] = []
  if (legs.actualHra === exemptHra) limitingFactors.push('actualHra')
  if (legs.rentMinus10 === exemptHra) limitingFactors.push('rentMinus10')
  if (legs.percentOfSalary === exemptHra) limitingFactors.push('percentOfSalary')

  notes.push(
    cityType === 'metro'
      ? `Metro rate: 50% of salary (${HRA_METRO_CITIES_LABEL}).`
      : 'Non-metro rate: 40% of salary (cities other than the eight listed metros).',
  )
  notes.push(
    'HRA exemption applies under the old tax regime. The new regime does not allow this exemption.',
  )
  notes.push(
    'Salary for Rule 279 (formerly Rule 2A) is basic pay and “includes dearness allowance, if provided for under the terms of employment, but excludes all other allowances and perquisites”. This tool also adds commission fixed as a % of turnover.',
  )

  return {
    salaryForHra,
    hraReceived: actualHra,
    rentPaid: roundRupee(rentPaid),
    cityType,
    actualHra,
    rentMinus10PercentSalary,
    percentOfSalary,
    exemptHra,
    taxableHra,
    limitingFactors,
    notes,
  }
}

function emptyBreakdown(cityType: HraInput['cityType'], notes: string[]): HraBreakdown {
  return {
    salaryForHra: 0,
    hraReceived: 0,
    rentPaid: 0,
    cityType,
    actualHra: 0,
    rentMinus10PercentSalary: 0,
    percentOfSalary: 0,
    exemptHra: 0,
    taxableHra: 0,
    limitingFactors: [],
    notes,
  }
}
