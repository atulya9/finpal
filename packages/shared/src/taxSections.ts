/**
 * Income-tax Act, 1961 sections cited on finpal.site, mapped to the Income-tax Act,
 * 2025 that applies from tax year 2026-27 (#251).
 *
 * People still say "80C", so copy shows the old number first: `§80C (now s.123)`.
 *
 * Sources checked (2026-11-08), official texts only:
 * - Income-tax Act, 2025 (30 of 2025) as amended by the Finance Act, 2026
 *   (incometaxindia.gov.in consolidated text). Every new number below was matched by
 *   its section heading and content in that text, not only by the navigator.
 * - Income Tax Department navigator "Income-tax Act, 1961 to Income-tax Bill, 2025"
 *   (section mapping), used to find candidates.
 * - Income-tax Rules, 2026 (G.S.R. 198(E), 20 Mar 2026) for Rule 2A → Rule 279.
 *
 * `act2025` uses the same notation as `TaxConcept.sections.act2025`, and the concept
 * list for 2026-27 must agree with this map (see taxSections.test.ts).
 */

export const ACT_1961_TO_2025 = {
  // Exemptions and salary
  '10': { act2025: '11', heading: 'Incomes not included in total income' },
  '10(5)': {
    act2025: 'Sch. III (8)',
    heading: 'Leave travel concession: Schedule III, Table Sl. No. 8',
  },
  '10(13A)': {
    act2025: 'Sch. III (11)',
    heading: 'Special allowance for rent (HRA): Schedule III, Table Sl. No. 11, read with Rule 279',
  },
  '16(iii)': {
    act2025: '19(1)',
    heading: 'Professional tax (tax on employment): s.19(1) Table Sl. No. 1',
  },
  // House property
  '24(b)': { act2025: '22(1)(b)', heading: 'Interest on borrowed capital (house property)' },
  // Business: presumptive taxation (one table in s.58 covers all three)
  '44AD': { act2025: '58', heading: 'Presumptive taxation of business' },
  '44ADA': { act2025: '58', heading: 'Presumptive taxation of profession' },
  '44AE': { act2025: '58', heading: 'Presumptive taxation of goods carriages' },
  // Capital gains
  '55(2)(ac)': {
    act2025: '90(7)',
    heading: 'Cost of acquisition of equity bought before 1 Feb 2018 (grandfathering)',
  },
  '70': { act2025: '108', heading: 'Set off of losses under the same head' },
  '74': { act2025: '111', heading: 'Carry forward and set off of capital losses' },
  '111A': { act2025: '196', heading: 'Tax on short-term capital gains in certain cases' },
  '112': { act2025: '197', heading: 'Tax on long-term capital gains' },
  '112A': { act2025: '198', heading: 'Tax on long-term capital gains in certain cases' },
  // Deductions (Chapter VI-A, now Chapter VIII)
  '80C': { act2025: '123', heading: 'Life insurance, provident fund, ELSS and other savings' },
  // 80CCC and 80CCD(1) sit inside the one s.123 limit as Schedule XV para 1(x) and 1(y).
  '80CCC': { act2025: '123', heading: 'Pension fund contributions (Schedule XV para 1(x))' },
  '80CCD(1)': { act2025: '123', heading: 'Own NPS contribution (Schedule XV para 1(y))' },
  '80CCD(1B)': { act2025: '124(3)', heading: 'Additional own NPS contribution, up to ₹50,000' },
  // s.124(2) only raises the private-employer cap from 10% to 14% in the new regime.
  '80CCD(2)': { act2025: '124(1)', heading: 'Employer NPS contribution' },
  '80D': { act2025: '126', heading: 'Health insurance premia' },
  '80DD': { act2025: '127', heading: 'Dependant with disability' },
  '80DDB': { act2025: '128', heading: 'Medical treatment of specified diseases' },
  '80E': { act2025: '129', heading: 'Interest on education loan' },
  '80EEA': { act2025: '131', heading: 'Interest on loan for certain house property' },
  '80EEB': { act2025: '132', heading: 'Interest on loan for an electric vehicle' },
  '80G': { act2025: '133', heading: 'Donations to certain funds and charities' },
  '80GG': { act2025: '134', heading: 'Rent paid' },
  // 80TTA and 80TTB are merged into s.153 ((2)(a) and (2)(b)).
  '80TTA': { act2025: '153', heading: 'Interest on savings deposits' },
  '80TTB': { act2025: '153', heading: 'Interest on deposits, senior citizens' },
  '80U': { act2025: '154', heading: 'Person with disability' },
  // Rebate and regime
  '87A': { act2025: '156', heading: 'Rebate for resident individuals' },
  '115BAC': { act2025: '202', heading: 'New tax regime' },
  // Advance tax and interest
  '208': { act2025: '404', heading: 'Conditions of liability to pay advance tax' },
  '234B': { act2025: '424', heading: 'Interest for default in payment of advance tax' },
  '234C': { act2025: '425', heading: 'Interest for deferment of advance tax' },
} as const satisfies Record<string, { act2025: string; heading: string }>

export type Act1961Section = keyof typeof ACT_1961_TO_2025

/** Chapter VI-A of the 1961 Act ("Section 80 deductions") is Chapter VIII of the 2025 Act. */
export const DEDUCTIONS_CHAPTER = { act1961: 'VI-A', act2025: 'VIII' } as const

/** Rule 2A of the Income-tax Rules, 1962 (HRA) is Rule 279 of the Income-tax Rules, 2026. */
export const HRA_RULE = { rules1962: '2A', rules2026: '279' } as const

export function isAct1961Section(value: string): value is Act1961Section {
  return Object.prototype.hasOwnProperty.call(ACT_1961_TO_2025, value)
}

/** The 2025 reference as shown in copy: `s.123`, `s.124(3)`, or `Sch. III (11)`. */
export function act2025Label(section: Act1961Section): string {
  const ref = ACT_1961_TO_2025[section].act2025
  return /^\d/.test(ref) ? `s.${ref}` : ref
}

/** Old and new reference together, e.g. `§80C (now s.123)`. */
export function sectionRef(section: Act1961Section): string {
  return `§${section} (now ${act2025Label(section)})`
}
