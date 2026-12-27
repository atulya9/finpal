/**
 * Copy for /methodology: what Finpal assumes and what it leaves out (#253).
 * Pure data, rendered by MethodologyPage and the build-time prerender.
 */

// Relative imports: also loaded from vite.config prerender (no `@/*` alias).
import type { ToolId } from '../tools/registry'
import { HRA_METRO_CITIES_LABEL } from './metro-cities'

export const METHODOLOGY_PATH = '/methodology'

export const METHODOLOGY_UPDATED = '20 November 2026'

/** Where to report a wrong number. Public tracker: no private details. */
export const METHODOLOGY_REPORT_URL = 'https://github.com/atulya9/finpal/issues'

export type MethodologyLink = {
  label: string
  href: string
}

export type MethodologySection = {
  id: string
  title: string
  paragraphs?: string[]
  bullets?: string[]
  links?: readonly MethodologyLink[]
}

export type RuleChangelogEntry = {
  date: string
  summary: string
}

export const METHODOLOGY_INTRO =
  'Every Finpal result is an estimate for planning. It is not tax, legal, investment, or lending advice, and it is not a filing tool. This page lists the rules the calculators follow, the simplifications they make, and what they leave out, so you can judge how far to rely on a number.'

export const METHODOLOGY_SECTIONS: readonly MethodologySection[] = [
  {
    id: 'law',
    title: 'Tax year and law',
    paragraphs: [
      'Tax calculators target tax year 2026–27 (1 April 2026 to 31 March 2027), the first year under the Income-tax Act, 2025. That Act replaced the old “previous year” and “assessment year” pair with a single tax year, so older guides may call the same period FY 2026–27 / AY 2027–28.',
      'Section references show the familiar 1961 number with the new one, for example §80C (now s.123) or §234B (now s.424). Each new number was checked against the official text of the Income-tax Act, 2025 as amended by the Finance Act, 2026; HRA follows Rule 279 of the Income-tax Rules, 2026.',
      'Tax rules change every Budget. When a tool says a rule is simplified, the official Act, Rules, and the Income Tax Department’s portal take precedence.',
    ],
  },
  {
    id: 'assumptions',
    title: 'What the calculators assume',
    bullets: [
      'You are an individual, resident in India unless the income tax tool lets you pick otherwise. Hindu undivided families, firms, companies, and trusts are not modelled.',
      'The new regime (§115BAC, now s.202) is the default. The old regime is shown for comparison with the deductions you enter.',
      'Slab rates, the standard deduction, the §87A (now s.156) rebate with its marginal relief, surcharge with threshold relief, and 4% health and education cess follow the 2026–27 rules built into the engine.',
      'Deductions use the amounts you type, capped at their limits. §80G donations are taken at the full amount entered (no 50% or 10%-of-income test), and other Chapter VIII deductions are one simplified total.',
      `HRA exemption is the least of HRA received, rent minus 10% of salary, and 50% of salary in ${HRA_METRO_CITIES_LABEL} (40% elsewhere).`,
      'Take-home pay estimates TDS under the new regime only, with simple PF, ESI, and professional tax inputs.',
      'Capital gains use asset-class holding periods and the §111A / §112A rates; non-equity short-term gains use a flat 20% sketch unless you send them to the income tax tool, which taxes them at your slab rate.',
      'Advance tax uses the 15% / 45% / 75% / 100% instalments and simple interest at 1% per month for §234B / §234C, counted in whole months.',
      'FIRE, step-up SIP, and loan EMI use the returns, inflation, and interest rates you enter. They are projections, not forecasts.',
      'Money is rounded to the nearest rupee at each step the engine shows.',
    ],
  },
  {
    id: 'out-of-scope',
    title: 'What is out of scope',
    bullets: [
      'Filing a return, paying tax, generating challans, or reconciling with AIS / Form 26AS.',
      'Non-resident taxation, foreign income and assets, and tax treaty relief.',
      'Business accounts beyond the presumptive-taxation flag, audits, and depreciation schedules.',
      'Every statutory exception: exact day counts for interest, special-rate incomes such as lottery winnings, agricultural income integration, and rare deductions.',
      'Full Cost Inflation Index tables, automatic grandfathering prices, and broker contract notes.',
      'Choosing investments, loans, or insurance for you. Finpal does not recommend products.',
      'Representation before the Income Tax Department, or any advice that depends on your full facts.',
    ],
  },
  {
    id: 'testing',
    title: 'How the engines are tested',
    paragraphs: [
      'Every calculator runs on a standalone pure TypeScript engine separated from React components and browser storage. Whenever a rule or formula changes, automated unit tests verify boundary behaviour before deployment.',
    ],
    bullets: [
      'Slab thresholds, standard deduction, §87A (now s.156) rebate and marginal relief, surcharge threshold relief, and 4% cess are tested with exact rupee assertions.',
      'HRA tests verify all three Rule 279 (formerly Rule 2A) legs and metro vs non-metro cities; capital gains tests verify holding-period classification, §§70/74 (now s.108 / s.111) loss set-off, and §55(2)(ac) (now s.90(7)) grandfathering.',
      'Advance tax tests verify the 15% / 45% / 75% / 100% schedule, June (12%) and September (36%) harbours under §234C (now s.425), and the 90% threshold under §234B (now s.424).',
      'Golden test suites pin the income tax, HRA, capital gains, and advance tax engines to official statutory and Income Tax Department worked examples.',
      'Automated source checks verify that every old-to-new section pair in Finpal copy matches the verified Income-tax Act, 2025 mapping.',
    ],
  },
  {
    id: 'sources',
    title: 'Primary rule sources',
    paragraphs: [
      'Tax rules and section citations are checked against official legislative and Income Tax Department publications rather than secondary summaries alone.',
    ],
    bullets: [
      'Income-tax Act, 2025 (Act 30 of 2025) as amended by the Finance Act, 2026.',
      'Income-tax Rules, 2026 (G.S.R. 198(E), 20 March 2026) — including Rule 279 for HRA.',
      'Income Tax Department e-Filing portal guidance for individual returns, slabs, rebate, and advance tax.',
    ],
    links: [
      {
        label: 'Income Tax Department — Acts & Rules (incometaxindia.gov.in)',
        href: 'https://www.incometaxindia.gov.in/',
      },
      {
        label: 'Income Tax Department e-Filing portal (incometax.gov.in)',
        href: 'https://www.incometax.gov.in/iec/foportal/help/individual/return-applicable-1',
      },
    ],
  },
  {
    id: 'privacy',
    title: 'Where your numbers go',
    paragraphs: [
      'Nowhere. Calculations run in your browser. Saved inputs stay in this browser’s local storage until you clear them in Settings.',
    ],
  },
]

