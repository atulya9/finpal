/**
 * Canonical tool metadata — single source for ids, paths, labels, catalog, Settings.
 * Icons and lazy pages are wired separately (React).
 */

export const TOOL_IDS = [
  'income-tax',
  'take-home',
  'hra',
  'capital-gains',
  'fire',
  'step-up-sip',
  'loan-emi',
  'advance-tax',
] as const

export type ToolId = (typeof TOOL_IDS)[number]

export type ToolCategory = 'income' | 'salary' | 'loans' | 'investments' | 'compliance'

export type ToolMeta = {
  id: ToolId
  /** Full path, e.g. `/tools/income-tax`. */
  path: string
  name: string
  shortName: string
  description: string
  category: ToolCategory
  highlights?: string[]
  /** Full document / Open Graph title (include · Finpal). */
  seoTitle: string
  /** Meta description for search and social (keep ~150–160 chars). */
  seoDescription: string
}

export const TOOL_META: Record<ToolId, ToolMeta> = {
  'income-tax': {
    id: 'income-tax',
    path: '/tools/income-tax',
    name: 'Income tax calculator',
    shortName: 'Income tax',
    description:
      'Estimate tax under the old and new regimes, compare liability, and get an ITR form suggestion for tax year 2026–27.',
    category: 'income',
    highlights: ['Old vs new regime', 'ITR form guide', 'On-device only'],
    seoTitle: 'Income tax calculator (India) · Finpal',
    seoDescription:
      'Estimate Indian income tax under old and new regimes for FY 2026–27. Compare liability, Chapter VI-A sketches, and ITR form tips. Runs on-device — private.',
  },
  'take-home': {
    id: 'take-home',
    path: '/tools/take-home',
    name: 'Take-home salary',
    shortName: 'Take-home',
    description:
      'See monthly in-hand pay after PF, ESI, professional tax, and income tax for different CTC structures.',
    category: 'salary',
    highlights: ['CTC → in-hand', 'PF · ESI · PT', 'New regime TDS'],
    seoTitle: 'Take-home salary calculator (CTC to in-hand) · Finpal',
    seoDescription:
      'Convert CTC to monthly take-home after PF, ESI, professional tax, and new-regime TDS. Private on-device salary calculator for India.',
  },
  hra: {
    id: 'hra',
    path: '/tools/hra',
    name: 'HRA exemption',
    shortName: 'HRA',
    description:
      'Calculate house rent allowance exemption under §10(13A) (now Sch. III (11)) for metro and non-metro cities.',
    category: 'salary',
    highlights: ['§10(13A) · Rule 279', 'Metro · non-metro', 'Old regime'],
    seoTitle: 'HRA exemption calculator (§10(13A)) · Finpal',
    seoDescription:
      'Calculate HRA exemption under Section 10(13A) / Rule 2A for metro and non-metro cities. On-device estimate for Indian salaried taxpayers.',
  },
  'capital-gains': {
    id: 'capital-gains',
    path: '/tools/capital-gains',
    name: 'Capital gains',
    shortName: 'Capital gains',
    description:
      'Estimate ST/LT capital gains by asset class — equity, MFs, property, gold, and debt funds.',
    category: 'investments',
    highlights: ['§111A · §112A', 'Loss set-off', 'Tax year 2026–27'],
    seoTitle: 'Capital gains calculator (India) · Finpal',
    seoDescription:
      'Estimate STCG/LTCG by asset class — equity, mutual funds, property, gold, and debt. §111A/§112A sketches and loss set-off. On-device for FY 2026–27.',
  },
  fire: {
    id: 'fire',
    path: '/tools/fire',
    name: 'FIRE calculator',
    shortName: 'FIRE',
    description:
      'Estimate your FIRE number and years to financial independence from corpus, savings, and return assumptions.',
    category: 'investments',
    highlights: ['Multi-line SIPs', 'Goals', 'Multi SWR'],
    seoTitle: 'FIRE calculator (India) · Finpal',
    seoDescription:
      'Estimate your FIRE number and years to financial independence from corpus, SIPs, expenses, and safe withdrawal rates. Private on-device planning sketch.',
  },
  'step-up-sip': {
    id: 'step-up-sip',
    path: '/tools/step-up-sip',
    name: 'Step-up SIP',
    shortName: 'Step-up SIP',
    description:
      'Project maturity value when your monthly SIP increases once a year with an assumed return rate.',
    category: 'investments',
    highlights: ['Annual step-up', 'Year-by-year', 'Flat SIP compare'],
    seoTitle: 'Step-up SIP calculator · Finpal',
    seoDescription:
      'Project SIP maturity when monthly investments step up each year. Compare with a flat SIP and see year-by-year growth. Runs fully on-device.',
  },
  'loan-emi': {
    id: 'loan-emi',
    path: '/tools/loan-emi',
    name: 'Loan EMI',
    shortName: 'Loan EMI',
    description:
      'Estimate fixed monthly EMI, total interest, and year-wise principal vs interest for a reducing-balance loan.',
    category: 'loans',
    highlights: ['Fixed EMI', 'Amortization', 'Principal vs interest'],
    seoTitle: 'Loan EMI calculator · Finpal',
    seoDescription:
      'Estimate fixed EMI, total interest, amortization, and optional prepayments for a reducing-balance loan. Private calculator — numbers stay on this device.',
  },
  'advance-tax': {
    id: 'advance-tax',
    path: '/tools/advance-tax',
    name: 'Advance tax',
    shortName: 'Advance tax',
    description:
      'Plan quarterly advance tax instalments so you avoid interest under §234B (now s.424) and §234C (now s.425).',
    category: 'compliance',
    highlights: ['15% · 45% · 75% · 100%', '§234B · §234C sketch', 'Tax year 2026–27'],
    seoTitle: 'Advance tax calculator (234B / 234C) · Finpal',
    seoDescription:
      'Plan quarterly advance tax instalments (15% · 45% · 75% · 100%) with a sketch of §234B and §234C interest. FY 2026–27, on-device only.',
  },
}

