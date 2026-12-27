import { describe, expect, it } from 'vitest'
import { computeHraExemption } from './compute'

/**
 * Golden tests for the HRA exemption engine — statute-derived worked examples
 * under §10(13A) (now Sch. III (11)) read with Rule 279 of the Income-tax Rules,
 * 2026 (G.S.R. 198(E), 20 Mar 2026; formerly Rule 2A of the 1962 Rules).
 *
 * Exempt HRA = least of:
 * 1. Actual HRA received
 * 2. Rent paid − 10% of salary (basic + DA forming part of retirement benefits + turnover commission)
 * 3. 50% of salary (metro) or 40% of salary (non-metro)
 */

describe('Golden — HRA exemption u/s 10(13A) (now Sch. III (11)) / Rule 279', () => {
  // Source: Statute-derived worked example under §10(13A) (now Sch. III (11)) / Rule 279 —
  // Employee residing in Delhi (metro, 50%): Basic ₹5,00,000, HRA ₹1,50,000, Rent ₹1,80,000.
  // Legs: (1) ₹1,50,000, (2) ₹1,80,000 − ₹50,000 = ₹1,30,000, (3) 50% of ₹5,00,000 = ₹2,50,000.
  // Exempt = ₹1,30,000; Taxable = ₹20,000.
  it('Delhi metro case where rent minus 10% of salary is the limiting leg', () => {
    const r = computeHraExemption({
      basicAnnual: 500_000,
      dearnessAllowanceAnnual: 0,
      commissionAnnual: 0,
      hraReceivedAnnual: 150_000,
      rentPaidAnnual: 180_000,
      cityType: 'metro',
    })
    expect(r.salaryForHra).toBe(500_000)
    expect(r.actualHra).toBe(150_000)
    expect(r.rentMinus10PercentSalary).toBe(130_000)
    expect(r.percentOfSalary).toBe(250_000)
    expect(r.exemptHra).toBe(130_000)
    expect(r.taxableHra).toBe(20_000)
    expect(r.limitingFactors).toEqual(['rentMinus10'])
  })

  // Source: Statute-derived worked example under Rule 279 (formerly Rule 2A) —
  // Metro city (Mumbai, 50%) with DA forming part of retirement-benefit salary:
  // Basic ₹6,00,000 + DA ₹1,20,000 = ₹7,20,000 salary; HRA ₹1,80,000; Rent ₹3,00,000.
  // Legs: (1) ₹1,80,000, (2) ₹3,00,000 − ₹72,000 = ₹2,28,000, (3) 50% of ₹7,20,000 = ₹3,60,000.
  // Exempt = ₹1,80,000 (actual HRA limiting); Taxable = ₹0.
  it('Mumbai metro case with DA where actual HRA received is the limiting leg', () => {
    const r = computeHraExemption({
      basicAnnual: 600_000,
      dearnessAllowanceAnnual: 120_000,
      commissionAnnual: 0,
      hraReceivedAnnual: 180_000,
      rentPaidAnnual: 300_000,
      cityType: 'metro',
    })
    expect(r.salaryForHra).toBe(720_000)
    expect(r.actualHra).toBe(180_000)
    expect(r.rentMinus10PercentSalary).toBe(228_000)
    expect(r.percentOfSalary).toBe(360_000)
    expect(r.exemptHra).toBe(180_000)
    expect(r.taxableHra).toBe(0)
    expect(r.limitingFactors).toEqual(['actualHra'])
  })

  // Source: Statute-derived worked example under Rule 279 (formerly Rule 2A) —
  // Non-metro city (40%): Basic ₹4,00,000, HRA ₹2,00,000, Rent ₹2,40,000.
  // Legs: (1) ₹2,00,000, (2) ₹2,40,000 − ₹40,000 = ₹2,00,000, (3) 40% of ₹4,00,000 = ₹1,60,000.
  // Exempt = ₹1,60,000 (40% cap limiting); Taxable = ₹40,000.
  it('non-metro case where 40% of salary is the limiting leg', () => {
    const r = computeHraExemption({
      basicAnnual: 400_000,
      dearnessAllowanceAnnual: 0,
      commissionAnnual: 0,
      hraReceivedAnnual: 200_000,
      rentPaidAnnual: 240_000,
      cityType: 'nonMetro',
    })
    expect(r.salaryForHra).toBe(400_000)
    expect(r.actualHra).toBe(200_000)
    expect(r.rentMinus10PercentSalary).toBe(200_000)
    expect(r.percentOfSalary).toBe(160_000)
    expect(r.exemptHra).toBe(160_000)
    expect(r.taxableHra).toBe(40_000)
    expect(r.limitingFactors).toEqual(['percentOfSalary'])
  })

  // Source: Rule 279 of the Income-tax Rules, 2026 (G.S.R. 198(E), 20 Mar 2026) —
  // From Tax Year 2026–27, Bengaluru, Hyderabad, Pune, and Ahmedabad join the 50% metro list.
  // Basic ₹6,00,000, HRA ₹3,00,000, Rent ₹3,60,000 in Bengaluru (metro):
  // Legs: (1) ₹3,00,000, (2) ₹3,60,000 − ₹60,000 = ₹3,00,000, (3) 50% of ₹6,00,000 = ₹3,00,000.
  // Exempt = ₹3,00,000 (vs ₹2,40,000 under the old 40% non-metro rule).
  it('applies 50% metro cap under Rule 279 for newly added metro cities (e.g. Bengaluru)', () => {
    const metro = computeHraExemption({
      basicAnnual: 600_000,
      dearnessAllowanceAnnual: 0,
      commissionAnnual: 0,
      hraReceivedAnnual: 300_000,
      rentPaidAnnual: 360_000,
      cityType: 'metro',
    })
    expect(metro.percentOfSalary).toBe(300_000)
    expect(metro.exemptHra).toBe(300_000)
    expect(metro.taxableHra).toBe(0)
    expect(metro.notes.some((n) => n.includes('Bengaluru'))).toBe(true)
  })

  // Source: Explanation to Rule 279 (formerly Rule 2A) — "Salary" includes basic, DA
  // (under terms of employment), and commission fixed as a % of turnover:
  // Basic ₹4,80,000 + DA ₹60,000 + Commission ₹60,000 = ₹6,00,000; HRA ₹2,40,000; Rent ₹2,16,000.
  // Legs: (1) ₹2,40,000, (2) ₹2,16,000 − ₹60,000 = ₹1,56,000, (3) 50% of ₹6,00,000 = ₹3,00,000.
  // Exempt = ₹1,56,000; Taxable = ₹84,000.
  it('includes DA and turnover commission in salary for HRA calculation', () => {
    const r = computeHraExemption({
      basicAnnual: 480_000,
      dearnessAllowanceAnnual: 60_000,
      commissionAnnual: 60_000,
      hraReceivedAnnual: 240_000,
      rentPaidAnnual: 216_000,
      cityType: 'metro',
    })
    expect(r.salaryForHra).toBe(600_000)
    expect(r.rentMinus10PercentSalary).toBe(156_000)
    expect(r.percentOfSalary).toBe(300_000)
    expect(r.exemptHra).toBe(156_000)
    expect(r.taxableHra).toBe(84_000)
  })

  // Source: §10(13A) (now Sch. III (11)) / Rule 279 —
  // When rent paid does not exceed 10% of salary, exemption is ₹0 and entire HRA is taxable.
  it('yields zero exemption when annual rent is 10% or less of salary', () => {
    const r = computeHraExemption({
      basicAnnual: 600_000,
      dearnessAllowanceAnnual: 0,
      commissionAnnual: 0,
      hraReceivedAnnual: 120_000,
      rentPaidAnnual: 60_000,
      cityType: 'metro',
    })
    expect(r.rentMinus10PercentSalary).toBe(0)
    expect(r.exemptHra).toBe(0)
    expect(r.taxableHra).toBe(120_000)
  })
})
