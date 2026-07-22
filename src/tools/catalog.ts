import type { LucideIcon } from 'lucide-react'
import {
  BadgePercent,
  Building2,
  Calculator,
  FileSpreadsheet,
  Landmark,
  PiggyBank,
  Receipt,
  TrendingUp,
} from 'lucide-react'

export type ToolStatus = 'available' | 'coming-soon'

export interface TaxTool {
  id: string
  name: string
  shortName: string
  description: string
  path: string
  status: ToolStatus
  category: 'income' | 'salary' | 'investments' | 'compliance'
  icon: LucideIcon
  highlights?: string[]
}

export const taxTools: TaxTool[] = [
  {
    id: 'income-tax',
    name: 'Income tax calculator',
    shortName: 'Income tax',
    description:
      'Estimate tax under the old and new regimes, compare liability, and get an ITR form suggestion for FY 2026-27.',
    path: '/tools/income-tax',
    status: 'available',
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
    status: 'available',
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
    status: 'available',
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
    status: 'available',
    category: 'investments',
    icon: TrendingUp,
    highlights: ['§111A · §112A', 'Multi-sale', 'FY 2026–27'],
  },
  {
    id: 'advance-tax',
    name: 'Advance tax',
    shortName: 'Advance tax',
    description:
      'Plan quarterly advance tax instalments so you avoid interest under Sections 234B and 234C.',
    path: '/tools/advance-tax',
    status: 'available',
    category: 'compliance',
    icon: Landmark,
    highlights: ['15% · 45% · 75% · 100%', '§234B · §234C sketch', 'FY 2026–27'],
  },
  {
    id: 'tds',
    name: 'TDS estimator',
    shortName: 'TDS',
    description:
      'Quick checks for common TDS situations on salary, rent, professional fees, and interest.',
    path: '/tools/tds',
    status: 'coming-soon',
    category: 'compliance',
    icon: Receipt,
  },
  {
    id: 'deductions',
    name: 'Deduction planner',
    shortName: 'Deductions',
    description:
      'Map 80C, 80D, and other Chapter VI-A limits to see how much tax you can still save under the old regime.',
    path: '/tools/deductions',
    status: 'coming-soon',
    category: 'income',
    icon: BadgePercent,
  },
  {
    id: 'itr-checklist',
    name: 'ITR checklist',
    shortName: 'ITR checklist',
    description:
      'A guided document and disclosure checklist before you file — Form 16, AIS, capital gains statements, and more.',
    path: '/tools/itr-checklist',
    status: 'coming-soon',
    category: 'compliance',
    icon: FileSpreadsheet,
  },
]

export function getToolById(id: string): TaxTool | undefined {
  return taxTools.find((t) => t.id === id)
}

export function getAvailableTools(): TaxTool[] {
  return taxTools.filter((t) => t.status === 'available')
}

export const categoryLabels: Record<TaxTool['category'], string> = {
  income: 'Income tax',
  salary: 'Salary & benefits',
  investments: 'Investments',
  compliance: 'Compliance',
}