/** Display order for catalog / Settings (matches historical catalog order). */
export const TOOL_ORDER: readonly ToolId[] = [
  'income-tax',
  'take-home',
  'hra',
  'capital-gains',
  'fire',
  'step-up-sip',
  'loan-emi',
  'advance-tax',
]

/** Compact labels for Settings, handoffs, and banners. */
export const TOOL_LABELS: Record<ToolId, string> = {
  'income-tax': 'Income tax',
  'take-home': 'Take-home salary',
  hra: 'HRA exemption',
  'capital-gains': 'Capital gains',
  'advance-tax': 'Advance tax',
  fire: 'FIRE calculator',
  'step-up-sip': 'Step-up SIP',
  'loan-emi': 'Loan EMI',
}

export const TOOL_PATHS: Record<ToolId, string> = {
  'income-tax': TOOL_META['income-tax'].path,
  'take-home': TOOL_META['take-home'].path,
  hra: TOOL_META.hra.path,
  'capital-gains': TOOL_META['capital-gains'].path,
  'advance-tax': TOOL_META['advance-tax'].path,
  fire: TOOL_META.fire.path,
  'step-up-sip': TOOL_META['step-up-sip'].path,
  'loan-emi': TOOL_META['loan-emi'].path,
}

export function isToolId(v: unknown): v is ToolId {
  return typeof v === 'string' && (TOOL_IDS as readonly string[]).includes(v)
}

export function getToolMeta(id: ToolId): ToolMeta {
  return TOOL_META[id]
}

export function getToolMetaByPath(path: string): ToolMeta | undefined {
  const normalized = path.replace(/\/+$/, '') || '/'
  return TOOL_ORDER.map((id) => TOOL_META[id]).find((t) => t.path === normalized)
}

export const categoryLabels: Record<ToolCategory, string> = {
  income: 'Income tax',
  salary: 'Salary & benefits',
  loans: 'Loans',
  investments: 'Investments',
  compliance: 'Compliance',
}

export const categoryOrder: ToolCategory[] = [
  'income',
  'salary',
  'loans',
  'investments',
  'compliance',
]
