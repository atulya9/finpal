import {
  ACT_1961_TO_2025,
  DEDUCTIONS_CHAPTER,
  HRA_RULE,
  act2025Label,
  type Act1961Section,
} from '@finpal/shared/taxSections'
import type { GuideEntry } from '../types'

function rowsForSections(sections: readonly Act1961Section[]): string[][] {
  return sections.map((oldSec) => {
    const entry = ACT_1961_TO_2025[oldSec]
    return [`§${oldSec}`, act2025Label(oldSec), entry.heading]
  })
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

export function buildActSectionMappingCsv(): string {
  const header = ['1961 Act / 1962 Rules', '2025 Act / 2026 Rules', 'Topic']
  const rows: string[][] = (Object.keys(ACT_1961_TO_2025) as Act1961Section[]).map((oldSec) => [
    `§${oldSec}`,
    act2025Label(oldSec),
    ACT_1961_TO_2025[oldSec].heading,
  ])
  rows.push(
    [
      `Chapter ${DEDUCTIONS_CHAPTER.act1961}`,
      `Chapter ${DEDUCTIONS_CHAPTER.act2025}`,
      'Deductions chapter heading (formerly the §80 series / Chapter VI-A)',
    ],
    [
      `Rule ${HRA_RULE.rules1962}`,
      `Rule ${HRA_RULE.rules2026}`,
      'HRA exemption calculation (metro cities & salary definition)',
    ],
  )
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n') + '\n'
}

export const ACT_2025_SECTION_MAPPING_GUIDE: GuideEntry = {
  slug: 'income-tax-act-2025-section-mapping',
  path: '/guides/income-tax-act-2025-section-mapping',
  title: 'Income-tax Act, 1961 to 2025 section mapping',
  shortTitle: 'Act 1961 → 2025 section mapping',
  description:
    'Verified side-by-side reference mapping familiar 1961 sections (§80C, §87A, §115BAC, §10(13A), §234B/C) to the Income-tax Act, 2025 and Rules 2026 for tax year 2026–27.',
  seoTitle: 'Income-tax Act 1961 to 2025 section mapping (FY 2026–27) · Finpal',
  seoDescription:
    'Verified lookup table mapping old Income-tax Act 1961 sections (80C, 80D, 87A, 115BAC, 10(13A), 112A, 234B, 234C) to the Income-tax Act, 2025 for FY 2026–27.',
  category: 'reference',
  publishedAt: '20 November 2026',
  updatedAt: '20 November 2026',
  readingMinutes: 5,
  relatedTools: ['income-tax', 'hra', 'capital-gains', 'advance-tax', 'take-home'],
  relatedGuides: ['87a-rebate-marginal-relief', 'advance-tax-234b-234c-worked-examples'],
  csvExport: {
    filename: 'finpal-income-tax-act-1961-to-2025.csv',
    label: 'Download CSV mapping',
    buildCsv: buildActSectionMappingCsv,
  },
  intro: [
    'Tax year 2026–27 (1 April 2026 to 31 March 2027) is the first year governed by the Income-tax Act, 2025 as amended by the Finance Act, 2026, alongside the Income-tax Rules, 2026. The new law consolidates and renumbers provisions across the board and replaces the old previous-year / AY pair with a single “tax year”.',
    'Most taxpayers, HR teams, and bank portals still refer to familiar 1961 numbers like §80C, §87A, or §115BAC. Every pair in the tables below was checked against the consolidated text of the Income-tax Act, 2025 and the Income-tax Rules, 2026 by matching section headings and operative clauses — not just bill-stage navigator tables.',
  ],
  sections: [
    {
      id: 'key-changes',
      heading: 'Structural changes at a glance',
      blocks: [
        {
          type: 'ul',
          items: [
            `Tax year replaces FY / AY: a single “tax year 2026–27” covers income earned from 1 April 2026 to 31 March 2027.`,
            `Chapter ${DEDUCTIONS_CHAPTER.act1961} deductions (the §80 series) move to Chapter ${DEDUCTIONS_CHAPTER.act2025} (starting at s.123).`,
            `Several multi-part §80 sections were consolidated: §80C, §80CCC, and §80CCD(1) sit together under s.123 (Schedule XV), and §80TTA + §80TTB merge into s.153.`,
            `Salary exemptions from §10 move into Schedule III tables — for example §10(13A) HRA is now Sch. III (11), paired with Rule ${HRA_RULE.rules2026} (formerly Rule ${HRA_RULE.rules1962}).`,
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'How Finpal displays citations',
          text: 'Finpal writes both numbers together — for example §80C (now s.123) or §87A (now s.156) — and runs an automated build check against this exact table so copy never drifts from the enacted text.',
        },
      ],
    },
    {
      id: 'exemptions-salary',
      heading: 'Exemptions & salary provisions',
      blocks: [
        {
          type: 'table',
          caption: 'Exemptions, HRA, and employment tax deductions',
          headers: ['1961 Act / 1962 Rules', '2025 Act / 2026 Rules', 'Topic'],
          searchable: true,
          rows: [
            ...rowsForSections(['10', '10(5)', '10(13A)', '16(iii)']),
            [
              `Rule ${HRA_RULE.rules1962}`,
              `Rule ${HRA_RULE.rules2026}`,
              'HRA exemption calculation (metro cities & salary definition)',
            ],
          ],
        },
      ],
    },
    {
      id: 'deductions',
      heading: 'Deductions (Chapter VI-A → Chapter VIII)',
      blocks: [
        {
          type: 'table',
          caption: `Chapter ${DEDUCTIONS_CHAPTER.act1961} sections mapped to Chapter ${DEDUCTIONS_CHAPTER.act2025}`,
          headers: ['1961 Act', '2025 Act', 'Topic'],
          searchable: true,
          rows: rowsForSections([
            '80C',
            '80CCC',
            '80CCD(1)',
            '80CCD(1B)',
            '80CCD(2)',
            '80D',
            '80DD',
            '80DDB',
            '80E',
            '80EEA',
            '80EEB',
            '80G',
            '80GG',
            '80TTA',
            '80TTB',
            '80U',
          ]),
        },
      ],
    },
    {
      id: 'capital-gains',
      heading: 'Capital gains & loss set-off',
      blocks: [
        {
          type: 'table',
          caption: 'Capital gains rates, grandfathering, and loss carry-forward',
          headers: ['1961 Act', '2025 Act', 'Topic'],
          searchable: true,
          rows: rowsForSections(['55(2)(ac)', '70', '74', '111A', '112', '112A']),
        },
      ],
    },
    {
      id: 'rebate-regime-advance',
      heading: 'Rebate, tax regime, house property, business & advance tax',
      blocks: [
        {
          type: 'table',
          caption: 'Regime, rebate, presumptive business, and advance tax provisions',
          headers: ['1961 Act', '2025 Act', 'Topic'],
          searchable: true,
          rows: rowsForSections([
            '87A',
            '115BAC',
            '24(b)',
            '44AD',
            '44ADA',
            '44AE',
            '208',
            '234B',
            '234C',
          ]),
        },
      ],
    },
  ],
  faqs: [
    {
      question: 'When does the Income-tax Act, 2025 apply?',
      answer:
        'It applies from tax year 2026–27 (1 April 2026 to 31 March 2027). Returns for periods before 1 April 2026 continue to follow the Income-tax Act, 1961.',
    },
    {
      question: 'Did the Finance Act, 2026 change any section numbers from the 2025 Act?',
      answer:
        'Finpal checked every section in this table against the consolidated text of the Income-tax Act, 2025 (Act 30 of 2025) as amended by the Finance Act, 2026, including Rule 279 of the Income-tax Rules, 2026.',
    },
    {
      question: 'Why do §80C, §80CCC, and §80CCD(1) all point to s.123?',
      answer:
        'The 2025 Act combines them into a single s.123 ceiling, with the individual instruments listed in Schedule XV (including para 1(x) and 1(y)). Separate NPS employer/additional deductions live in s.124.',
    },
    {
      question: 'Can I reuse or download this mapping table?',
      answer:
        'Yes. Use the CSV download button on this page, or inspect the typed ACT_1961_TO_2025 object in Finpal’s open-source repository.',
    },
  ],
  sources: [
    {
      label: 'Income-tax Act, 2025 (30 of 2025) consolidated text as amended by Finance Act, 2026',
      url: 'https://www.incometaxindia.gov.in/',
    },
    {
      label: 'Income-tax Rules, 2026 (G.S.R. 198(E), 20 March 2026) — Rule 279',
      url: 'https://www.incometaxindia.gov.in/',
    },
  ],
  disclaimer:
    'Reference mapping for tax year 2026–27 only — not legal or tax advice. Confirm statutory text and provisos before relying on a provision in a filing or dispute.',
}
