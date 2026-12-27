/**
 * Lightweight per-route SEO metadata (no DOM, no guide bodies, no salary engine calls).
 * Used by client head navigation so the main JS bundle stays lean; prerender uses `seo-route.ts`.
 */

// Relative imports: also loaded from vite.config (no `@/*` alias).
import { GUIDE_META, getGuideMetaByPath, type GuideMeta } from '../guides/meta'
import { SALARY_LEVELS, getSalaryLevelByPath, type SalaryLevel } from '../salary/levels'
import { getToolContent } from '../tools/content'
import { TOOL_META, TOOL_ORDER, getToolMetaByPath, type ToolMeta } from '../tools/registry'
import {
  AUTHOR_GITHUB_URL,
  AUTHOR_NAME,
  AUTHOR_SAME_AS,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_ORIGIN,
  SITE_SAME_AS,
  SITE_TITLE,
  absoluteUrl,
} from './site'

export type RouteSeo = {
  /** Normalized path, e.g. `/tools/hra`. */
  path: string
  title: string
  description: string
  /** Absolute canonical URL. */
  canonicalUrl: string
  /** When true, set robots to noindex,nofollow (e.g. Settings). */
  noindex: boolean
  /** Schema.org JSON-LD graph or single node; omitted when not useful. */
  jsonLd?: Record<string, unknown> | Record<string, unknown>[]
}

export const AUTHOR_JSON_LD = {
  '@type': 'Person',
  '@id': `${SITE_ORIGIN}/#author`,
  name: AUTHOR_NAME,
  url: AUTHOR_GITHUB_URL,
  sameAs: [...AUTHOR_SAME_AS],
} as const

export const ORG_JSON_LD = {
  '@type': 'Organization',
  '@id': `${SITE_ORIGIN}/#organization`,
  name: SITE_NAME,
  url: `${SITE_ORIGIN}/`,
  sameAs: [...SITE_SAME_AS],
  founder: { '@id': `${SITE_ORIGIN}/#author` },
} as const

export function authorRefJsonLd(): Record<string, unknown> {
  return {
    '@type': 'Person',
    name: AUTHOR_NAME,
    url: AUTHOR_GITHUB_URL,
    sameAs: [...AUTHOR_SAME_AS],
  }
}

export function publisherRefJsonLd(): Record<string, unknown> {
  return {
    '@type': 'Organization',
    name: SITE_NAME,
    url: `${SITE_ORIGIN}/`,
    sameAs: [...SITE_SAME_AS],
  }
}

