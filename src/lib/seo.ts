/**
 * Per-route SEO: titles, descriptions, canonicals, OG/Twitter, JSON-LD.
 * Pure helpers + DOM apply used by useDocumentSeo after client navigation.
 */

import {
  TOOL_META,
  TOOL_ORDER,
  getToolMetaByPath,
  type ToolMeta,
} from '@/tools/registry'
import { getToolContent } from '@/tools/content'
import {
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_ORIGIN,
  SITE_TITLE,
  absoluteUrl,
  siteOgImageUrl,
} from '@/lib/site'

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

const OG_IMAGE = siteOgImageUrl()

const STATIC_SEO: Record<string, Omit<RouteSeo, 'path' | 'canonicalUrl'>> = {
  '/': {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    noindex: false,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          name: SITE_NAME,
          url: `${SITE_ORIGIN}/`,
          description: SITE_DESCRIPTION,
          inLanguage: 'en-IN',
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
          provider: {
            '@type': 'Organization',
            name: SITE_NAME,
            url: `${SITE_ORIGIN}/`,
          },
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
    provider: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: `${SITE_ORIGIN}/`,
    },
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

  const staticSeo = STATIC_SEO[path]
  if (staticSeo) {
    return {
      path,
      canonicalUrl: absoluteUrl(path),
      ...staticSeo,
    }
  }

  // Unknown paths redirect home in the app; keep generic noindex fallback.
  return {
    path,
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    canonicalUrl: absoluteUrl('/'),
    noindex: true,
  }
}

const JSON_LD_SCRIPT_ID = 'finpal-json-ld'

function ensureMetaByName(name: string): HTMLMetaElement {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute('name', name)
    document.head.appendChild(el)
  }
  return el
}

function ensureMetaByProperty(property: string): HTMLMetaElement {
  let el = document.head.querySelector<HTMLMetaElement>(
    `meta[property="${property}"]`,
  )
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute('property', property)
    document.head.appendChild(el)
  }
  return el
}

function ensureCanonicalLink(): HTMLLinkElement {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', 'canonical')
    document.head.appendChild(el)
  }
  return el
}

function setJsonLd(data: RouteSeo['jsonLd']): void {
  let el = document.getElementById(JSON_LD_SCRIPT_ID) as HTMLScriptElement | null
  if (!data) {
    el?.remove()
    return
  }
  if (!el) {
    el = document.createElement('script')
    el.type = 'application/ld+json'
    el.id = JSON_LD_SCRIPT_ID
    document.head.appendChild(el)
  }
  el.textContent = JSON.stringify(data)
}

/**
 * Apply route SEO to the live document head (client-side navigation).
 * Safe to call repeatedly; creates missing tags when needed.
 */
export function applyDocumentSeo(seo: RouteSeo): void {
  document.title = seo.title

  ensureMetaByName('description').setAttribute('content', seo.description)
  ensureMetaByName('robots').setAttribute(
    'content',
    seo.noindex ? 'noindex, nofollow' : 'index, follow',
  )

  ensureCanonicalLink().setAttribute('href', seo.canonicalUrl)

  ensureMetaByProperty('og:type').setAttribute('content', 'website')
  ensureMetaByProperty('og:site_name').setAttribute('content', SITE_NAME)
  ensureMetaByProperty('og:locale').setAttribute('content', 'en_IN')
  ensureMetaByProperty('og:url').setAttribute('content', seo.canonicalUrl)
  ensureMetaByProperty('og:title').setAttribute('content', seo.title)
  ensureMetaByProperty('og:description').setAttribute('content', seo.description)
  ensureMetaByProperty('og:image').setAttribute('content', OG_IMAGE)
  ensureMetaByProperty('og:image:alt').setAttribute(
    'content',
    `${SITE_NAME} — private Indian finance tools`,
  )

  ensureMetaByName('twitter:card').setAttribute('content', 'summary_large_image')
  ensureMetaByName('twitter:title').setAttribute('content', seo.title)
  ensureMetaByName('twitter:description').setAttribute('content', seo.description)
  ensureMetaByName('twitter:image').setAttribute('content', OG_IMAGE)
  ensureMetaByName('twitter:image:alt').setAttribute(
    'content',
    `${SITE_NAME} — private Indian finance tools`,
  )

  setJsonLd(seo.jsonLd)
}
