import { computeCapitalGains } from '../../capital-gains/compute'
import { formatInr } from '../../lib/format'
import type { GuideEntry } from '../types'

const equityLtcgOnly = computeCapitalGains({
  lines: [
    {
      id: 'ex-1',
      label: 'Nifty 50 index fund (> 12 mo)',
      assetClass: 'equityOrientedMf',
      term: 'long',
      saleValue: 5_25_000,
      costOfAcquisition: 2_00_000,
      transferExpenses: 0,
    },
  ],
  otherEquityLtcgThisYear: 0,
})

const equityHarvested = computeCapitalGains({
  lines: [
    {
      id: 'ex-2a',
      label: 'Equity MF sold at gain (> 12 mo)',
      assetClass: 'equityOrientedMf',
      term: 'long',
      saleValue: 4_00_000,
      costOfAcquisition: 2_00_000,
      transferExpenses: 0,
    },
    {
      id: 'ex-2b',
      label: 'Short-term stock loss (< 12 mo)',
      assetClass: 'listedEquityStt',
      term: 'short',
      saleValue: 60_000,
      costOfAcquisition: 1_00_000,
      transferExpenses: 0,
    },
  ],
  otherEquityLtcgThisYear: 0,
})

const mixedAssets = computeCapitalGains({
  lines: [
    {
      id: 'ex-3a',
      label: 'Equity STCG (< 12 mo)',
      assetClass: 'listedEquityStt',
      term: 'short',
      saleValue: 2_50_000,
      costOfAcquisition: 1_50_000,
      transferExpenses: 0,
    },
    {
      id: 'ex-3b',
      label: 'Gold ETF (> 24 mo)',
      assetClass: 'goldBondsOther',
      term: 'long',
      saleValue: 4_00_000,
      costOfAcquisition: 2_00_000,
      transferExpenses: 0,
    },
  ],
  otherEquityLtcgThisYear: 0,
})

