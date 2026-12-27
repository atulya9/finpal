/**
 * Cookieless Cloudflare Web Analytics injection for production builds (#181).
 * Uses relative imports only because vite.config.ts loads this module directly.
 */

export const CF_WEB_ANALYTICS_SRC = 'https://static.cloudflareinsights.com/beacon.min.js'

const VALID_TOKEN_RE = /^[a-zA-Z0-9_-]+$/

/** Build the Cloudflare Web Analytics script tag, or '' when token is missing/invalid. */
export function buildCloudflareAnalyticsTag(token: string | undefined): string {
  const trimmed = token?.trim() ?? ''
  if (!trimmed || !VALID_TOKEN_RE.test(trimmed)) return ''
  const payload = JSON.stringify({ token: trimmed })
  return `<script defer src="${CF_WEB_ANALYTICS_SRC}" data-cf-beacon='${payload}'></script>`
}

/** Inject Cloudflare Web Analytics before </head> when configured and not already present. */
export function injectCloudflareAnalytics(html: string, token: string | undefined): string {
  const tag = buildCloudflareAnalyticsTag(token)
  if (!tag || html.includes(CF_WEB_ANALYTICS_SRC)) return html
  return html.replace(/<\/head>/i, `    ${tag}\n  </head>`)
}
