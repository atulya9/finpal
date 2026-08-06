import { describe, expect, it } from 'vitest'
import {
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
})
