import type { TaxConcept } from './types'

/**
 * Tax concepts for tax year 2026-27 (1 Apr 2026 – 31 Mar 2027), the first year under
 * the Income-tax Act, 2025.
 *
 * Sources checked (2026-11-07):
 * - `act-2025`: Income-tax Act, 2025 (No. 30 of 2025) as enacted, Gazette of India,
 *   Extraordinary, Part II Section 1, No. 35, 21 Aug 2025 (Bill No. 104-F of 2025).
 *   Section numbers, caps and the new-regime exclusions in s.202(2) below are quoted
 *   from that text.
 * - `budget-2026`: Budget 2026-2027 speech, Part B and its Annexure (1 Feb 2026, PIB).
 *   Used to find Finance Act, 2026 amendments that touch these concepts. The only one
 *   found is s.22(2) (home-loan interest cap now includes prior-period interest).
 * - `act-1961`: the 1961 sections are shown because people still say "80C"; each was
 *   matched to the 2025 section by content (same items, same limits).
 * - `act-2025-amended`: Income-tax Act, 2025 as amended by the Finance Act, 2026
 *   (consolidated text, incometaxindia.gov.in). Rechecked 2026-11-08: every section
 *   number, rupee cap and the s.202(2)(a) exclusions above are unchanged in it. The
 *   old→new section map in `../taxSections.ts` was checked against the same text.
 * - `rules-2026`: Income-tax Rules, 2026 (G.S.R. 198(E), 20 Mar 2026). Rule 279 sets
 *   the HRA exemption for Schedule III Sl. No. 11.
 *
 * New regime: s.202(2)(a) computes total income without Chapter VIII deductions other
 * than s.124(1)–(2) (employer NPS) and s.125(2) / s.146, without the exemption in
 * Schedule III Sl. No. 11 (HRA), and without s.22(1)(b) interest for houses whose annual
 * value is nil under s.21(6) (self-occupied). So every deduction here is old regime only.
 *
 * Not verified: see `TAX_YEAR_2026_27_UNVERIFIED` and each concept's `unverified` (both
 * empty since the 2026-11-08 recheck).
 */

const RUPEE = 100

/**
 * Year-level gaps. Empty since 2026-11-08, when the consolidated Act as amended by the
 * Finance Act, 2026 and the Income-tax Rules, 2026 were read (#251).
 */
export const TAX_YEAR_2026_27_UNVERIFIED: readonly string[] = []

