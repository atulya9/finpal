import { computeAdvanceTax } from '../../advance-tax/compute'
import { formatInr } from '../../lib/format'
import type { GuideEntry } from '../types'

// Compute all worked examples directly from Finpal's advance tax engine so prose never drifts.
const lateMarchCase = computeAdvanceTax({
  financialYear: '2026-27',
  estimatedTotalTax: 200_000,
  tdsTcsCredit: 0,
  otherTaxCredit: 0,
  paidByJune: 0,
  paidBySeptember: 0,
  paidByDecember: 0,
  paidByMarch: 200_000,
})

const harbourMetCase = computeAdvanceTax({
  financialYear: '2026-27',
  estimatedTotalTax: 200_000,
  tdsTcsCredit: 0,
  otherTaxCredit: 0,
  paidByJune: 24_000, // 12% harbour
  paidBySeptember: 72_000, // 36% harbour
  paidByDecember: 150_000, // 75%
  paidByMarch: 200_000, // 100%
})

const harbourMissedCase = computeAdvanceTax({
  financialYear: '2026-27',
  estimatedTotalTax: 200_000,
  tdsTcsCredit: 0,
  otherTaxCredit: 0,
  paidByJune: 20_000, // 10% < 12% harbour → charged vs 15% (₹30,000)
  paidBySeptember: 72_000, // 36% harbour met
  paidByDecember: 150_000,
  paidByMarch: 200_000,
})

const shortfall234BCase = computeAdvanceTax({
  financialYear: '2026-27',
  estimatedTotalTax: 200_000,
  tdsTcsCredit: 0,
  otherTaxCredit: 0,
  paidByJune: 30_000,
  paidBySeptember: 90_000,
  paidByDecember: 150_000,
  paidByMarch: 150_000, // 75% < 90% threshold (₹1,80,000)
})

