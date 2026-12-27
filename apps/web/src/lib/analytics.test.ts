import { describe, expect, it } from 'vitest'
import {
  CF_WEB_ANALYTICS_SRC,
  buildCloudflareAnalyticsTag,
  injectCloudflareAnalytics,
} from '@/lib/analytics'

const BASE_HTML = `<!doctype html>
<html lang="en-IN">
  <head>
    <title>Finpal</title>
  </head>
  <body></body>
</html>`

describe('Cloudflare Web Analytics', () => {
  it('returns empty tag when token is undefined, blank, or invalid', () => {
    expect(buildCloudflareAnalyticsTag(undefined)).toBe('')
    expect(buildCloudflareAnalyticsTag('')).toBe('')
    expect(buildCloudflareAnalyticsTag('   ')).toBe('')
    expect(buildCloudflareAnalyticsTag('bad"token<script>')).toBe('')
  })

  it('builds a valid beacon script tag for alphanumeric tokens', () => {
    const tag = buildCloudflareAnalyticsTag('abc123_XYZ-9')
    expect(tag).toContain(CF_WEB_ANALYTICS_SRC)
    expect(tag).toContain('data-cf-beacon=\'{"token":"abc123_XYZ-9"}\'')
    expect(tag).toContain('defer')
  })

  it('injects the script before </head> without duplicating it', () => {
    const once = injectCloudflareAnalytics(BASE_HTML, 'token123')
    expect(once).toContain(CF_WEB_ANALYTICS_SRC)
    expect(once.indexOf(CF_WEB_ANALYTICS_SRC)).toBeLessThan(once.indexOf('</head>'))

    const twice = injectCloudflareAnalytics(once, 'token123')
    expect(twice).toBe(once)
  })

  it('leaves HTML untouched when no token is provided', () => {
    expect(injectCloudflareAnalytics(BASE_HTML, undefined)).toBe(BASE_HTML)
  })
})
