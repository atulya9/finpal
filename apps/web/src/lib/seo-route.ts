/**
 * Full per-route SEO metadata (including FAQPage JSON-LD and computed salary descriptions).
 * Used by build-time prerender, tests, and lazily by guide/salary routes in the browser.
 */

// Relative imports: also loaded from vite.config (no `@/*` alias).
import { getGuideByPath } from '../guides/registry'
import type { GuideEntry } from '../guides/types'
import { getSalaryByPath, type SalaryEntry } from '../salary/registry'
import { TOOL_META, getToolMetaByPath } from '../tools/registry'
import {
  faqPageJsonLd,
  guideBaseGraph,
  normalizePath,
  salaryBaseGraph,
  staticOrFallbackRouteSeo,
  toolRouteSeo,
  type RouteSeo,
} from './seo-route-base'
import { absoluteUrl } from './site'

export type { RouteSeo }

function guideRouteSeo(guide: GuideEntry): RouteSeo {
  const graph = guideBaseGraph(guide)
  if (guide.faqs.length > 0) {
    graph.push(faqPageJsonLd(guide.faqs))
  }
  return {
    path: guide.path,
    title: guide.seoTitle,
    description: guide.seoDescription,
    canonicalUrl: absoluteUrl(guide.path),
    noindex: false,
    jsonLd: { '@context': 'https://schema.org', '@graph': graph },
  }
}

function salaryRouteSeo(entry: SalaryEntry): RouteSeo {
  const graph = salaryBaseGraph({
    level: entry.level,
    headline: entry.title,
    description: entry.seoDescription,
  })
  if (entry.faqs.length > 0) {
    graph.push(faqPageJsonLd(entry.faqs))
  }
  return {
    path: entry.level.path,
    title: entry.seoTitle,
    description: entry.seoDescription,
    canonicalUrl: absoluteUrl(entry.level.path),
    noindex: false,
    jsonLd: { '@context': 'https://schema.org', '@graph': graph },
  }
}

/** Resolve full SEO metadata (including FAQPage JSON-LD) for a pathname. */
export function routeSeoForPath(pathname: string): RouteSeo {
  const path = normalizePath(pathname)

  if (path === '/calculator') {
    return toolRouteSeo(TOOL_META['income-tax'])
  }

  const tool = getToolMetaByPath(path)
  if (tool) return toolRouteSeo(tool)

  const guide = getGuideByPath(path)
  if (guide) return guideRouteSeo(guide)

  const salary = getSalaryByPath(path)
  if (salary) return salaryRouteSeo(salary)

  return staticOrFallbackRouteSeo(path)
}
