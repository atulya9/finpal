import { formatInr } from '../../lib/format'
import { computeStepUpSip } from '../../step-up-sip/compute'
import type { GuideEntry } from '../types'

const HORIZONS = [10, 15, 20] as const

const rowsFor10k = HORIZONS.map((years) => {
  const flat = computeStepUpSip({
    monthlySip: 10_000,
    annualReturnPercent: 12,
    years,
    stepUpPercent: 0,
    inflationPercent: 6,
  })
  const step5 = computeStepUpSip({
    monthlySip: 10_000,
    annualReturnPercent: 12,
    years,
    stepUpPercent: 5,
    inflationPercent: 6,
  })
  const step10 = computeStepUpSip({
    monthlySip: 10_000,
    annualReturnPercent: 12,
    years,
    stepUpPercent: 10,
    inflationPercent: 6,
  })
  return { years, flat, step5, step10 }
})

const sip25k20yFlat = computeStepUpSip({
  monthlySip: 25_000,
  annualReturnPercent: 12,
  years: 20,
  stepUpPercent: 0,
  inflationPercent: 6,
})
const sip25k20yStep10 = computeStepUpSip({
  monthlySip: 25_000,
  annualReturnPercent: 12,
  years: 20,
  stepUpPercent: 10,
  inflationPercent: 6,
})

const r20 = rowsFor10k.find((r) => r.years === 20)!

export const STEP_UP_SIP_GUIDE: GuideEntry = {
  slug: 'step-up-sip-vs-flat-sip',
  path: '/guides/step-up-sip-vs-flat-sip',
  title: 'Step-up SIP vs flat SIP: compounding with income growth',
  shortTitle: 'Step-up SIP vs flat SIP',
  description:
    'Side-by-side nominal and inflation-adjusted projections comparing a flat SIP with 5% and 10% annual step-ups over 10, 15, and 20 years.',
  seoTitle: 'Step-up SIP vs flat SIP comparison (with real returns) · Finpal',
  seoDescription:
    'Compare flat SIP vs 5% and 10% annual step-up SIPs over 10–20 years in nominal and 6%-inflation-adjusted rupees for Indian goal planning.',
  category: 'investing',
  publishedAt: '20 November 2026',
  updatedAt: '20 November 2026',
  readingMinutes: 4,
  relatedTools: ['step-up-sip', 'fire', 'capital-gains'],
  relatedGuides: ['fire-number-india', 'ltcg-12-5-percent-exemption'],
  intro: [
    'A flat SIP keeps your monthly contribution fixed even as your salary grows over a decade. An annual step-up SIP raises your monthly investment once a year by a steady percentage — say 5% or 10% — so your savings rate keeps pace with appraisals without squeezing year-one cashflow.',
    'Because compounding multiplies later contributions over fewer years while total cash contributed increases significantly, checking both the nominal maturity figure and its purchasing power in today’s rupees keeps projections realistic.',
  ],
  sections: [
    {
      id: 'comparison-10k',
      heading: '₹10,000/month starting SIP at 12% return (6% inflation)',
      blocks: [
        {
          type: 'p',
          text: 'The table below computes nominal maturity and today’s purchasing power (deflated at 6% annual inflation) for a ₹10,000 starting monthly SIP:',
        },
        {
          type: 'table',
          caption: '₹10,000/mo SIP @ 12% p.a. assumed return — flat vs 5% vs 10% step-up',
          headers: [
            'Horizon',
            'Flat SIP (0%)',
            '5% step-up',
            '10% step-up',
            '10% step-up in today’s ₹',
          ],
          rows: rowsFor10k.map(({ years, flat, step5, step10 }) => [
            `${years} years`,
            formatInr(flat.maturityValue),
            formatInr(step5.maturityValue),
            formatInr(step10.maturityValue),
            formatInr(step10.maturityValueReal),
          ]),
        },
        {
          type: 'ul',
          items: [
            `Over 20 years, the flat ₹10,000 SIP invests ${formatInr(r20.flat.totalInvested)} and grows to ${formatInr(r20.flat.maturityValue)} (${formatInr(r20.flat.maturityValueReal)} in today’s rupees).`,
            `With a 10% annual step-up, total invested rises to ${formatInr(r20.step10.totalInvested)}, final monthly SIP in year 20 reaches ${formatInr(r20.step10.finalMonthlySip)}/mo, and nominal maturity reaches ${formatInr(r20.step10.maturityValue)} (${formatInr(r20.step10.maturityValueReal)} in today’s rupees).`,
          ],
        },
      ],
    },
    {
      id: 'real-outlay',
      heading: 'Higher starting SIP: ₹25,000/month over 20 years',
      blocks: [
        {
          type: 'p',
          text: `At ₹25,000/month over 20 years (12% assumed return, 6% inflation), a flat SIP builds ${formatInr(sip25k20yFlat.maturityValue)} nominal (${formatInr(sip25k20yFlat.maturityValueReal)} real) on ${formatInr(sip25k20yFlat.totalInvested)} invested. Stepping up 10% annually reaches ${formatInr(sip25k20yStep10.maturityValue)} nominal (${formatInr(sip25k20yStep10.maturityValueReal)} real) on ${formatInr(sip25k20yStep10.totalInvested)} invested — an uplift of ${formatInr(sip25k20yStep10.maturityValue - sip25k20yFlat.maturityValue)} nominal.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Watch the year-20 monthly SIP number',
          text: `A 10% annual step-up multiplies your starting SIP by ~6.1× by year 20 (from ₹25,000 to ${formatInr(sip25k20yStep10.finalMonthlySip)}/month). Always sanity-check the final monthly SIP against plausible future real income, and remember equity mutual fund gains above ₹1,25,000/year face 12.5% LTCG under §112A (now s.198).`,
        },
      ],
    },
  ],
  faqs: [
    {
      question: 'When does Finpal apply the step-up?',
      answer:
        'Finpal steps up the monthly SIP once at the start of each new projection year (years 2 onward) using end-of-month compounding.',
    },
    {
      question: 'Why show “today’s ₹” alongside nominal maturity?',
      answer:
        'A crore 20 years from now buys much less than a crore today. Deflating at an assumed inflation rate (like 6%) puts future wealth in purchasing-power terms you can compare against today’s living costs.',
    },
    {
      question: 'Can I feed a step-up SIP straight into my FIRE timeline?',
      answer:
        'Yes. Run your numbers in Finpal’s Step-up SIP tool and click the Next step handoff to append that contribution line into the FIRE calculator on this device.',
    },
  ],
  sources: [
    {
      label: 'Finpal projection model — monthly compounding & inflation deflation notes',
      url: '/methodology#assumptions',
    },
  ],
  disclaimer:
    'Illustrations assume constant monthly returns for planning only — real equity returns vary year to year and do not include fund expense ratios or exit loads.',
}
