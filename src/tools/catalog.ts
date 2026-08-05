import type { LucideIcon } from 'lucide-react'
import {
  Banknote,
  Building2,
  Calculator,
  Flame,
  Landmark,
  LineChart,
  PiggyBank,
  TrendingUp,
} from 'lucide-react'

export interface TaxTool {
  id: string
  name: string
  shortName: string
  description: string
  path: string
  category: 'income' | 'salary' | 'investments' | 'compliance'
  icon: LucideIcon
  highlights?: string[]
}

/** Tools currently shipped in Finpal (all available). */
export const tools: TaxTool[] = [
  {
    id: 'income-tax',
    name: 'Income tax calculator',
    shortName: 'Income tax',
    description:
      'Estimate tax under the old and new regimes, compare liability, and get an ITR form suggestion for FY 2026-27.',
    path: '/tools/income-tax',
    category: 'income',
    icon: Calculator,
    highlights: ['Old vs new regime', 'ITR form guide', 'On-device only'],
  },
  {
    id: 'take-home',
    name: 'Take-home salary',
    shortName: 'Take-home',
    description:
      'See monthly in-hand pay after PF, ESI, professional tax, and income tax for different CTC structures.',
    path: '/tools/take-home',
    category: 'salary',
    icon: PiggyBank,
    highlights: ['CTC → in-hand', 'PF · ESI · PT', 'New regime TDS'],
  },
  {
    id: 'hra',
    name: 'HRA exemption',
    shortName: 'HRA',
    description:
      'Calculate house rent allowance exemption under Section 10(13A) for metro and non-metro cities.',
    path: '/tools/hra',
    category: 'salary',
    icon: Building2,
    highlights: ['§10(13A) / Rule 2A', 'Metro · non-metro', 'Old regime'],
  },
  {
    id: 'capital-gains',
    name: 'Capital gains',
    shortName: 'Capital gains',
    description:
      'Estimate ST/LT capital gains by asset class — equity, MFs, property, gold, and debt funds.',
    path: '/tools/capital-gains',
    category: 'investments',
    icon: TrendingUp,
    highlights: ['§111A · §112A', 'Loss set-off', 'FY 2026–27'],
  },
  {
    id: 'fire',
    name: 'FIRE calculator',
    shortName: 'FIRE',
    description:
      'Estimate your FIRE number and years to financial independence from corpus, savings, and return assumptions.',
    path: '/tools/fire',
    category: 'investments',
    icon: Flame,
    highlights: ['Multi-line SIPs', 'Goals', 'Multi SWR'],
  },
  {
    id: 'step-up-sip',
    name: 'Step-up SIP',
    shortName: 'Step-up SIP',
    description:
      'Project maturity value when your monthly SIP increases once a year with an assumed return rate.',
    path: '/tools/step-up-sip',
    category: 'investments',
    icon: LineChart,
    highlights: ['Annual step-up', 'Year-by-year', 'Flat SIP compare'],
  },
  {
    id: 'loan-emi',
    name: 'Loan EMI',
    shortName: 'Loan EMI',
    description:
      'Estimate fixed monthly EMI, total interest, and year-wise principal vs interest for a reducing-balance loan.',
    path: '/tools/loan-emi',
    category: 'salary',
    icon: Banknote,
    highlights: ['Fixed EMI', 'Amortization', 'Principal vs interest'],
  },
  {
    id: 'advance-tax',
    name: 'Advance tax',
    shortName: 'Advance tax',
    description:
      'Plan quarterly advance tax instalments so you avoid interest under Sections 234B and 234C.',
    path: '/tools/advance-tax',
    category: 'compliance',
    icon: Landmark,
    highlights: ['15% · 45% · 75% · 100%', '§234B · §234C sketch', 'FY 2026–27'],
  },
]

/** @deprecated use `tools` */
export const taxTools = tools

export function getToolById(id: string): TaxTool | undefined {
  return tools.find((t) => t.id === id)
}

export const categoryLabels: Record<TaxTool['category'], string> = {
  income: 'Income tax',
  salary: 'Salary & benefits',
  investments: 'Investments',
  compliance: 'Compliance',
}