export const TAX_CONCEPTS_2026_27: readonly TaxConcept[] = [
  {
    // Act 2025 s.123 + Schedule XV para 1: ₹1,50,000 on the aggregate of Schedule XV items,
    // which include deferred annuity / pension fund (old 80CCC, para 1(x)) and own NPS
    // contribution up to 10% of salary (old 80CCD(1), para 1(y)). The 1961 Act needed
    // s.80CCE to pool them; in 2025 they sit inside the one s.123 limit.
    id: 'deduction.investments',
    taxYear: '2026-27',
    group: 'deduction',
    name: 'Investments',
    help: 'Life insurance premium, PPF, EPF (your share), ELSS, NSC, 5-year tax-saving FD, Senior Citizen Savings Scheme, tuition fees, home-loan principal, pension plans and your own NPS contribution.',
    sections: { act1961: '80C', act2025: '123' },
    flow: 'outflow',
    cap: {
      regimes: ['old'],
      default: { kind: 'amount', paise: 150_000 * RUPEE },
      note: '₹1.5L in total, including pension plans (old 80CCC) and your own NPS contribution (old 80CCD(1)).',
    },
    regimes: ['old'],
    feeds: ['income-tax'],
    sources: [
      { doc: 'act-2025', ref: 's.123; Schedule XV para 1(a)–(y)' },
      { doc: 'act-2025', ref: 's.202(2)(a)(xii)' },
      { doc: 'act-1961', ref: 's.80C, s.80CCC, s.80CCD(1), s.80CCE' },
    ],
    unverified: [],
  },
  {
    // Act 2025 s.124(3)–(4): up to ₹50,000 paid into your (or your minor child's) notified
    // pension scheme account. s.124(5)/(10): the same rupee cannot also count under s.123.
    id: 'deduction.nps-extra',
    taxYear: '2026-27',
    group: 'deduction',
    name: 'Extra NPS',
    help: 'Your own NPS contributions beyond the ₹1.5L investments limit, including into a minor child’s NPS account.',
    sections: { act1961: '80CCD(1B)', act2025: '124(3)' },
    flow: 'outflow',
    cap: {
      regimes: ['old'],
      default: { kind: 'amount', paise: 50_000 * RUPEE },
      note: '₹50k. Money already counted under Investments cannot count here too.',
    },
    regimes: ['old'],
    feeds: ['income-tax'],
    sources: [
      { doc: 'act-2025', ref: 's.124(3), (4), (5), (10)' },
      { doc: 'act-2025', ref: 's.202(2)(a)(xii) (only s.124(1)–(2) survive in the new regime)' },
      { doc: 'act-1961', ref: 's.80CCD(1B)' },
    ],
    unverified: [],
  },
  {
    // Act 2025 s.126(2)(a): health insurance, CGHS and preventive check-up for self, spouse
    // and dependent children, up to ₹25,000; s.126(8)(a): ₹50,000 when the insured person is
    // a senior citizen (s.2(100): resident, 60 or older at any time in the tax year).
    // s.126(3): check-ups ≤ ₹5,000 within that. s.126(2)(c), (4), (7): medical bills of an
    // uninsured senior, within the same ₹50,000.
    id: 'deduction.health-self',
    taxYear: '2026-27',
    group: 'deduction',
    name: 'Health insurance, self and family',
    help: 'Health insurance premiums and preventive check-ups for you, your spouse and dependent children; CGHS contributions.',
    sections: { act1961: '80D', act2025: '126' },
    flow: 'outflow',
    cap: {
      regimes: ['old'],
      default: { kind: 'amount', paise: 25_000 * RUPEE },
      byProfile: [
        {
          when: { ageBand: ['60to80', 'over80'] },
          limit: { kind: 'amount', paise: 50_000 * RUPEE },
        },
      ],
      note: '₹25k, or ₹50k if the insured person is 60 or older. Check-ups count up to ₹5k within it.',
    },
    regimes: ['old'],
    feeds: ['income-tax'],
    sources: [
      { doc: 'act-2025', ref: 's.126(2)(a), (3), (4), (8)(a); s.2(100)' },
      { doc: 'act-2025', ref: 's.202(2)(a)(xii)' },
      { doc: 'act-1961', ref: 's.80D' },
    ],
    // The ₹50k limit follows the insured person's age; the profile only holds the
    // taxpayer's band, so a younger taxpayer with a senior spouse sees ₹25k.
    unverified: [],
  },
  {
    // Act 2025 s.126(2)(b): health insurance or check-ups for parents, ₹25,000;
    // s.126(8)(a): ₹50,000 if the parent insured is a senior citizen.
    id: 'deduction.health-parents',
    taxYear: '2026-27',
    group: 'deduction',
    name: 'Health insurance, parents',
    help: 'Health insurance premiums and preventive check-ups you pay for your parents.',
    sections: { act1961: '80D', act2025: '126' },
    flow: 'outflow',
    cap: {
      regimes: ['old'],
      default: { kind: 'none' },
      byProfile: [
        {
          when: { parentsAgeBand: ['under60'] },
          limit: { kind: 'amount', paise: 25_000 * RUPEE },
        },
        {
          when: { parentsAgeBand: ['over60'] },
          limit: { kind: 'amount', paise: 50_000 * RUPEE },
        },
      ],
      note: '₹25k, or ₹50k if a parent is 60 or older. Separate from your own family’s limit.',
    },
    regimes: ['old'],
    feeds: ['income-tax'],
    sources: [
      { doc: 'act-2025', ref: 's.126(2)(b), (3), (4), (8)(a)' },
      { doc: 'act-2025', ref: 's.202(2)(a)(xii)' },
      { doc: 'act-1961', ref: 's.80D' },
    ],
    unverified: [],
  },
  {
    // Act 2025 s.129: interest on a loan from a bank / notified institution / approved
    // charity for higher education of self, spouse, children or ward; no rupee cap;
    // initial tax year + 7 following tax years.
    id: 'deduction.education-loan',
    taxYear: '2026-27',
    group: 'deduction',
    name: 'Education loan interest',
    help: 'Interest (not principal) on a loan for higher education of you, your spouse, children or a student you are guardian of.',
    sections: { act1961: '80E', act2025: '129' },
    flow: 'outflow',
    cap: {
      regimes: ['old'],
      default: { kind: 'unlimited' },
      note: 'No limit. Allowed for the year you start paying interest and the next seven.',
    },
    regimes: ['old'],
    feeds: ['income-tax'],
    sources: [
      { doc: 'act-2025', ref: 's.129(1)–(3)' },
      { doc: 'act-2025', ref: 's.202(2)(a)(xii)' },
      { doc: 'act-1961', ref: 's.80E' },
    ],
    unverified: [],
  },
  {
    // Act 2025 s.133: 100% or 50%, with or without a qualifying limit, depending on the
    // fund or institution. The app cannot know the payee's category, so amount only.
    id: 'deduction.donations',
    taxYear: '2026-27',
    group: 'deduction',
    name: 'Donations',
    help: 'Donations to eligible funds and charities. Keep the receipt; the deductible share depends on who you gave to.',
    sections: { act1961: '80G', act2025: '133' },
    flow: 'outflow',
    cap: {
      regimes: ['old'],
      default: { kind: 'varies' },
      note: '100% or 50% depending on the fund or charity, sometimes limited by income.',
    },
    regimes: ['old'],
    feeds: ['income-tax'],
    sources: [
      { doc: 'act-2025', ref: 's.133' },
      { doc: 'act-2025', ref: 's.202(2)(a)(xii)' },
      { doc: 'act-1961', ref: 's.80G' },
    ],
    unverified: [],
  },
  {
    // Act 2025 s.11 + Schedule III, Table Sl. No. 11: special allowance for rent of a
    // residence you don't own, "to such extent as may be prescribed having regard to the
    // area or place". Rule 279 of the Income-tax Rules, 2026 prescribes it (50% of salary in
    // eight cities, 40% elsewhere). New regime: s.202(2)(a)(i) excludes Sl. No. 11.
    id: 'exemption.hra-rent',
    taxYear: '2026-27',
    group: 'exemption',
    name: 'Rent paid',
    help: 'Rent for the home you live in, if your salary includes house rent allowance. finpal.site works out the exempt part from your payslip.',
    sections: { act1961: '10(13A)', act2025: 'Sch. III (11)' },
    flow: 'outflow',
    cap: {
      regimes: ['old'],
      default: { kind: 'computed' },
      note: 'Worked out on finpal.site from basic pay, HRA received, rent and city.',
    },
    regimes: ['old'],
    feeds: ['income-tax', 'hra'],
    sources: [
      { doc: 'act-2025', ref: 's.11; Schedule III Table Sl. No. 11' },
      { doc: 'act-2025', ref: 's.202(2)(a)(i)' },
      {
        doc: 'rules-2026',
        ref: 'Rule 279: least of HRA received, rent minus 10% of salary, and 50% of salary in Mumbai, Kolkata, Delhi, Chennai, Hyderabad, Pune, Ahmedabad and Bengaluru (40% elsewhere)',
      },
      { doc: 'act-1961', ref: 's.10(13A); Rule 2A of the Income-tax Rules, 1962' },
    ],
    unverified: [],
  },
  {
    // Act 2025 s.22(1)(b): interest on capital borrowed to buy, build, repair or renew the
    // house; s.22(2)(a): ₹2,00,000 in aggregate for up to two houses with nil annual value
    // (s.21(6)–(7), self-occupied) when bought or built within five years; s.22(2)(b):
    // ₹30,000 otherwise. Budget 2026: the cap includes prior-period interest (s.22(1)(c)).
    // New regime: s.202(2)(a)(v) excludes s.22(1)(b) for s.21(6) houses.
    id: 'loan.home-interest',
    taxYear: '2026-27',
    group: 'loan',
    name: 'Home loan interest',
    help: 'Interest on a loan for a home you live in. Principal repayments go under Investments.',
    sections: { act1961: '24(b)', act2025: '22(1)(b)' },
    flow: 'outflow',
    cap: {
      regimes: ['old'],
      default: { kind: 'amount', paise: 200_000 * RUPEE },
      note: '₹2L for up to two self-occupied homes (₹30k if not bought or built within five years of the loan), including pre-construction interest.',
    },
    regimes: ['old'],
    feeds: ['income-tax'],
    sources: [
      { doc: 'act-2025', ref: 's.21(6)–(7); s.22(1)(b)–(c), (2)' },
      { doc: 'act-2025', ref: 's.202(2)(a)(v)' },
      {
        doc: 'budget-2026',
        ref: 'Annexure to Part B: amend s.22(2) to include prior-period interest',
      },
      { doc: 'act-1961', ref: 's.24(b)' },
    ],
    // Let-out property interest is deductible in both regimes, but that is not this concept.
    unverified: [],
  },
  {
    id: 'income.salary',
    taxYear: '2026-27',
    group: 'income',
    name: 'Salary credits (net)',
    help: 'Salary as it reaches your bank, after TDS and PF. Gross salary comes from your payslip on finpal.site.',
    sections: {},
    flow: 'inflow',
    regimes: ['old', 'new'],
    feeds: ['income-tax', 'advance-tax', 'fire'],
    sources: [{ doc: 'act-2025', ref: 'Chapter IV Part B "Salaries" (head of income; no cap)' }],
    unverified: [],
  },
  {
    // Act 2025 s.153(2)(a): ₹10,000 of savings-account interest (not time deposits) for an
    // individual who is not a senior citizen; s.153(2)(b): ₹50,000 of interest on any
    // deposits, including time deposits, for a senior citizen. Banks, co-operative banks
    // and post office only. New regime: excluded by s.202(2)(a)(xii).
    id: 'income.savings-interest',
    taxYear: '2026-27',
    group: 'income',
    name: 'Savings interest',
    help: 'Interest credited to savings accounts at banks, co-operative banks and the post office.',
    sections: { act1961: '80TTA / 80TTB', act2025: '153' },
    flow: 'inflow',
    cap: {
      regimes: ['old'],
      default: { kind: 'amount', paise: 10_000 * RUPEE },
      byProfile: [
        {
          when: { ageBand: ['60to80', 'over80'] },
          limit: { kind: 'amount', paise: 50_000 * RUPEE, sharedGroup: 'deposit-interest-senior' },
        },
      ],
      note: 'Taxable in both regimes. Old regime deducts up to ₹10k, or ₹50k shared with FD interest if you are 60 or older.',
    },
    regimes: ['old', 'new'],
    feeds: ['income-tax', 'advance-tax'],
    sources: [
      { doc: 'act-2025', ref: 's.153(1)–(2), (5); s.2(100)' },
      { doc: 'act-2025', ref: 's.202(2)(a)(xii)' },
      { doc: 'act-1961', ref: 's.80TTA, s.80TTB' },
    ],
    unverified: [],
  },
  {
    // Act 2025 s.153(2)(b): for senior citizens only, the ₹50,000 covers time deposits too
    // (shared with savings interest). No deduction on FD interest below 60.
    id: 'income.fd-interest',
    taxYear: '2026-27',
    group: 'income',
    name: 'FD / RD interest',
    help: 'Interest on fixed and recurring deposits.',
    sections: { act1961: '80TTB', act2025: '153(2)(b)' },
    flow: 'inflow',
    cap: {
      regimes: ['old'],
      default: { kind: 'none' },
      byProfile: [
        {
          when: { ageBand: ['60to80', 'over80'] },
          limit: { kind: 'amount', paise: 50_000 * RUPEE, sharedGroup: 'deposit-interest-senior' },
        },
      ],
      note: 'Taxable in both regimes. If you are 60 or older, the old regime deducts up to ₹50k shared with savings interest.',
    },
    regimes: ['old', 'new'],
    feeds: ['income-tax', 'advance-tax'],
    sources: [
      { doc: 'act-2025', ref: 's.153(1)(b), (2)(b), (5)' },
      { doc: 'act-2025', ref: 's.202(2)(a)(xii)' },
      { doc: 'act-1961', ref: 's.80TTB' },
    ],
    unverified: [],
  },
  {
    id: 'income.freelance',
    taxYear: '2026-27',
    group: 'income',
    name: 'Freelance / business receipts',
    help: 'Payments from clients. These are receipts, not profit; expenses and presumptive schemes are worked out on finpal.site.',
    sections: {},
    flow: 'inflow',
    regimes: ['old', 'new'],
    feeds: ['income-tax', 'advance-tax'],
    sources: [
      { doc: 'act-2025', ref: 'Chapter IV Part D "Profits and gains of business or profession"' },
    ],
    unverified: [],
  },
  {
    id: 'income.dividends',
    taxYear: '2026-27',
    group: 'income',
    name: 'Dividends',
    help: 'Dividends credited to your bank account.',
    sections: {},
    flow: 'inflow',
    regimes: ['old', 'new'],
    feeds: ['income-tax', 'advance-tax'],
    sources: [
      { doc: 'act-2025', ref: 'Chapter IV Part F "Income from other sources"' },
      {
        doc: 'budget-2026',
        ref: 'Annexure to Part B (vi): no deduction for interest spent to earn dividends',
      },
    ],
    unverified: [],
  },
]
