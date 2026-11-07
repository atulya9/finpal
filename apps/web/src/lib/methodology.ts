/**
 * Copy for /methodology: what Finpal assumes and what it leaves out (#253).
 * Pure data, rendered by MethodologyPage and the build-time prerender.
 */

// Relative imports: also loaded from vite.config prerender (no `@/*` alias).
import type { ToolId } from '../tools/registry'
import { HRA_METRO_CITIES_LABEL } from './metro-cities'

export const METHODOLOGY_PATH = '/methodology'

export const METHODOLOGY_UPDATED = '8 November 2026'

/** Where to report a wrong number. Public tracker: no private details. */
export const METHODOLOGY_REPORT_URL = 'https://github.com/atulya9/finpal/issues'

export type MethodologySection = {
  id: string
  title: string
  paragraphs?: string[]
  bullets?: string[]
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
    id: 'privacy',
    title: 'Where your numbers go',
    paragraphs: [
      'Nowhere. Calculations run in your browser. Saved inputs stay in this browser’s local storage until you clear them in Settings.',
    ],
  },
]

/**
 * "Who builds Finpal" trust section — #181 fills this in. Keep it null until then;
 * MethodologyPage and the prerender render it between the sections above and the
 * "Found a mistake?" block once it is set.
 */
export const WHO_BUILDS_FINPAL: MethodologySection | null = null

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
