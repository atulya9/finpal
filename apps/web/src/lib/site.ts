/**
 * Canonical production origin and default homepage meta for SEO / OG tags.
 * Per-route titles and descriptions are resolved in `seo.ts` from the registry.
 */

export const SITE_ORIGIN = 'https://finpal.site' as const

export const SITE_NAME = 'Finpal' as const

export const SITE_REPO_URL = 'https://github.com/atulya9/finpal' as const
export const AUTHOR_NAME = 'Atulya Tibrewal' as const
export const AUTHOR_GITHUB_URL = 'https://github.com/atulya9' as const
export const SITE_SAME_AS = [SITE_REPO_URL] as const
export const AUTHOR_SAME_AS = [AUTHOR_GITHUB_URL] as const

/** Default homepage <title> and og:title. */
export const SITE_TITLE = 'Finpal — Indian finance tools' as const

/**
 * Default homepage meta description (keep in sync with index.html fallback tags;
 * client navigation overwrites head via `applyDocumentSeo`).
 * Stay at or under 160 characters so Bing/Google snippets are not truncated.
 */
export const SITE_DESCRIPTION =
  'Private, on-device Indian finance tools for tax, salary, HRA, capital gains, FIRE, SIP, EMI, and advance tax. FY 2026–27 estimates in your browser.' as const

/** Absolute URL for Open Graph / Twitter card image (1200×630 PNG in public/). */
export const SITE_OG_IMAGE_PATH = '/og-image.png' as const

export function absoluteUrl(path = '/'): string {
  if (!path || path === '/') return `${SITE_ORIGIN}/`
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${SITE_ORIGIN}${normalized}`
}

export function siteOgImageUrl(): string {
  return absoluteUrl(SITE_OG_IMAGE_PATH)
}
