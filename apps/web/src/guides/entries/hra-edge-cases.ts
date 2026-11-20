import { computeHraExemption } from '../../hra/compute'
import { formatInr } from '../../lib/format'
import { HRA_METRO_CITIES_LABEL } from '../../lib/metro-cities'
import { compareRegimes } from '../../tax-engine/compute'
import type { GuideEntry } from '../types'

const metroExample = computeHraExemption({
  basicAnnual: 9_00_000,
  dearnessAllowanceAnnual: 0,
  commissionAnnual: 0,
  hraReceivedAnnual: 4_50_000,
  rentPaidAnnual: 4_20_000,
  cityType: 'metro',
})

const nonMetroExample = computeHraExemption({
  basicAnnual: 9_00_000,
  dearnessAllowanceAnnual: 0,
  commissionAnnual: 0,
  hraReceivedAnnual: 4_50_000,
  rentPaidAnnual: 4_20_000,
  cityType: 'nonMetro',
})

const regimeCompareWithHra = compareRegimes({
  salaryIncome: 18_00_000,
  hra: {
    basicAndDa: 9_00_000,
    hraReceived: 4_50_000,
    rentPaid: 4_20_000,
    isMetro: true,
  },
  section80C: 1_50_000,
  section80DSelf: 25_000,
})

