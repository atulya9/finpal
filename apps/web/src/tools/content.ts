/**
 * Long-form explainer + FAQ copy for tool pages (SEO Phase C).
 * Single source for UI and FAQPage JSON-LD; Phase D can reuse for prerender.
 */

// Relative imports: also loaded from vite.config prerender (no `@/*` alias).
import { HRA_METRO_CITIES_LABEL } from '../lib/metro-cities'
import { TOOL_IDS, type ToolId } from './registry'

export type ToolFaq = {
  question: string
  answer: string
}

export type ToolSource = {
  label: string
  url: string
}

export type ToolContent = {
  id: ToolId
  /** Section heading (h2). */
  aboutTitle: string
  /** Intro / body paragraphs. */
  paragraphs: string[]
  /** What the calculator includes. */
  covers: string[]
  /** Explicit non-goals / limits. */
  doesNotCover: string[]
  faqs: ToolFaq[]
  /** Date the underlying tax rules or math assumptions were last reviewed. */
  rulesLastReviewed: string
  /** Primary legal or model sources for this tool. */
  sources: ToolSource[]
  /** Closing disclaimer (estimates, privacy). */
  disclaimer: string
}

export const TOOL_CONTENT: Record<ToolId, ToolContent> = {
  'income-tax': {
    id: 'income-tax',
    aboutTitle: 'About this income tax calculator',
    paragraphs: [
      'This tool sketches Indian income tax for individuals under the old and new regimes for tax year 2026–27, the first year under the Income-tax Act, 2025. Enter salary and other income, common exemptions, and Chapter VI-A (now Chapter VIII) deductions to compare estimated liability side by side.',
      'The new regime path follows the simplified slab structure with limited deductions. The old regime path applies a fuller deduction sketch so you can see when opting in might still matter. Results also include a provisional ITR form suggestion based on the income types you mark.',
      'Everything runs in your browser. Inputs can be saved on this device only — Finpal does not upload your numbers to a server.',
    ],
    covers: [
      'Old vs new regime comparison with rough total tax',
      'Common salary exemptions and Chapter VI-A deduction buckets',
      'Provisional ITR form guidance from the income types you select',
      'Handoff of recommended total tax into the advance tax planner',
    ],
    doesNotCover: [
      'Company, firm, or trust taxation',
      'Full surcharge / cess edge cases, MAT, or AMT detail',
      'Filing, e-verification, or portal submission',
      'Professional tax advice or representation before the department',
    ],
    faqs: [
      {
        question: 'Which tax year does this calculator use?',
        answer:
          'Rules and examples target tax year 2026–27 (1 Apr 2026 – 31 Mar 2027), which older guides call FY 2026–27 / AY 2027–28. Section references show the familiar 1961 number with the Income-tax Act, 2025 number, for example §80C (now s.123). Always confirm against official notifications for the year you file.',
      },
      {
        question: 'Is this a substitute for a tax professional?',
        answer:
          'No. Results are planning estimates only. Complex income, foreign assets, audits, or disputes need a qualified adviser or the Income Tax Department’s own guidance.',
      },
      {
        question: 'Does Finpal store my tax inputs online?',
        answer:
          'No. Calculations run on-device. Optional save uses localStorage in this browser only; clear it anytime from Settings.',
      },
      {
        question: 'Can I use this for both old and new tax regimes?',
        answer:
          'Yes. The page shows both regimes so you can compare. The “recommended” highlight is only a sketch based on lower estimated tax, not a legal election.',
      },
      {
        question: 'How do I plan quarterly advance tax from this result?',
        answer:
          'Use the Next step callout on the result card to send the recommended regime total into the advance tax tool on this device.',
      },
    ],
    rulesLastReviewed: '20 November 2026',
    sources: [
      {
        label: 'Income-tax Act, 2025 — s.202 new regime, s.156 rebate & Chapter VIII deductions',
        url: 'https://www.incometaxindia.gov.in/',
      },
      {
        label: 'Income Tax Department — individual return & slab guidance',
        url: 'https://www.incometax.gov.in/iec/foportal/help/individual/return-applicable-1',
      },
    ],
    disclaimer:
      'Estimates and form suggestions only — not tax advice. Verify with a professional or the Income Tax Department. Your inputs stay on this device.',
  },

  'take-home': {
    id: 'take-home',
    aboutTitle: 'About this take-home salary calculator',
    paragraphs: [
      'Estimate monthly in-hand pay from annual CTC for a typical Indian salaried structure. The sketch subtracts employee provident fund, ESI where applicable, professional tax, and an income-tax TDS estimate under the new tax regime for tax year 2026–27.',
      'CTC often includes employer contributions that never hit your bank account. This calculator separates cash earnings from non-cash CTC so the “take-home” figure is closer to what you might actually receive each month.',
      'Use it to compare offers or structure scenarios. For full old-regime tax planning, open the income tax calculator — you can hand off key fields on this device.',
    ],
    covers: [
      'CTC breakdown into basic, allowances, and employer contributions',
      'Employee PF, ESI, and professional tax sketches',
      'New-regime TDS estimate spread across months',
      'Handoff into the income tax calculator',
    ],
    doesNotCover: [
      'State-specific payroll rules beyond a simple professional tax input',
      'Old-regime TDS modelling in this tool',
      'Form 16 generation or employer compliance filings',
      'Variable pay, ESOPs, or gratuity optimisation advice',
    ],
    faqs: [
      {
        question: 'Why is take-home lower than CTC ÷ 12?',
        answer:
          'CTC usually includes employer PF, gratuity provisions, insurance, and other non-cash items. Employee PF, tax, and other deductions also reduce cash in hand.',
      },
      {
        question: 'Which tax regime is used for TDS?',
        answer:
          'This tool only sketches new-regime TDS. For old-regime comparisons, use the income tax calculator.',
      },
      {
        question: 'Is this the same as my payslip?',
        answer:
          'No. Employers may use different basic percentages, PF wage ceilings, ESI thresholds, and tax declarations. Treat the result as a planning sketch.',
      },
      {
        question: 'Are my CTC numbers uploaded anywhere?',
        answer:
          'No. All math runs in the browser; optional save stays in localStorage on this device.',
      },
    ],
    rulesLastReviewed: '20 November 2026',
    sources: [
      {
        label: 'Income-tax Act, 2025 — s.202 new tax regime & standard deduction',
        url: 'https://www.incometaxindia.gov.in/',
      },
      {
        label: 'Employees’ Provident Fund Organisation (EPFO)',
        url: 'https://www.epfindia.gov.in/',
      },
    ],
    disclaimer:
      'Estimates only — not payroll or Form 16. Only the new tax regime is supported for TDS here. Your inputs stay on this device.',
  },

  hra: {
    id: 'hra',
    aboutTitle: 'About this HRA exemption calculator',
    paragraphs: [
      'House rent allowance exemption under §10(13A) (now Sch. III (11)) and Rule 2A (now Rule 279 of the Income-tax Rules, 2026) is the least of three amounts: actual HRA received, rent paid minus 10% of salary, and a city-based percentage of salary (50% in notified metros, 40% elsewhere).',
      `For tax year 2026–27 this tool treats these cities as metro for the 50% leg: ${HRA_METRO_CITIES_LABEL}. Other cities use 40%. Rule 279 says salary “includes dearness allowance, if provided for under the terms of employment, but excludes all other allowances and perquisites” — enter the figures your payroll uses.`,
      'HRA relief is relevant when you claim the old regime (or other paths where HRA still applies). Pair this with the income tax calculator to see full liability. Numbers never leave this device.',
    ],
    covers: [
      'Three-leg HRA exemption comparison with the limiting factor highlighted',
      'Metro vs non-metro percentage of salary',
      'Annual exempt vs taxable HRA split',
      'Handoff of HRA fields into the income tax calculator',
    ],
    doesNotCover: [
      'Rent-free accommodation valuation under other sections',
      'Automatic landlord PAN compliance workflows',
      'State housing rules or rent control advice',
      'New-regime cases where HRA exemption is not available',
    ],
    faqs: [
      {
        question: 'Which cities count as metro for HRA?',
        answer: `For tax year 2026–27, Rule 279 of the Income-tax Rules, 2026 gives 50% of salary in: ${HRA_METRO_CITIES_LABEL}. Everywhere else uses 40%. Confirm against current rules if the list changes.`,
      },
      {
        question: 'What is “salary” for the HRA rule (Rule 279, formerly Rule 2A)?',
        answer:
          'Usually basic pay plus dearness allowance if the terms of employment so provide, for the period you received HRA. Enter the annual amount your employer uses for the HRA calculation.',
      },
      {
        question: 'Does this apply under the new tax regime?',
        answer:
          'HRA exemption under §10(13A) (now Sch. III (11)) is an old-regime style relief. Under the new regime, salary HRA exemption is generally not available — use this when you are modelling the old regime or checking the exemption amount itself.',
      },
      {
        question: 'Do I need my landlord’s PAN?',
        answer:
          'Tax rules may require landlord PAN when rent paid in a year exceeds a statutory threshold. This calculator does not file forms; check current requirements when you claim.',
      },
    ],
    rulesLastReviewed: '20 November 2026',
    sources: [
      {
        label: 'Income-tax Act, 2025 — §10(13A) (now Sch. III (11))',
        url: 'https://www.incometaxindia.gov.in/',
      },
      {
        label: 'Income-tax Rules, 2026 — Rule 279 (metro cities & salary definition)',
        url: 'https://www.incometaxindia.gov.in/',
      },
    ],
    disclaimer: `Estimates only — not tax advice. For tax year 2026–27, metro cities for HRA (50% of salary) are ${HRA_METRO_CITIES_LABEL}. Your inputs stay on this device.`,
  },

  'capital-gains': {
    id: 'capital-gains',
    aboutTitle: 'About this capital gains calculator',
    paragraphs: [
      'Estimate short-term and long-term capital gains for common Indian asset classes — listed equity and equity-oriented funds, other funds, property, gold, and debt-oriented holdings — using holding-period and rate sketches aimed at tax year 2026–27.',
      'You can enter multiple sale lines, transfer expenses, and simple brought-forward loss inputs. Equity-oriented results separate §111A (now s.196) STCG and §112A (now s.198) LTCG style buckets so you can see how net gains stack before you fold them into overall tax.',
      'Grandfathering, full indexation schedules, surcharge stacking, and set-off across every schedule are simplified or omitted. Use the income tax handoff for a rough place to park gains in the broader estimate.',
    ],
    covers: [
      'Per-line ST/LT classification by asset class holding periods',
      'Equity §111A / §112A style buckets and other ST/LT buckets',
      'Basic loss set-off sketches where the engine supports them',
      'Handoff of gain buckets into the income tax calculator',
    ],
    doesNotCover: [
      'Full Cost Inflation Index tables for every year',
      'Complete grandfathering of pre-2018 listed equity cost',
      'Business income vs capital gains characterisation disputes',
      'Securities transaction tax optimisation or broker contract notes',
    ],
    faqs: [
      {
        question: 'Is this only for stocks?',
        answer:
          'No. You can model several asset classes with different holding periods and rate sketches. Equity-oriented lines use the §111A / §112A-style buckets; others use non-equity ST/LT treatment in the engine.',
      },
      {
        question: 'Does it include surcharge and cess?',
        answer:
          'The capital gains module focuses on gain classification and simple tax-on-gains sketches. Full surcharge layering may be incomplete — treat totals as directional.',
      },
      {
        question: 'Can I set off losses?',
        answer:
          'Limited brought-forward and current-year loss inputs are supported where implemented. Complex inter-head set-off still needs a full return working paper.',
      },
      {
        question: 'Will my trade data leave the device?',
        answer: 'No. Sale lines and costs stay in the browser unless you clear storage yourself.',
      },
    ],
    rulesLastReviewed: '20 November 2026',
    sources: [
      {
        label:
          'Income-tax Act, 2025 — §111A (now s.196), §112A (now s.198) & §§70/74 (now s.108 / s.111)',
        url: 'https://www.incometaxindia.gov.in/',
      },
      {
        label: 'Income Tax Department — capital gains return guidance',
        url: 'https://www.incometax.gov.in/iec/foportal/help/individual/return-applicable-1',
      },
    ],
    disclaimer:
      'Estimates only — not tax advice. Grandfathering, full indexation, and surcharge are out of scope or simplified. Your inputs stay on this device.',
  },

  fire: {
    id: 'fire',
    aboutTitle: 'About this FIRE calculator',
    paragraphs: [
      'FIRE (Financial Independence, Retire Early) planning asks how large a corpus you need and how long it may take to get there. This tool projects multi-line investments and expenses, optional end dates on cashflows, and several safe withdrawal rate targets so you can compare “lean” vs “comfortable” independence numbers.',
      'Returns, inflation, and life events are assumptions you control. The chart is a planning sketch, not a market forecast. You can append SIP or EMI-related cashflows from other Finpal tools via on-device handoffs.',
      'Nothing is sent to a server — experiment with scenarios privately.',
    ],
    covers: [
      'Multiple investment and expense lines with optional end dates',
      'Several withdrawal-rate FIRE numbers on one plan',
      'Growth chart of corpus over time under your assumptions',
      'Handoffs from step-up SIP and loan EMI tools',
    ],
    doesNotCover: [
      'Guaranteed returns or product recommendations',
      'Tax-efficient withdrawal sequencing advice',
      'Pension, annuity, or social security modelling for India in detail',
      'Monte Carlo or sequence-of-returns risk engines',
    ],
    faqs: [
      {
        question: 'What is a safe withdrawal rate (SWR)?',
        answer:
          'SWR is a planning rule of thumb for how much of a corpus you might withdraw per year in retirement. Common sketches use rates like 3–4%; your risk tolerance and asset mix may differ.',
      },
      {
        question: 'Are investment returns guaranteed?',
        answer:
          'No. Enter assumed rates for illustration only. Actual markets, fees, and taxes will differ.',
      },
      {
        question: 'Can I model SIPs that stop after N years?',
        answer:
          'Yes. Investment and expense lines can use end dates or every-N-months patterns where the form allows, so temporary cashflows do not run forever by mistake.',
      },
      {
        question: 'Is this financial advice?',
        answer:
          'No. It is a private planning sketch. Major decisions deserve a human adviser and your own research.',
      },
    ],
    rulesLastReviewed: '20 November 2026',
    sources: [
      {
        label: 'Finpal projection model — compounding, inflation & safe withdrawal rate notes',
        url: '/methodology#assumptions',
      },
    ],
    disclaimer:
      'Estimates only — markets, inflation, and goals can differ a lot from these assumptions. Not investment advice. Your inputs stay on this device.',
  },

  'step-up-sip': {
    id: 'step-up-sip',
    aboutTitle: 'About this step-up SIP calculator',
    paragraphs: [
      'A step-up SIP increases the monthly investment once a year (for example by a fixed percentage) so contributions can grow with income. This tool projects maturity value under an assumed return, shows year-by-year contributions vs growth, and can compare against a flat SIP with the same starting amount.',
      'Optional inflation adjustment helps you read a “real” corpus sketch. You can send the monthly SIP (and optional corpus) into the FIRE calculator as investment lines without retyping — still on this device only.',
      'Past or assumed returns are not promises. Use the table to understand sensitivity, not to pick funds.',
    ],
    covers: [
      'Annual step-up percentage on monthly SIP',
      'Maturity projection and year-by-year schedule',
      'Optional inflation-adjusted view',
      'Handoff into the FIRE calculator',
    ],
    doesNotCover: [
      'Fund selection, expense ratios, or exit loads',
      'Tax on equity/debt mutual fund gains (see capital gains tool)',
      'SIP pause, skip, or market-timing strategies',
      'Guaranteed returns from any AMC or instrument',
    ],
    faqs: [
      {
        question: 'What does “step-up” mean?',
        answer:
          'Each year the monthly SIP amount increases by the step-up rate you enter (for example 10% more than the previous year’s monthly amount).',
      },
      {
        question: 'Is the return rate fixed in real markets?',
        answer:
          'No. You choose an assumed annual return for illustration. Actual NAV paths vary widely.',
      },
      {
        question: 'Can I compare with a SIP that never increases?',
        answer:
          'Yes. The projection can show how a flat SIP with the same starting monthly amount would differ under the same return assumption.',
      },
      {
        question: 'How do I use this with FIRE planning?',
        answer:
          'Use the Next step callout to append this SIP (and corpus, if any) as investment lines in the FIRE tool on this device.',
      },
    ],
    rulesLastReviewed: '20 November 2026',
    sources: [
      {
        label: 'Finpal projection model — monthly compounding & inflation deflation notes',
        url: '/methodology#assumptions',
      },
    ],
    disclaimer:
      'Planning estimate only — not investment advice. Markets and fund returns vary. Your inputs stay on this device.',
  },

  'loan-emi': {
    id: 'loan-emi',
    aboutTitle: 'About this loan EMI calculator',
    paragraphs: [
      'Estimate a fixed monthly EMI on a reducing-balance loan from principal, annual interest rate, and tenure. The schedule splits principal vs interest over time and can factor optional prepayments so you can see interest saved and months cut from the loan.',
      'Banks may use different day-count conventions, floating-rate resets, processing fees, or insurance add-ons. Treat the EMI and charts as a planning sketch before you read a sanction letter.',
      'You can hand monthly EMI (until close) and prepayment patterns into the FIRE calculator as expense lines — private to this browser.',
    ],
    covers: [
      'Fixed EMI for reducing-balance amortisation',
      'Total interest and principal/interest mix',
      'Year-wise view and optional prepayments',
      'Handoff into the FIRE calculator as expenses',
    ],
    doesNotCover: [
      'Floating-rate path simulation or repo-linked resets',
      'Processing fees, GST on charges, or foreclosure penalties',
      'Credit score, eligibility, or bank offer comparison',
      'Legal mortgage or stamp-duty advice',
    ],
    faqs: [
      {
        question: 'Is EMI calculated on reducing balance?',
        answer:
          'Yes. Interest is applied on the outstanding principal in the standard amortisation sketch used here, not on the original full principal every month.',
      },
      {
        question: 'Can I model part-prepayments?',
        answer:
          'Yes. Add prepayment rows where supported; the engine shortens tenure or interest depending on the implementation for that schedule.',
      },
      {
        question: 'Will this match my bank’s EMI exactly?',
        answer:
          'Often close, not always exact. Lenders may round differently, charge fees, or use floating rates. Use the bank’s quote for commitments.',
      },
      {
        question: 'Is this lending advice?',
        answer:
          'No. It is a private EMI sketch. Borrowing decisions need the lender’s documents and your own judgment.',
      },
    ],
    rulesLastReviewed: '20 November 2026',
    sources: [
      {
        label: 'Finpal projection model — reducing-balance amortisation & prepayment notes',
        url: '/methodology#assumptions',
      },
    ],
    disclaimer:
      'Not lending advice. Banks may charge processing fees, floating rates, and different day-count conventions. Your inputs stay on this device.',
  },

  'advance-tax': {
    id: 'advance-tax',
    aboutTitle: 'About this advance tax calculator',
    paragraphs: [
      'If estimated tax for the year is ₹10,000 or more after TDS/TCS, individuals generally pay income tax in instalments (advance tax) rather than only at filing. This tool spreads an estimated annual tax across the usual 15% · 45% · 75% · 100% checkpoints and sketches interest under §234B (now s.424) and §234C (now s.425) when instalments look short.',
      'Feed total tax from the income tax calculator via the on-device Next step handoff, or type an estimate yourself. Due dates follow the tax year 2026–27 sketch embedded in the engine.',
      'Pay actual advance tax on the Income Tax portal (ITNS challan). This page does not file or pay on your behalf.',
    ],
    covers: [
      'Quarterly instalment amounts from estimated total tax',
      'Simple §234B / §234C interest sketch when shortfalls appear',
      'Tax year label for the active ruleset',
      'Handoff from the income tax calculator',
    ],
    doesNotCover: [
      'Portal payment, challan generation, or AIS reconciliation',
      'Day-count precision and every statutory exception',
      'Corporate advance tax calendars',
      'Final self-assessment tax after return preparation',
    ],
    faqs: [
      {
        question: 'When do I need to pay advance tax?',
        answer:
          'When estimated tax after TDS/TCS is ₹10,000 or more (§208, now s.404). Farmers and some cases have exceptions — confirm official criteria.',
      },
      {
        question: 'What are the usual instalment percentages?',
        answer:
          'A common individual sketch is 15%, 45%, 75%, and 100% of estimated tax by successive due dates in the financial year. This tool follows that pattern for tax year 2026–27.',
      },
      {
        question: 'How accurate is the §234B / §234C interest?',
        answer:
          'It is a simplified monthly 1% style sketch for planning. Exact day counts, deferrals, and special cases can differ on the portal.',
      },
      {
        question: 'Where do I get the tax figure to enter?',
        answer:
          'Use Finpal’s income tax calculator and the Next step callout, or enter any estimate you trust from your own workings.',
      },
    ],
    rulesLastReviewed: '20 November 2026',
    sources: [
      {
        label: 'Income-tax Act, 2025 — §208 (now s.404), §234B (now s.424) & §234C (now s.425)',
        url: 'https://www.incometaxindia.gov.in/',
      },
      {
        label: 'Income Tax Department — advance tax & e-Pay Tax guidance',
        url: 'https://www.incometax.gov.in/iec/foportal/help/individual/return-applicable-1',
      },
    ],
    disclaimer:
      'Planning estimates only — not tax advice. Pay advance tax via the Income Tax portal. Interest is a simplified model. Your inputs stay on this device.',
  },
}

export function getToolContent(id: ToolId): ToolContent {
  return TOOL_CONTENT[id]
}

export function isToolContentComplete(): boolean {
  return TOOL_IDS.every((id) => {
    const c = TOOL_CONTENT[id]
    return (
      c.id === id &&
      c.paragraphs.length >= 2 &&
      c.covers.length >= 3 &&
      c.doesNotCover.length >= 3 &&
      c.faqs.length >= 3 &&
      c.faqs.length <= 6 &&
      c.rulesLastReviewed.length > 0 &&
      c.sources.length >= 1 &&
      c.disclaimer.length > 20
    )
  })
}