export const ADVANCE_TAX_GUIDE: GuideEntry = {
  slug: 'advance-tax-234b-234c-worked-examples',
  path: '/guides/advance-tax-234b-234c-worked-examples',
  title: 'Advance tax schedule & §234B / §234C worked examples',
  shortTitle: 'Advance tax & §234B / §234C examples',
  description:
    'Quarterly due dates (15% · 45% · 75% · 100%), the 12% / 36% safe harbours, and worked rupee calculations for §234B (now s.424) and §234C (now s.425) in tax year 2026–27.',
  seoTitle: 'Advance tax 234B and 234C worked examples (FY 2026–27) · Finpal',
  seoDescription:
    'Step-by-step worked examples for Indian advance tax instalments (15%, 45%, 75%, 100%), 12%/36% safe harbours, and 234B / 234C interest for FY 2026–27.',
  category: 'compliance',
  publishedAt: '20 November 2026',
  updatedAt: '20 November 2026',
  readingMinutes: 6,
  relatedTools: ['advance-tax', 'income-tax', 'capital-gains'],
  relatedGuides: ['ltcg-12-5-percent-exemption', 'income-tax-act-2025-section-mapping'],
  intro: [
    'If your estimated income tax for the year after TDS and TCS credit is ₹10,000 or more (§208, now s.404), tax is meant to be paid in four quarterly instalments during the year rather than all at once when filing your return.',
    'Falling behind triggers simple interest at 1% per month under §234C (now s.425) for missed quarterly targets, and §234B (now s.424) if total advance tax paid by 31 March is below 90% of your net tax liability. Every worked example below is computed directly with Finpal’s advance tax engine for tax year 2026–27.',
  ],
  sections: [
    {
      id: 'quarterly-schedule',
      heading: 'Quarterly instalments and safe harbours',
      blocks: [
        {
          type: 'p',
          text: 'For individuals and other non-corporate taxpayers, cumulative targets rise across four due dates. June and September include lower safe-harbour floors: if you meet the floor, §234C (now s.425) interest is waived for that quarter; if you miss the floor, interest applies against the full 15% or 45% target.',
        },
        {
          type: 'table',
          caption: 'Tax year 2026–27 advance tax due dates (non-corporate)',
          headers: ['Due date', 'Cumulative target', '§234C safe harbour', 'Interest window'],
          rows: [
            ['15 Jun 2026', '15%', '12%', '3 months × 1%'],
            ['15 Sep 2026', '45%', '36%', '3 months × 1%'],
            ['15 Dec 2026', '75%', 'None (full 75%)', '3 months × 1%'],
            ['15 Mar 2027', '100%', 'None (full 100%)', '1 month × 1%'],
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'What the 15 December deadline checks',
          text: 'Unlike June and September, 15 December has no lower safe-harbour floor. You must reach a full 75% cumulative payment (minus TDS/TCS already deducted) to avoid 3% interest (1% × 3 months) on the shortfall.',
        },
      ],
    },
    {
      id: 'example-late-march',
      heading: 'Example 1: ₹2,00,000 net tax paid entirely in March',
      blocks: [
        {
          type: 'p',
          text: `Suppose your estimated tax after TDS is ${formatInr(lateMarchCase.netTaxLiability)}, and you pay nothing in June, September, or December, then pay the full ${formatInr(lateMarchCase.totalPaid)} on 15 March 2027.`,
        },
        {
          type: 'table',
          caption: 'Quarter-by-quarter §234C calculation when paid only on 15 March',
          headers: [
            'Due date',
            'Required cumulative',
            'Paid cumulative',
            'Shortfall',
            '§234C interest',
          ],
          rows: lateMarchCase.instalments.map((row) => [
            row.dueDateLabel,
            `${formatInr(row.cumulativeRequired)} (${row.cumulativePercent}%)`,
            formatInr(row.cumulativePaid),
            formatInr(row.shortfallFor234C),
            `${formatInr(row.interest234C)} (${row.interestMonths234C} mo)`,
          ]),
        },
        {
          type: 'p',
          text: `Because 100% was cleared by 15 March, §234B (now s.424) interest is ${formatInr(lateMarchCase.interest234B)} (waived above 90%). Total §234C interest comes to ${formatInr(lateMarchCase.interest234C)} (${((lateMarchCase.interest234C / lateMarchCase.netTaxLiability) * 100).toFixed(2)}% of the net tax).`,
        },
      ],
    },
    {
      id: 'example-safe-harbour',
      heading: 'Example 2: How the 12% and 36% safe harbours work',
      blocks: [
        {
          type: 'p',
          text: `On the same ${formatInr(harbourMetCase.netTaxLiability)} net tax, the 15% June target is ${formatInr(harbourMetCase.instalments[0].cumulativeRequired)} and the 12% safe harbour is ${formatInr(24_000)}. Compare paying exactly 12% (${formatInr(24_000)}) vs falling slightly short at ${formatInr(20_000)} by 15 June:`,
        },
        {
          type: 'ul',
          items: [
            `Paid ${formatInr(24_000)} by 15 Jun (12%) and ${formatInr(72_000)} by 15 Sep (36%), then ${formatInr(150_000)} by 15 Dec and ${formatInr(200_000)} by 15 Mar: §234C interest is ${formatInr(harbourMetCase.interest234C)}.`,
            `Paid ${formatInr(20_000)} by 15 Jun (10% — misses the 12% floor): shortfall is measured against the full 15% target (${formatInr(30_000)}), not 12%. Shortfall = ${formatInr(harbourMissedCase.instalments[0].shortfallFor234C)}, so Q1 §234C interest = ${formatInr(harbourMissedCase.instalments[0].interest234C)} (${formatInr(10_000)} × 1% × 3 months).`,
          ],
        },
      ],
    },
    {
      id: 'example-234b',
      heading: 'Example 3: Missing the 90% threshold under §234B',
      blocks: [
        {
          type: 'p',
          text: `Suppose on ${formatInr(shortfall234BCase.netTaxLiability)} net tax you pay Q1 (${formatInr(30_000)}), Q2 (${formatInr(90_000)}), and Q3 (${formatInr(150_000)}) on time, so §234C interest up to December is ₹0 — but you make no payment in March. Total paid by 31 March is ${formatInr(shortfall234BCase.totalPaid)}, which is below the 90% threshold (${formatInr(shortfall234BCase.interest234BDetail.ninetyPercentThreshold)}).`,
        },
        {
          type: 'ul',
          items: [
            `March §234C (now s.425) charge: ${formatInr(shortfall234BCase.instalments[3].shortfallFor234C)} shortfall × 1% × 1 month = ${formatInr(shortfall234BCase.instalments[3].interest234C)}.`,
            `§234B (now s.424) charge applies to the full unpaid ${formatInr(shortfall234BCase.interest234BDetail.unpaidAmount)} (not just the gap to 90%) from 1 April 2027 until payment. Over a ${shortfall234BCase.interest234BDetail.months}-month filing window before return submission in July, that adds ${formatInr(shortfall234BCase.interest234B)} (${formatInr(shortfall234BCase.interest234BDetail.unpaidAmount)} × 1% × ${shortfall234BCase.interest234BDetail.months} months).`,
            `Combined modelled interest: ${formatInr(shortfall234BCase.totalInterest)}.`,
          ],
        },
      ],
    },
    {
      id: 'exceptions',
      heading: 'Common exemptions and capital gains timing',
      blocks: [
        {
          type: 'ul',
          items: [
            'Resident senior citizens (age 60+) with no business or profession income are generally exempt from paying advance tax during the year.',
            'Taxpayers whose net tax after TDS/TCS is under ₹10,000 (§208, now s.404) do not owe advance tax.',
            'Presumptive businesses (§44AD / §44ADA, now s.58) can pay 100% in a single instalment by 15 March.',
            'Capital gains or dividend spikes occurring later in the year carry special §234C relief if the remaining tax is paid in subsequent instalments (or by 31 March for post-15 March gains).',
          ],
        },
      ],
    },
  ],
  faqs: [
    {
      question: 'What happens if I pay 15 March advance tax on 28 March instead?',
      answer:
        'Payments made on or before 31 March still count toward the 90% threshold to avoid §234B (now s.424) interest, though paying after 15 March can still trigger the 1-month §234C (now s.425) charge.',
    },
    {
      question: 'Does TDS deducted by my employer count against advance tax?',
      answer:
        'Yes. Advance tax liability is checked on net tax after subtracting TDS and TCS credits. If your employer deducts adequate TDS on salary, you only need advance tax when non-salary income (interest, capital gains, rent, consulting) pushes unpaid tax to ₹10,000 or more.',
    },
    {
      question: 'Why does §234C round tax shortfalls to hundreds in official portal calculations?',
      answer:
        'Statutory interest calculations round shortfalls down to multiples of ₹100 and count whole months or part-months as full months. Finpal shows an integer-rupee planning sketch so you can spot shortfalls early; verify final portal challan interest when filing.',
    },
  ],
  sources: [
    {
      label: 'Income-tax Act, 2025 — §208 (now s.404), §234B (now s.424) & §234C (now s.425)',
      url: 'https://www.incometaxindia.gov.in/',
    },
    {
      label: 'Income Tax Department e-Filing portal — advance tax guidance',
      url: 'https://www.incometax.gov.in/iec/foportal/help/individual/return-applicable-1',
    },
  ],
  disclaimer:
    'Worked examples are planning estimates for tax year 2026–27 computed by Finpal’s simplified advance tax engine. Statutory rounding, capital-gains timing exceptions, and exact portal interest may differ.',
}