export const LTCG_GUIDE: GuideEntry = {
  slug: 'ltcg-12-5-percent-exemption',
  path: '/guides/ltcg-12-5-percent-exemption',
  title: 'LTCG 12.5%, ₹1.25 lakh exemption & capital loss set-off',
  shortTitle: 'LTCG 12.5% & ₹1.25L exemption',
  description:
    'Holding periods, the 12.5% equity LTCG rate above ₹1,25,000 (§112A, now s.198), 20% STCG (§111A, now s.196), and how short-term and long-term losses set off.',
  seoTitle: 'LTCG 12.5% rate & ₹1.25 lakh exemption guide (FY 2026–27) · Finpal',
  seoDescription:
    'Worked examples of 12.5% equity LTCG above ₹1.25 lakh (112A / s.198), 20% STCG (111A / s.196), holding periods, and loss set-off for FY 2026–27.',
  category: 'tax',
  publishedAt: '20 November 2026',
  updatedAt: '20 November 2026',
  readingMinutes: 5,
  relatedTools: ['capital-gains', 'income-tax', 'advance-tax'],
  relatedGuides: ['87a-rebate-marginal-relief', 'advance-tax-234b-234c-worked-examples'],
  intro: [
    'Capital gains taxation depends on three checks: asset class, holding period, and whether losses from other disposals offset part of the gain. For tax year 2026–27, listed equity shares and equity-oriented mutual funds (with STT) qualify as long-term after more than 12 months, while property, gold, and unlisted shares require more than 24 months.',
    'Long-term gains on STT-paid equity and equity funds enjoy an annual ₹1,25,000 exemption under §112A (now s.198), with gains above that taxed at 12.5% plus cess (and surcharge if applicable). Short-term equity gains are taxed at 20% under §111A (now s.196).',
  ],
  sections: [
    {
      id: 'rates-holding',
      heading: 'Holding periods and tax rates by asset class',
      blocks: [
        {
          type: 'table',
          caption: 'Post–23 July 2024 capital asset classification used in tax year 2026–27',
          headers: ['Asset class', 'Long-term threshold', 'STCG rate', 'LTCG rate'],
          rows: [
            [
              'Listed equity & equity MF (STT)',
              '> 12 months',
              '20% (§111A, now s.196)',
              '12.5% above ₹1.25L (§112A, now s.198)',
            ],
            [
              'Immovable property',
              '> 24 months',
              'Slab rate',
              '12.5% (§112, now s.197; grandfathering rules for pre-23 Jul 2024)',
            ],
            [
              'Gold, bonds & unlisted shares',
              '> 24 months',
              'Slab rate',
              '12.5% (§112, now s.197)',
            ],
            [
              'Debt MF (acquired ≥ 1 Apr 2023)',
              'Always short-term',
              'Slab rate',
              'N/A (always short-term)',
            ],
            [
              'Debt MF (acquired < 1 Apr 2023)',
              '> 24 months',
              'Slab rate',
              '12.5% (§112, now s.197)',
            ],
          ],
        },
      ],
    },
    {
      id: 'worked-examples',
      heading: 'Worked calculations',
      blocks: [
        {
          type: 'p',
          text: 'Every example below is calculated with Finpal’s capital gains engine (including 4% cess):',
        },
        {
          type: 'ul',
          items: [
            `Equity LTCG with ₹1.25 lakh exemption: Selling an equity fund held over 12 months for ${formatInr(5_25_000)} against a cost of ${formatInr(2_00_000)} produces ${formatInr(equityLtcgOnly.grossEquityLtcg)} LTCG. Subtracting the ${formatInr(equityLtcgOnly.ltcg112AExemption)} exemption leaves ${formatInr(equityLtcgOnly.equityLtcgTaxable)} taxable at 12.5% = ${formatInr(equityLtcgOnly.taxEquityLtcg)} basic tax, plus ${formatInr(equityLtcgOnly.cess)} cess = ${formatInr(equityLtcgOnly.totalTax)}.`,
            `Set-off of short-term loss against long-term gain: Realising ${formatInr(2_00_000)} equity LTCG alongside a ${formatInr(40_000)} equity STCL lets the STCL reduce equity LTCG under §70 (now s.108) down to ${formatInr(equityHarvested.equityLtcg)} before applying the ₹1,25,000 exemption — leaving ${formatInr(equityHarvested.equityLtcgTaxable)} taxable, basic tax ${formatInr(equityHarvested.taxEquityLtcg)}, and total tax ${formatInr(equityHarvested.totalTax)}.`,
            `Mixed equity STCG + gold LTCG: ${formatInr(1_00_000)} equity STCG (20% → ${formatInr(mixedAssets.taxEquityStcg)}) plus ${formatInr(2_00_000)} gold LTCG (12.5% → ${formatInr(mixedAssets.taxOtherLtcg)}) produces ${formatInr(mixedAssets.taxBeforeCess)} before cess and ${formatInr(mixedAssets.totalTax)} total tax.`,
          ],
        },
      ],
    },
    {
      id: 'set-off-grandfathering',
      heading: 'Loss set-off order and pre-2018 grandfathering',
      blocks: [
        {
          type: 'ul',
          items: [
            'Short-term capital loss (STCL) can offset both short-term and long-term capital gains (§70, now s.108).',
            'Long-term capital loss (LTCL) can offset long-term capital gains only — never short-term gains.',
            'Unabsorbed capital losses carry forward for up to 8 years under §74 (now s.111) if you file your return on or before the due date.',
            'Listed equity or equity mutual funds bought before 1 February 2018 may use the §55(2)(ac) (now s.90(7)) grandfathering rule (highest 31 Jan 2018 price capped at sale value) as your cost of acquisition.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Advance tax on capital gains',
          text: 'Brokerages do not deduct TDS on resident equity gains. If your capital gains push net unpaid tax to ₹10,000 or more, schedule remaining advance tax instalments before 15 March to limit §234C (now s.425) interest.',
        },
      ],
    },
  ],
  faqs: [
    {
      question: 'Does the ₹1,25,000 §112A exemption apply to gold or property LTCG?',
      answer:
        'No. The ₹1,25,000 annual exemption applies only to long-term gains from listed equity shares, equity-oriented mutual funds, and units of a business trust covered by §112A (now s.198). Property and gold LTCG under §112 (now s.197) are taxed from the first rupee.',
    },
    {
      question: 'Can I adjust unused basic exemption slab against equity LTCG?',
      answer:
        'Resident individuals whose other taxable income falls below the basic exemption limit can generally absorb the shortfall against special-rate LTCG/STCG, subject to statutory conditions. Finpal’s standalone capital gains tool sketches pure gain tax, while the income tax tool combines all heads.',
    },
    {
      question: 'Are debt mutual funds still eligible for LTCG after 24 months?',
      answer:
        'Only units acquired before 1 April 2023. Units acquired on or after 1 April 2023 in specified debt-oriented funds are always treated as short-term and taxed at slab rates regardless of how long you hold them.',
    },
  ],
  sources: [
    {
      label:
        'Income-tax Act, 2025 — §111A (now s.196), §112 (now s.197), §112A (now s.198) & §§70/74 (now s.108 / s.111)',
      url: 'https://www.incometaxindia.gov.in/',
    },
    {
      label: 'Income-tax Act, 2025 — §55(2)(ac) (now s.90(7)) grandfathering cost of acquisition',
      url: 'https://www.incometaxindia.gov.in/',
    },
  ],
  disclaimer:
    'Estimates only — indexation transition rules on pre-23 July 2024 property, surcharge caps, and exact loss-scheduling limits are simplified.',
}