export const HRA_EDGE_CASES_GUIDE: GuideEntry = {
  slug: 'hra-exemption-edge-cases',
  path: '/guides/hra-exemption-edge-cases',
  title: 'HRA exemption rules, metro cities & edge cases',
  shortTitle: 'HRA rules & edge cases',
  description:
    'The three-leg Rule 279 formula (§10(13A), now Sch. III (11)), the 8 metro cities for tax year 2026–27, paying rent to parents, and when HRA actually beats the new regime.',
  seoTitle: 'HRA exemption rules, metro cities & edge cases (FY 2026–27) · Finpal',
  seoDescription:
    'Complete guide to HRA exemption under Rule 279 / Section 10(13A): 8 metro cities (incl. Bengaluru, Hyderabad, Pune, Ahmedabad), rent to parents, and old vs new regime math.',
  category: 'tax',
  publishedAt: '20 November 2026',
  updatedAt: '20 November 2026',
  readingMinutes: 5,
  relatedTools: ['hra', 'income-tax', 'take-home'],
  relatedGuides: ['income-tax-act-2025-section-mapping', '87a-rebate-marginal-relief'],
  intro: [
    'House Rent Allowance (HRA) exemption under §10(13A) (now Sch. III (11)) and Rule 279 of the Income-tax Rules, 2026 (formerly Rule 2A) applies when you opt into the old tax regime. Your exempt HRA is the smallest of three numbers: actual HRA received, rent paid minus 10% of salary, and 50% of salary in notified metros (40% elsewhere).',
    'Under the Income-tax Rules, 2026 for tax year 2026–27, the 50% metro list covers eight cities — expanding beyond the traditional four metros. At the same time, higher new-regime slabs mean claiming HRA no longer automatically makes the old regime cheaper.',
  ],
  sections: [
    {
      id: 'three-legs-metro',
      heading: 'Metro (50%) vs non-metro (40%) worked comparison',
      blocks: [
        {
          type: 'p',
          text: `For tax year 2026–27, Rule 279 treats these eight cities as metro (50% of salary): ${HRA_METRO_CITIES_LABEL}. All other cities use 40%. Consider an employee with ${formatInr(metroExample.salaryForHra)} basic salary, ${formatInr(metroExample.hraReceived)} HRA received, and ${formatInr(metroExample.rentPaid)} annual rent (${formatInr(35_000)}/month):`,
        },
        {
          type: 'table',
          caption: 'Rule 279 three-leg comparison on ₹9,00,000 basic + ₹4,20,000 rent',
          headers: ['Rule 279 leg', 'Metro (50%)', 'Non-metro (40%)'],
          rows: [
            [
              '1. Actual HRA received',
              formatInr(metroExample.actualHra),
              formatInr(nonMetroExample.actualHra),
            ],
            [
              '2. Rent paid − 10% of salary',
              formatInr(metroExample.rentMinus10PercentSalary),
              formatInr(nonMetroExample.rentMinus10PercentSalary),
            ],
            [
              '3. 50% / 40% of salary',
              formatInr(metroExample.percentOfSalary),
              formatInr(nonMetroExample.percentOfSalary),
            ],
            [
              'Exempt HRA (lowest leg)',
              formatInr(metroExample.exemptHra),
              formatInr(nonMetroExample.exemptHra),
            ],
            [
              'Taxable HRA',
              formatInr(metroExample.taxableHra),
              formatInr(nonMetroExample.taxableHra),
            ],
          ],
        },
      ],
    },
    {
      id: 'rent-to-parents',
      heading: 'Paying rent to parents and documentation checks',
      blocks: [
        {
          type: 'p',
          text: 'Salaried taxpayers living in a home owned by their parents can claim HRA exemption if the arrangement is genuine and documented — not a paper entry.',
        },
        {
          type: 'ul',
          items: [
            'Ownership rule: the parent(s) receiving rent must own the house; you cannot claim HRA on rent paid if you are a co-owner of the same property.',
            'Bank trail and agreement: execute a simple rent agreement, transfer rent monthly via bank/UPI rather than cash, and collect rent receipts.',
            'Landlord PAN: when annual rent exceeds ₹1,00,000, employers require the landlord’s PAN for Form 16 payroll relief.',
            'Parent’s tax return: the rent you pay becomes house-property income in your parent’s hands (eligible for standard 30% repair deduction and municipal taxes, and taxed at their slab — including zero tax if within their basic exemption/rebate).',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Rent to spouse is normally disallowed',
          text: 'Unlike parents, paying rent to a spouse rarely holds up on scrutiny because tax authorities examine clubbing and shared household arrangements closely.',
        },
      ],
    },
    {
      id: 'old-vs-new-check',
      heading: 'Does HRA still make the old regime cheaper?',
      blocks: [
        {
          type: 'p',
          text: `The new regime does not allow HRA exemption. To test whether HRA swings the decision, compare total tax across both regimes with all deductions included. On ${formatInr(1_800_000)} salary with ${formatInr(metroExample.exemptHra)} HRA exemption plus ₹1,50,000 under §80C (now s.123) and ₹25,000 under §80D (now s.126):`,
        },
        {
          type: 'ul',
          items: [
            `New regime tax (₹75,000 standard deduction only): ${formatInr(regimeCompareWithHra.new.totalTax)}.`,
            `Old regime tax (after ${formatInr(regimeCompareWithHra.old.hraExemption)} HRA + ₹1,75,000 Chapter VIII deductions): ${formatInr(regimeCompareWithHra.old.totalTax)}.`,
            `Result: ${regimeCompareWithHra.recommended === 'old' ? 'Old regime' : 'New regime'} saves ${formatInr(regimeCompareWithHra.savings)} in this scenario.`,
          ],
        },
      ],
    },
  ],
  faqs: [
    {
      question: 'Can I claim both HRA exemption and home-loan interest?',
      answer:
        'Yes, under the old regime, if you genuinely live on rent (for example, in another city or closer to work) while owning a house elsewhere or paying interest under §24(b) (now s.22(1)(b)). Keep clear proof of why you reside in the rented home.',
    },
    {
      question: 'What if I pay rent without receiving HRA from my employer?',
      answer:
        'If your salary has no HRA component (or you are self-employed), you cannot claim §10(13A) (now Sch. III (11)), but you may check the smaller rent deduction under §80GG (now s.134) in the old regime.',
    },
    {
      question: 'Does “salary” for HRA include bonuses or special allowances?',
      answer:
        'Under Rule 279, salary for HRA includes basic pay, dearness allowance (if part of retirement terms), and commission fixed as a percentage of turnover. Performance bonuses, special allowances, and employer PF are excluded.',
    },
  ],
  sources: [
    {
      label: 'Income-tax Act, 2025 — §10(13A) (now Sch. III (11))',
      url: 'https://www.incometaxindia.gov.in/',
    },
    {
      label: 'Income-tax Rules, 2026 — Rule 279 (metro city list & salary definition)',
      url: 'https://www.incometaxindia.gov.in/',
    },
  ],
  disclaimer:
    'HRA examples are planning estimates for tax year 2026–27 under Finpal’s tax and HRA engines. Confirm employer payroll definitions and documentation rules before claiming.',
}
