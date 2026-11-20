import { fireNumberForRate } from '../../fire/compute'
import { formatInr } from '../../lib/format'
import type { GuideEntry } from '../types'

const EXPENSE_LEVELS = [6_00_000, 12_00_000, 18_00_000, 24_00_000] as const

const fireMatrix = EXPENSE_LEVELS.map((annualExpenses) => ({
  annualExpenses,
  swr30: Math.round(fireNumberForRate(annualExpenses, 0.03)),
  swr35: Math.round(fireNumberForRate(annualExpenses, 0.035)),
  swr40: Math.round(fireNumberForRate(annualExpenses, 0.04)),
}))

const sample12L = fireMatrix.find((r) => r.annualExpenses === 12_00_000)!

export const FIRE_NUMBER_GUIDE: GuideEntry = {
  slug: 'fire-number-india',
  path: '/guides/fire-number-india',
  title: 'Calculating your FIRE number in India',
  shortTitle: 'FIRE number for India',
  description:
    'How Safe Withdrawal Rates (3% vs 3.5% vs 4%) translate annual household spending into a target retirement corpus in India, and how temporary cashflows like home-loan EMIs fit in.',
  seoTitle: 'FIRE number calculator guide for India (3% vs 3.5% vs 4% SWR) · Finpal',
  seoDescription:
    'Target FIRE corpus tables for ₹6L–₹24L annual Indian expenses at 3%, 3.5%, and 4% safe withdrawal rates, plus inflation and finite-EMI planning.',
  category: 'investing',
  publishedAt: '20 November 2026',
  updatedAt: '20 November 2026',
  readingMinutes: 5,
  relatedTools: ['fire', 'step-up-sip', 'loan-emi'],
  relatedGuides: ['step-up-sip-vs-flat-sip', 'ltcg-12-5-percent-exemption'],
  intro: [
    'Your FIRE (Financial Independence, Retire Early) number is the investment corpus needed so withdrawals can cover annual living expenses sustainably. It equals Annual Retirement Expenses ÷ Safe Withdrawal Rate (SWR): at 4% SWR that is 25× annual expenses; at a more conservative 3% SWR it is 33.3×.',
    'Indian early retirees often test lower withdrawal rates (3%–3.5%) than the classic US 4% rule because longer retirements (35–50 years), local inflation in healthcare and education, and capital-gains taxes reduce real portfolio longevity.',
  ],
  sections: [
    {
      id: 'corpus-table',
      heading: 'Target FIRE corpus by annual spending (in today’s rupees)',
      blocks: [
        {
          type: 'p',
          text: 'The figures below use today’s rupees. Note that by the time you reach retirement in 10–20 years, your nominal corpus target will also scale up with cumulative inflation:',
        },
        {
          type: 'table',
          caption: 'FIRE corpus in today’s ₹ at 3%, 3.5%, and 4% safe withdrawal rates',
          headers: [
            'Annual expenses (today’s ₹)',
            'Monthly equivalent',
            '4% SWR (25×)',
            '3.5% SWR (~28.6×)',
            '3% SWR (~33.3×)',
          ],
          rows: fireMatrix.map((row) => [
            formatInr(row.annualExpenses),
            `${formatInr(Math.round(row.annualExpenses / 12))}/mo`,
            formatInr(row.swr40),
            formatInr(row.swr35),
            formatInr(row.swr30),
          ]),
        },
        {
          type: 'p',
          text: `For a household spending ${formatInr(sample12L.annualExpenses)} a year (₹1,00,000/month), the baseline 4% target is ${formatInr(sample12L.swr40)}, while a conservative 3% buffer calls for ${formatInr(sample12L.swr30)}.`,
        },
      ],
    },
    {
      id: 'indian-adjustments',
      heading: 'Adjustments that matter for Indian plans',
      blocks: [
        {
          type: 'ul',
          items: [
            'Separate perpetual vs ending expenses: A home loan EMI that ends in 12 years should NOT be multiplied by 25× or 33× forever. Model it as an expense line with an end date so your long-term FIRE number reflects post-EMI living costs.',
            'Lump-sum future goals: Education milestones, car replacements, or weddings belong as one-time future cashflows rather than permanent annual spend.',
            'Inflation differentiation: Everyday household groceries may inflate around 6%, while school/medical costs can run higher — model separate expense lines if one category dominates.',
            'Taxes on withdrawal: Capital gains under §112A (now s.198) and debt redemptions reduce net spendable cash, so build a margin or keep effective post-tax return realistic.',
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Combine Loan EMI, Step-up SIP, and FIRE',
          text: 'Finpal lets you project your Step-up SIP and Loan EMI schedule separately, then send both straight into the FIRE calculator as finite cashflow lines on your device.',
        },
      ],
    },
  ],
  faqs: [
    {
      question: 'Should I use 3%, 3.5%, or 4% in India?',
      answer:
        'A 30+ year horizon with 6–7% inflation leaves less cushion under 4% unless real equity returns strongly outpace inflation. Testing both 3.5% and 3% side by side helps you see how many extra working years a safer margin costs.',
    },
    {
      question: 'Does a primary residence count toward the FIRE corpus?',
      answer:
        'Usually no — your home saves you rent, which already lowers your required annual expenses, rather than generating cash withdrawals. Include investable financial assets (equity, MFs, EPF/PPF, debt, rental assets) in your starting corpus.',
    },
    {
      question: 'What is Lean FIRE vs Fat FIRE?',
      answer:
        'Lean FIRE covers essential living costs with modest discretionary cushion; Fat FIRE builds in travel, upgrades, and larger healthcare buffers — typically meaning a higher monthly expense base and a lower withdrawal rate.',
    },
  ],
  sources: [
    {
      label: 'Finpal projection model — compounding, inflation & safe withdrawal rate notes',
      url: '/methodology#assumptions',
    },
  ],
  disclaimer:
    'FIRE projections are planning sketches driven by your return, inflation, and withdrawal-rate assumptions — not financial advice or a sequence-of-returns guarantee.',
}
