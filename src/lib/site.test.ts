import { describe, expect, it } from 'vitest'
import indexHtml from '../../index.html?raw'
import {
  SITE_DESCRIPTION,
  SITE_ORIGIN,
  absoluteUrl,
  siteOgImageUrl,
} from '@/lib/site'

describe('site helpers', () => {
  it('builds absolute URLs under the production origin', () => {
    expect(absoluteUrl('/')).toBe(`${SITE_ORIGIN}/`)
    expect(absoluteUrl()).toBe(`${SITE_ORIGIN}/`)
    expect(absoluteUrl('/tools/hra')).toBe(`${SITE_ORIGIN}/tools/hra`)
    expect(absoluteUrl('tools')).toBe(`${SITE_ORIGIN}/tools`)
  })

  it('points OG image at a PNG under the site origin', () => {
    expect(siteOgImageUrl()).toBe(`${SITE_ORIGIN}/og-image.png`)
  })

  it('keeps the homepage meta description within search-snippet length', () => {
    expect(SITE_DESCRIPTION.length).toBeGreaterThan(70)
    expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(160)
  })

  it('keeps index.html fallback tags in sync with SITE_DESCRIPTION', () => {
    expect(indexHtml.split(SITE_DESCRIPTION).length - 1).toBe(3)
  })
})
