/**
 * Guidance copy for Section 80 / Chapter VI-A (now Chapter VIII) fields (old tax regime).
 * Limits follow the Income-tax Act, 2025 for tax year 2026-27; titles show the familiar
 * 1961 section with the 2025 one (`ACT_1961_TO_2025` in @finpal/shared).
 */

export interface Section80Info {
  title: string
  summary: string
  limit: string
  eligible?: string[]
  notes?: string[]
}

export const SECTION_80_INFO = {
  section80C: {
    title: '§80C (now s.123)',
    summary: 'Deduction for specified investments and payments by individuals and HUFs.',
    limit:
      'Maximum ₹1,50,000 per tax year, combined with §80CCC and §80CCD(1), which now sit inside s.123.',
    eligible: [
      'Employee Provident Fund (EPF) / Voluntary PF',
      'Public Provident Fund (PPF)',
      'Equity Linked Savings Scheme (ELSS)',
      'Life insurance premiums (subject to conditions)',
      'Principal repayment of home loan',
      'Children’s tuition fees (up to two children)',
      'National Savings Certificate (NSC), Sukanya Samriddhi, tax-saving FDs (5-year), etc.',
    ],
    notes: ['§80CCD(1) employee NPS contribution also counts toward this ₹1.5 lakh ceiling.'],
  },
  section80Ccd1b: {
    title: '§80CCD(1B) (now s.124(3))',
    summary:
      'Additional deduction for contributions to the National Pension System (NPS) or Atal Pension Yojana, over and above the §80C limit.',
    limit: 'Maximum ₹50,000 per tax year (extra — not part of the ₹1.5 lakh §80C basket).',
    eligible: [
      'Your own contribution to NPS Tier-I (and notified pension schemes such as APY, as applicable)',
    ],
    notes: [
      'Together with §80C, total savings investments can reach up to ₹2 lakh (₹1.5L + ₹50k).',
      'Employer NPS under §80CCD(2) (now s.124(1)) is separate — see that field (allowed under both regimes).',
    ],
  },
  section80Ccd2: {
    title: '§80CCD(2) (now s.124(1))',
    summary:
      'Deduction for the employer’s contribution to your NPS account. Available under both old and new tax regimes.',
    limit:
      'Up to 14% of basic + DA under the new regime for all employers (s.124(2)). Under the old regime: 10% of basic + DA for private employers, 14% for Central/State government employees (s.124(1)). Tick “Government employee” for the 14% old-regime cap.',
    eligible: ['Employer contribution credited to NPS Tier-I'],
    notes: [
      '“Salary” here is basic pay and “includes dearness allowance, if the terms of employment so provide, but excludes all other allowances and perquisites” — so not HRA, special allowance, or commission.',
      'Does not reduce the employee’s §80C / §80CCD(1B) limits.',
      'One of the few Chapter VI-A (now Chapter VIII) deductions that remains useful under the new regime.',
    ],
  },
  section80DSelf: {
    title: '§80D (now s.126) — self & family',
    summary:
      'Deduction for medical insurance premiums and (within the limit) preventive health check-ups for yourself, spouse, and dependent children.',
    limit:
      'Up to ₹25,000 if none of self/spouse is a senior citizen; up to ₹50,000 if you or your spouse is 60 or older. Preventive health check-up is included within this limit (up to ₹5,000 overall for check-ups under §80D).',
    eligible: [
      'Health insurance premiums paid by you',
      'Contribution to Central Government Health Scheme / notified schemes (as eligible)',
      'Preventive health check-up (within overall §80D limits)',
    ],
    notes: [
      'Payment mode rules apply (e.g. non-cash for premiums, with limited exceptions for check-ups).',
    ],
  },
  section80DParents: {
    title: '§80D (now s.126) — parents',
    summary:
      'Separate deduction for medical insurance premiums paid for your parents (dependent or not, as per rules).',
    limit:
      'Up to ₹25,000 if parents are below 60; up to ₹50,000 if parents are senior citizens (60+). Stacks with the self/family §80D limit.',
    eligible: [
      'Health insurance premiums for parents',
      'Preventive check-ups for parents (within §80D check-up sub-limit)',
    ],
    notes: [
      'Tick “Parents are senior citizens” when either parent is 60+ to apply the higher cap in this tool.',
      'Maximum §80D for self + parents can be up to ₹1 lakh when both buckets use senior limits.',
    ],
  },
  section80DParentsSenior: {
    title: 'Senior citizen parents (§80D, now s.126)',
    summary:
      'Raises the parents’ §80D cap from ₹25,000 to ₹50,000 when parents are 60 years or older.',
    limit: '₹50,000 for parents’ premium bucket when this is checked.',
    notes: ['Matches the higher §80D limit for senior citizen insured persons.'],
  },
  section80E: {
    title: '§80E (now s.129)',
    summary:
      'Deduction for interest paid on an education loan taken for higher education of self, spouse, or children (or for a student for whom you are a legal guardian).',
    limit: 'No upper monetary limit — claim the actual interest paid in the year.',
    eligible: [
      'Interest on loan from a bank or approved financial institution / charitable institution',
      'Higher education in India or abroad (as defined)',
    ],
    notes: [
      'Only interest is deductible — not principal.',
      'Available for a maximum of 8 consecutive years starting from the year you first claim, or until interest is fully paid (whichever is earlier).',
    ],
  },
  section80G: {
    title: '§80G (now s.133)',
    summary:
      'Deduction for donations to specified funds and charitable institutions. Some donations allow 100% deduction; others 50%; some need a qualifying limit of 10% of adjusted GTI.',
    limit:
      'Depends on the donee: 50% or 100%, with or without the 10% of adjusted gross total income ceiling.',
    eligible: [
      'Prime Minister’s National Relief Fund and other notified funds (often 100%, no qualifying limit)',
      'Approved charitable trusts / institutions (often 50%, with qualifying limit)',
    ],
    notes: [
      'This calculator treats your entry as a simplified full deduction — it does not apply 50% haircuts or the 10% GTI cap.',
      'Keep donation receipts / Form 10BE as required for filing.',
      'Cash donations above the prescribed limit are not eligible.',
    ],
  },
  section80Tta: {
    title: '§80TTA (now s.153)',
    summary:
      'Deduction for interest earned on savings bank accounts (not fixed deposits) with a bank, co-operative bank, or post office.',
    limit: 'Maximum ₹10,000 per tax year.',
    eligible: [
      'Interest on savings accounts only',
      'Available to individuals and HUFs below 60 years of age',
    ],
    notes: [
      'Senior citizens (60+) should use §80TTB instead (also s.153 now), which covers savings and deposit interest with a higher limit.',
      'Interest must still be reported as income; §80TTA only reduces taxable income.',
    ],
  },
  section80Ttb: {
    title: '§80TTB (now s.153)',
    summary:
      'Deduction for interest on deposits for resident senior citizens — broader than §80TTA (includes fixed deposits, recurring deposits, savings, etc. with banks / post office / co-operative banks).',
    limit: 'Maximum ₹50,000 per tax year.',
    eligible: [
      'Resident individuals aged 60 years or more',
      'Interest from savings, fixed, and other eligible deposits',
    ],
    notes: ['Cannot claim both §80TTA and §80TTB for the same year — seniors use §80TTB.'],
  },
  section80Other: {
    title: 'Other Chapter VI-A (now Chapter VIII) deductions',
    summary:
      'Catch-all for other deductions under Chapter VI-A that this form does not break out separately (simplified single amount).',
    limit: 'Depends on the specific section you are claiming.',
    eligible: [
      '§80EEA / §80EEB (now s.131 / s.132) — additional interest on certain home / EV loans (conditions apply)',
      '§80U (now s.154) — disability of the taxpayer',
      '§80DD / §80DDB (now s.127 / s.128) — dependent disability / specified disease treatment',
      '§80GG (now s.134) — rent paid when HRA is not received (formula-based)',
      'Other notified sections as applicable',
    ],
    notes: [
      'Enter only amounts you are sure qualify; this tool does not validate section-specific conditions.',
    ],
  },
} as const satisfies Record<string, Section80Info>

export type Section80InfoKey = keyof typeof SECTION_80_INFO
