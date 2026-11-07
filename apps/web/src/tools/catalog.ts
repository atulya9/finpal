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
import {
  TOOL_META,
  TOOL_ORDER,
  categoryLabels,
  categoryOrder,
  getToolMeta,
  getToolMetaByPath,
  type ToolCategory,
  type ToolId,
  type ToolMeta,
} from '@/tools/registry'

export type { ToolCategory, ToolId, ToolMeta }
export { categoryLabels, categoryOrder, getToolMeta, getToolMetaByPath }

export interface TaxTool extends ToolMeta {
  icon: LucideIcon
}

const TOOL_ICONS: Record<ToolId, LucideIcon> = {
  'income-tax': Calculator,
  'take-home': PiggyBank,
  hra: Building2,
  'capital-gains': TrendingUp,
  fire: Flame,
  'step-up-sip': LineChart,
  'loan-emi': Banknote,
  'advance-tax': Landmark,
}

/** Tools currently shipped in Finpal (derived from registry + icons). */
export const tools: TaxTool[] = TOOL_ORDER.map((id) => ({
  ...TOOL_META[id],
  icon: TOOL_ICONS[id],
}))

/** @deprecated use `tools` */
export const taxTools = tools

export function getToolById(id: string): TaxTool | undefined {
  return tools.find((t) => t.id === id)
}
