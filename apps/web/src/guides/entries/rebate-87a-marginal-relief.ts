import { formatInr } from '../../lib/format'
import { computeTax } from '../../tax-engine/compute'
import type { GuideEntry } from '../types'

const SALARIED_LEVELS = [
  1_200_000, 1_275_000, 1_285_000, 1_300_000, 1_325_000, 1_345_000, 1_350_000, 1_400_000,
] as const

const salariedRows = SALARIED_LEVELS.map((salaryIncome) => {
  const res = computeTax({ regime: 'new', salaryIncome })
  return {
    salaryIncome,
    res,
  }
})

const at1275 = salariedRows.find((r) => r.salaryIncome === 1_275_000)!.res
const at1300 = salariedRows.find((r) => r.salaryIncome === 1_300_000)!.res
const at1350 = salariedRows.find((r) => r.salaryIncome === 1_350_000)!.res
const at1400 = salariedRows.find((r) => r.salaryIncome === 1_400_000)!.res

const oldAt500 = computeTax({ regime: 'old', salaryIncome: 550_000 })
const oldAt520 = computeTax({ regime: 'old', salaryIncome: 570_000 })

export const REBATE_87A_GUIDE: GuideEntry = {
  slug: '87a-rebate-marginal-relief',
  path: '/guides/87a-rebate-marginal-relief',
  title: '§87A rebate and marginal relief above ₹12 lakh',
  shortTitle: '§87A rebate & marginal relief',
  description:
    'How the ₹12 lakh taxable income rebate (₹12.75 lakh salaried) works under §87A (now s.156), where marginal relief smooths the cliff, and why special-rate capital gains behave differently.',
  seoTitle: 'Section 87A rebate & marginal relief (FY 2026–27) · Finpal',
  seoDescription:
    'Worked new-regime table for the ₹12 lakh Section 87A (s.156) rebate, ₹12.75 lakh salaried zero-tax threshold, and marginal relief up to ₹13.45 lakh for FY 2026–27.',
  category: 'tax',
  publishedAt: '20 November 2026',
  updatedAt: '20 November 2026',
  readingMinutes: 5,
  relatedTools: ['income-tax', 'take-home', 'capital-gains'],
  relatedGuides: ['income-tax-act-2025-section-mapping', 'ltcg-12-5-percent-exemption'],
  intro: [
    'Under the new tax regime (§115BAC, now s.202) for tax year 2026–27, resident individuals whose total taxable income is ₹12,00,000 or less pay zero ordinary slab tax after the §87A (now s.156) rebate of up to ₹60,000. For salaried taxpayers claiming the ₹75,000 standard deduction, zero tax extends up to ₹12,75,000 of gross salary.',
    'Crossing ₹12,00,000 taxable income by even ₹10,000 would otherwise trigger ₹60,000+ of slab tax overnight. Marginal relief prevents that cliff by capping tax (before 4% cess) at the excess income above ₹12,00,000.',
  ],
  sections: [
    {
      id: 'salaried-cliff-table',
      heading: 'How marginal relief works between ₹12.75 lakh and ₹13.5 lakh salary',
      blocks: [
        {
          type: 'p',
          text: 'The table below runs Finpal’s tax engine across salaried gross incomes from ₹12,00,000 to ₹14,00,000 (resident, below age 60, standard deduction ₹75,000, new regime):',
        },
        {
          type: 'table',
          caption: 'Salaried new-regime tax across the §87A (now s.156) marginal-relief band',
          headers: [
            'Gross salary',
            'Taxable (after ₹75k SD)',
            'Slab tax before relief',
            'Tax after relief (pre-cess)',
            'Total tax (incl. 4% cess)',
          ],
          rows: salariedRows.map(({ salaryIncome, res }) => [
            formatInr(salaryIncome),
            formatInr(res.ordinaryTaxableIncome),
            formatInr(res.taxBeforeRebate),
            formatInr(res.taxAfterRebate),
            formatInr(res.totalTax),
          ]),
        },
        {
          type: 'ul',
          items: [
            `At ${formatInr(1_275_000)} gross salary (${formatInr(at1275.ordinaryTaxableIncome)} taxable): slab tax is ${formatInr(at1275.taxBeforeRebate)}, fully offset by the ${formatInr(at1275.rebate87A)} §87A (now s.156) rebate → total tax ${formatInr(at1275.totalTax)}.`,
            `At ${formatInr(1_300_000)} gross salary (${formatInr(at1300.ordinaryTaxableIncome)} taxable): slab tax is ${formatInr(at1300.taxBeforeRebate)}, but income above ₹12,00,000 is only ${formatInr(25_000)}. Marginal relief caps pre-cess tax at ${formatInr(at1300.taxAfterRebate)}, plus 4% cess → ${formatInr(at1300.totalTax)}.`,
            `Crossover point: around ${formatInr(1_350_000)} gross salary (${formatInr(at1350.ordinaryTaxableIncome)} taxable), the normal slab tax (${formatInr(at1350.taxBeforeRebate)}) drops below the excess over ₹12 lakh (${formatInr(75_000)}), so marginal relief phases out naturally and regular slabs apply up to ${formatInr(1_400_000)} (${formatInr(at1400.totalTax)} total tax) and beyond.`,
          ],
        },
      ],
    },
    {
      id: 'old-vs-new-rebate',
      heading: 'Old regime rebate vs new regime rebate',
      blocks: [
        {
          type: 'p',
          text: `Under the old regime, the §87A (now s.156) rebate stays capped at ₹12,500 for taxable income up to ₹5,00,000 (₹5,50,000 gross salary with the ₹50,000 old-regime standard deduction, producing ${formatInr(oldAt500.totalTax)} tax). Unlike the new regime, the old regime does not provide marginal relief above ₹5,00,000: at ${formatInr(570_000)} gross salary (${formatInr(oldAt520.ordinaryTaxableIncome)} taxable), old-regime tax jumps directly to ${formatInr(oldAt520.totalTax)}.`,
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Residency condition',
          text: 'Only resident individuals (including RNOR treated as resident under the Act) qualify for §87A (now s.156). Non-residents do not receive the rebate or marginal relief under either regime.',
        },
      ],
    },
    {
      id: 'special-rate-income',
      heading: 'What happens with equity LTCG and STCG',
      blocks: [
        {
          type: 'p',
          text: 'Two rules matter if you have capital gains alongside salary:',
        },
        {
          type: 'ul',
          items: [
            'Total income threshold check: special-rate capital gains (such as listed equity STCG under §111A, now s.196, or LTCG under §112A, now s.198) still count toward total income when testing whether you cross the ₹12,00,000 limit.',
            'No §87A rebate on §112A tax: statute bars using §87A (now s.156) to offset long-term equity capital gains tax under §112A (now s.198), and special-rate income is generally excluded from slab-tax rebate relief.',
          ],
        },
      ],
    },
  ],
  faqs: [
    {
      question: 'Is ₹12.75 lakh completely tax-free even if I have bank interest too?',
      answer:
        'Only total taxable income up to ₹12,00,000 is covered by the rebate. If you earn ₹12,75,000 salary (₹12,00,000 after the ₹75,000 standard deduction) plus ₹40,000 savings/FD interest, total taxable income becomes ₹12,40,000 and enters the marginal-relief band.',
    },
    {
      question: 'Does marginal relief cover the 4% health and education cess?',
      answer:
        'Marginal relief caps basic tax before cess so it does not exceed the income above ₹12,00,000. The 4% health and education cess is then added on top of that reduced tax.',
    },
    {
      question: 'Why does §87A marginal relief not apply to non-residents?',
      answer:
        '§87A (now s.156) applies strictly to individuals resident in India. Non-residents pay slab tax starting from the basic exemption slab without the ₹60,000 rebate.',
    },
  ],
  sources: [
    {
      label: 'Income-tax Act, 2025 — s.156 (formerly §87A) & s.202 (formerly §115BAC)',
      url: 'https://www.incometaxindia.gov.in/',
    },
    {
      label: 'Income Tax Department — slabs & rebate guidance',
      url: 'https://www.incometax.gov.in/iec/foportal/help/individual/return-applicable-1',
    },
  ],
  disclaimer:
    'Computed with Finpal’s tax year 2026–27 engine. Estimates only — verify edge cases involving special-rate capital gains or non-resident status before filing.',
}
