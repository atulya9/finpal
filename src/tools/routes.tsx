import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type { ToolId } from '@/tools/registry'

type PageComponent = ComponentType<object>

function lazyPage(
  loader: () => Promise<{ default?: PageComponent } & Record<string, PageComponent>>,
  exportName: string,
): LazyExoticComponent<PageComponent> {
  return lazy(() =>
    loader().then((m) => ({
      default: m[exportName] ?? m.default!,
    })),
  )
}

/**
 * Lazy tool pages keyed by ToolId — single map for App routes.
 * Adding a tool: meta in registry.ts, page here, storage ops in tool-storage-registry.
 */
export const TOOL_PAGES: Record<ToolId, LazyExoticComponent<PageComponent>> = {
  'income-tax': lazyPage(() => import('@/pages/tools/IncomeTaxPage'), 'IncomeTaxPage'),
  'take-home': lazyPage(() => import('@/pages/tools/TakeHomePage'), 'TakeHomePage'),
  hra: lazyPage(() => import('@/pages/tools/HraPage'), 'HraPage'),
  'advance-tax': lazyPage(() => import('@/pages/tools/AdvanceTaxPage'), 'AdvanceTaxPage'),
  'capital-gains': lazyPage(() => import('@/pages/tools/CapitalGainsPage'), 'CapitalGainsPage'),
  fire: lazyPage(() => import('@/pages/tools/FirePage'), 'FirePage'),
  'step-up-sip': lazyPage(() => import('@/pages/tools/StepUpSipPage'), 'StepUpSipPage'),
  'loan-emi': lazyPage(() => import('@/pages/tools/LoanEmiPage'), 'LoanEmiPage'),
}