const STATIC_SEO: Record<string, Omit<RouteSeo, 'path' | 'canonicalUrl'>> = {
  '/': {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    noindex: false,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        ORG_JSON_LD,
        AUTHOR_JSON_LD,
        {
          '@type': 'WebSite',
          name: SITE_NAME,
          url: `${SITE_ORIGIN}/`,
          description: SITE_DESCRIPTION,
          inLanguage: 'en-IN',
          publisher: { '@id': `${SITE_ORIGIN}/#organization` },
          author: { '@id': `${SITE_ORIGIN}/#author` },
        },
        {
          '@type': 'WebApplication',
          name: SITE_NAME,
          url: `${SITE_ORIGIN}/`,
          description: SITE_DESCRIPTION,
          applicationCategory: 'FinanceApplication',
          operatingSystem: 'Any',
          browserRequirements: 'Requires JavaScript. Runs fully in the browser.',
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'INR',
          },
          provider: { '@id': `${SITE_ORIGIN}/#organization` },
          author: { '@id': `${SITE_ORIGIN}/#author` },
        },
      ],
    },
  },
  '/tools': {
    title: `All finance tools · ${SITE_NAME}`,
    description:
      'Browse Finpal’s on-device Indian finance calculators: income tax, take-home salary, HRA, capital gains, FIRE, step-up SIP, loan EMI, and advance tax.',
    noindex: false,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'Finpal finance tools',
      url: absoluteUrl('/tools'),
      description:
        'On-device Indian finance calculators for tax, salary, investments, and compliance.',
      isPartOf: {
        '@type': 'WebSite',
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/`,
      },
      hasPart: TOOL_ORDER.map((id) => {
        const t = TOOL_META[id]
        return {
          '@type': 'WebApplication',
          name: t.name,
          url: absoluteUrl(t.path),
          description: t.seoDescription,
        }
      }),
    },
  },
  '/privacy': {
    title: `Privacy policy · ${SITE_NAME}`,
    description:
      'How Finpal handles website calculator inputs and Android and iOS app data: on-device storage, bank SMS access, local notifications, backups, and deletion.',
    noindex: false,
  },
  '/methodology': {
    title: `How Finpal estimates · ${SITE_NAME}`,
    description:
      'Assumptions behind Finpal’s Indian tax and finance calculators for FY 2026–27: the law they follow, what they simplify, and what is out of scope.',
    noindex: false,
  },
  '/guides': {
    title: `Tax & finance guides (FY 2026–27) · ${SITE_NAME}`,
    description:
      'Worked examples and statutory references for Indian taxpayers: Income-tax Act 2025 section mapping, advance tax 234B/234C, 87A rebate, LTCG, HRA, SIP, and FIRE.',
    noindex: false,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'Finpal tax & finance guides',
      url: absoluteUrl('/guides'),
      description:
        'Worked examples and statutory references for Indian taxpayers for tax year 2026–27.',
      isPartOf: {
        '@type': 'WebSite',
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/`,
      },
      hasPart: GUIDE_META.map((g) => ({
        '@type': 'Article',
        headline: g.title,
        url: absoluteUrl(g.path),
        description: g.seoDescription,
      })),
    },
  },
  '/salary': {
    title: `Income tax by salary (₹5L – ₹1Cr, FY 2026–27) · ${SITE_NAME}`,
    description:
      'Compare old vs new regime income tax and break-even deduction thresholds across 26 Indian salary levels from ₹5 lakh to ₹1 crore for FY 2026–27.',
    noindex: false,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'Income tax by salary (tax year 2026–27)',
      url: absoluteUrl('/salary'),
      description:
        'Computed old vs new regime income tax comparisons and break-even deduction thresholds across 26 Indian salary levels.',
      isPartOf: {
        '@type': 'WebSite',
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/`,
      },
      hasPart: SALARY_LEVELS.map((level) => ({
        '@type': 'Article',
        headline: `Income tax on ${level.label} salary (tax year 2026–27)`,
        url: absoluteUrl(level.path),
        description: `Old vs new regime income tax breakdown on ${level.label} salary for FY 2026–27.`,
      })),
    },
  },
  '/import': {
    title: `Import from the app · ${SITE_NAME}`,
    description:
      'Bring tax totals from the Finpal app into this browser from a file you export. Nothing is uploaded.',
    noindex: true,
  },
  '/settings': {
    title: `Settings · ${SITE_NAME}`,
    description:
      'Finpal settings: theme and clear on-device saved inputs. Preferences stay in this browser only.',
    noindex: true,
  },
}

const MONTHS: Record<string, string> = {
  January: '01',
  February: '02',
  March: '03',
  April: '04',
  May: '05',
  June: '06',
  July: '07',
  August: '08',
  September: '09',
  October: '10',
  November: '11',
  December: '12',
}

export function toIsoDate(label: string): string | undefined {
  const m = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(label.trim())
  if (!m) return undefined
  const month = MONTHS[m[2]]
  if (!month) return undefined
  return `${m[3]}-${month}-${m[1].padStart(2, '0')}`
}

export function faqPageJsonLd(
  faqs: readonly { question: string; answer: string }[],
): Record<string, unknown> {
  return {
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  }
}

function toolJsonLd(tool: ToolMeta): Record<string, unknown> {
  const app: Record<string, unknown> = {
    '@type': 'WebApplication',
    name: tool.name,
    alternateName: tool.shortName,
    description: tool.seoDescription,
    url: absoluteUrl(tool.path),
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript. Calculations run on-device only.',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'INR',
    },
    provider: publisherRefJsonLd(),
    author: authorRefJsonLd(),
    isPartOf: {
      '@type': 'WebSite',
      name: SITE_NAME,
      url: `${SITE_ORIGIN}/`,
    },
  }

  const { faqs } = getToolContent(tool.id)
  if (faqs.length === 0) {
    return { '@context': 'https://schema.org', ...app }
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [app, faqPageJsonLd(faqs)],
  }
}

export function toolRouteSeo(tool: ToolMeta): RouteSeo {
  return {
    path: tool.path,
    title: tool.seoTitle,
    description: tool.seoDescription,
    canonicalUrl: absoluteUrl(tool.path),
    noindex: false,
    jsonLd: toolJsonLd(tool),
  }
}

export function guideBaseGraph(guide: GuideMeta): Record<string, unknown>[] {
  const url = absoluteUrl(guide.path)
  const published = toIsoDate(guide.publishedAt)
  const modified = toIsoDate(guide.updatedAt)
  return [
    {
      '@type': 'Article',
      headline: guide.title,
      description: guide.seoDescription,
      mainEntityOfPage: url,
      url,
      inLanguage: 'en-IN',
      ...(published ? { datePublished: published } : {}),
      ...(modified ? { dateModified: modified } : {}),
      author: authorRefJsonLd(),
      publisher: publisherRefJsonLd(),
      isPartOf: {
        '@type': 'WebSite',
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/`,
      },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: SITE_NAME, item: `${SITE_ORIGIN}/` },
        { '@type': 'ListItem', position: 2, name: 'Guides', item: absoluteUrl('/guides') },
        { '@type': 'ListItem', position: 3, name: guide.shortTitle, item: url },
      ],
    },
  ]
}

