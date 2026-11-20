/**
 * Pure per-route SEO metadata (no DOM). Used by client head manager, prerender, tests.
 */

// Relative imports: also loaded from vite.config (no `@/*` alias).
import { GUIDES, getGuideByPath } from '../guides/registry'
import type { GuideEntry } from '../guides/types'
import { SALARY_ENTRIES, getSalaryByPath, type SalaryEntry } from '../salary/registry'
import { TOOL_META, TOOL_ORDER, getToolMetaByPath, type ToolMeta } from '../tools/registry'
import { getToolContent } from '../tools/content'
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
      hasPart: GUIDES.map((g) => ({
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
      hasPart: SALARY_ENTRIES.map((s) => ({
        '@type': 'Article',
        headline: s.title,
        url: absoluteUrl(s.level.path),
        description: s.seoDescription,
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
    '@graph': [
      app,
      {
        '@type': 'FAQPage',
        mainEntity: faqs.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: faq.answer,
          },
        })),
      },
    ],
  }
}

function toolRouteSeo(tool: ToolMeta): RouteSeo {
  return {
    path: tool.path,
    title: tool.seoTitle,
    description: tool.seoDescription,
    canonicalUrl: absoluteUrl(tool.path),
    noindex: false,
    jsonLd: toolJsonLd(tool),
  }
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

function toIsoDate(label: string): string | undefined {
  const m = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(label.trim())
  if (!m) return undefined
  const month = MONTHS[m[2]]
  if (!month) return undefined
  return `${m[3]}-${month}-${m[1].padStart(2, '0')}`
}

function guideJsonLd(guide: GuideEntry): Record<string, unknown> {
  const url = absoluteUrl(guide.path)
  const published = toIsoDate(guide.publishedAt)
  const modified = toIsoDate(guide.updatedAt)
  const article: Record<string, unknown> = {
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
  }
  const breadcrumb = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: SITE_NAME, item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Guides', item: absoluteUrl('/guides') },
      { '@type': 'ListItem', position: 3, name: guide.shortTitle, item: url },
    ],
  }
  const graph: Record<string, unknown>[] = [article, breadcrumb]
  if (guide.faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: guide.faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer,
        },
      })),
    })
  }
  return { '@context': 'https://schema.org', '@graph': graph }
}

function guideRouteSeo(guide: GuideEntry): RouteSeo {
  return {
    path: guide.path,
    title: guide.seoTitle,
    description: guide.seoDescription,
    canonicalUrl: absoluteUrl(guide.path),
    noindex: false,
    jsonLd: guideJsonLd(guide),
  }
}

function salaryJsonLd(entry: SalaryEntry): Record<string, unknown> {
  const url = absoluteUrl(entry.level.path)
  const article: Record<string, unknown> = {
    '@type': 'Article',
    headline: entry.title,
    description: entry.seoDescription,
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
  }
  const breadcrumb = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: SITE_NAME, item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Tax by salary', item: absoluteUrl('/salary') },
      { '@type': 'ListItem', position: 3, name: entry.level.label, item: url },
    ],
  }
  const faq = {
    '@type': 'FAQPage',
    mainEntity: entry.faqs.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  }
  return { '@context': 'https://schema.org', '@graph': [article, breadcrumb, faq] }
}

function salaryRouteSeo(entry: SalaryEntry): RouteSeo {
  return {
    path: entry.level.path,
    title: entry.seoTitle,
    description: entry.seoDescription,
    canonicalUrl: absoluteUrl(entry.level.path),
    noindex: false,
    jsonLd: salaryJsonLd(entry),
  }
}

function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/'
}

/** Resolve SEO metadata for a React Router pathname. */
export function routeSeoForPath(pathname: string): RouteSeo {
  const path = normalizePath(pathname)

  // Legacy redirect target still briefly reachable; treat as income tax.
  if (path === '/calculator') {
    return toolRouteSeo(TOOL_META['income-tax'])
  }

  const tool = getToolMetaByPath(path)
  if (tool) return toolRouteSeo(tool)

  const guide = getGuideByPath(path)
  if (guide) return guideRouteSeo(guide)

  const salary = getSalaryByPath(path)
  if (salary) return salaryRouteSeo(salary)

  const staticSeo = STATIC_SEO[path]
  if (staticSeo) {
    return {
      path,
      canonicalUrl: absoluteUrl(path),
      ...staticSeo,
    }
  }

  // Unknown paths and /404 serve a noindex 404 shell.
  return {
    path,
    title: `Page not found · ${SITE_NAME}`,
    description: 'This page does not exist on Finpal.',
    canonicalUrl: absoluteUrl(path),
    noindex: true,
  }
}