export const WHO_BUILDS_FINPAL: MethodologySection | null = {
  id: 'who-builds-finpal',
  title: 'Who builds Finpal',
  paragraphs: [
    'Finpal is built and maintained independently in India by Atulya Tibrewal. The website and mobile app are open-source under the AGPL-3.0 licence — anyone can inspect the exact tax slabs, formulas, and unit tests in the repository.',
    'Finpal carries no ads, no affiliate links, no lead-generation forms, and no sponsored financial products. Estimates are meant to give Indian taxpayers and planners a transparent starting sketch without handing personal numbers to third parties.',
  ],
  links: [
    { label: 'Atulya Tibrewal on GitHub', href: 'https://github.com/atulya9' },
    { label: 'Finpal source repository', href: 'https://github.com/atulya9/finpal' },
  ],
}

export const RULE_CHANGELOG: readonly RuleChangelogEntry[] = [
  {
    date: '2026-11-20',
    summary:
      'Added primary-source citations and review dates across all tools, documented testing methodology, and published creator details.',
  },
  {
    date: '2026-11-08',
    summary:
      'Updated terminology for tax year 2026–27 under the Income-tax Act, 2025 as amended by the Finance Act, 2026, and HRA Rule 279 under the Income-tax Rules, 2026.',
  },
  {
    date: '2026-07-10',
    summary:
      'Initial tax year 2026–27 release covering old and new regime slabs, ₹12 lakh §87A rebate with marginal relief, capital gains asset-class rules, and advance tax sketches.',
  },
]

export const METHODOLOGY_REPORT_TEXT =
  'If a number looks wrong, open an issue on Finpal’s GitHub repository with the tool, the inputs that matter, and what you expected. Issues are public, so leave out your name, PAN, and anything you would not post online.'

/**
 * Short line shown next to every calculator result, linking to /methodology. A Record so
 * a new tool cannot ship without one.
 */
export const RESULT_DISCLAIMER: Record<ToolId, string> = {
  'income-tax': 'Estimate, not tax advice.',
  'take-home': 'Estimate, not tax advice.',
  hra: 'Estimate, not tax advice.',
  'capital-gains': 'Estimate, not tax advice.',
  'advance-tax': 'Estimate, not tax advice.',
  fire: 'Estimate, not investment advice.',
  'step-up-sip': 'Estimate, not investment advice.',
  'loan-emi': 'Estimate, not lending advice.',
}

export const RESULT_DISCLAIMER_LINK_LABEL = 'Assumptions and limits'