export function salaryBaseGraph(params: {
  level: SalaryLevel
  headline: string
  description: string
}): Record<string, unknown>[] {
  const url = absoluteUrl(params.level.path)
  return [
    {
      '@type': 'Article',
      headline: params.headline,
      description: params.description,
      mainEntityOfPage: url,
      url,
      inLanguage: 'en-IN',
      datePublished: '2026-11-20',
      dateModified: '2026-11-20',
      author: authorRefJsonLd(),
      publisher: publisherRefJsonLd(),
      isPartOf: {
        '@type': 'WebSite',
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/`,
      },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: SITE_NAME, item: `${SITE_ORIGIN}/` },
        { '@type': 'ListItem', position: 2, name: 'Tax by salary', item: absoluteUrl('/salary') },
        { '@type': 'ListItem', position: 3, name: params.level.label, item: url },
      ],
    },
  ]
}

export function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/'
}

export function staticOrFallbackRouteSeo(path: string): RouteSeo {
  const staticSeo = STATIC_SEO[path]
  if (staticSeo) {
    return {
      path,
      canonicalUrl: absoluteUrl(path),
      ...staticSeo,
    }
  }
  return {
    path,
    title: `Page not found · ${SITE_NAME}`,
    description: 'This page does not exist on Finpal.',
    canonicalUrl: absoluteUrl(path),
    noindex: true,
  }
}

/** Lightweight SEO metadata for client navigation (avoids eager engine/prose imports). */
export function clientRouteSeoForPath(pathname: string): RouteSeo {
  const path = normalizePath(pathname)

  if (path === '/calculator') {
    return toolRouteSeo(TOOL_META['income-tax'])
  }

  const tool = getToolMetaByPath(path)
  if (tool) return toolRouteSeo(tool)

  const guide = getGuideMetaByPath(path)
  if (guide) {
    return {
      path: guide.path,
      title: guide.seoTitle,
      description: guide.seoDescription,
      canonicalUrl: absoluteUrl(guide.path),
      noindex: false,
      jsonLd: { '@context': 'https://schema.org', '@graph': guideBaseGraph(guide) },
    }
  }

  const level = getSalaryLevelByPath(path)
  if (level) {
    const headline = `Income tax on ${level.label} salary (tax year 2026–27)`
    const description = `Compare old vs new regime income tax on ${level.label} salary for FY 2026–27, including slab tables and break-even deductions.`
    return {
      path: level.path,
      title: `Income tax on ${level.label} salary (FY 2026–27) · ${SITE_NAME}`,
      description,
      canonicalUrl: absoluteUrl(level.path),
      noindex: false,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': salaryBaseGraph({ level, headline, description }),
      },
    }
  }

  return staticOrFallbackRouteSeo(path)
}
