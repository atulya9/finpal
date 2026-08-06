/**
 * Client document head application + re-exports of pure route SEO.
 */

import {
  SITE_NAME,
  siteOgImageUrl,
} from '@/lib/site'
import {
  routeSeoForPath,
  type RouteSeo,
} from '@/lib/seo-route'

export type { RouteSeo }
export { routeSeoForPath }

const OG_IMAGE = siteOgImageUrl()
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
