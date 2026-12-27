import fs from 'node:fs'
import path from 'node:path'
import type { Plugin, ResolvedConfig } from 'vite'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { buildLlmsFullTxt, buildLlmsTxt, buildToolsJson } from './src/lib/agent-files'
import { injectCloudflareAnalytics } from './src/lib/analytics'
import { buildSitemapXml } from './src/lib/sitemap'
import { allPrerenderPaths, buildNotFoundHtml, buildPrerenderedHtml } from './src/lib/prerender'

/**
 * Write unique HTML shells for public + noindex utility routes and 404.html under the build output dir.
 * `/` → index.html; `/tools/foo` → tools/foo/index.html; `/404` → 404.html.
 */
function writePrerenderedRoutes(outDir: string): string[] {
  const indexPath = path.join(outDir, 'index.html')
  if (!fs.existsSync(indexPath)) {
    throw new Error(`prerender: missing ${indexPath}`)
  }
  const template = fs.readFileSync(indexPath, 'utf8')
  const written: string[] = []

  for (const routePath of allPrerenderPaths()) {
    const html = buildPrerenderedHtml(template, routePath)
    if (routePath === '/') {
      fs.writeFileSync(indexPath, html, 'utf8')
      written.push(indexPath)
      continue
    }
    const rel = routePath.replace(/^\//, '')
    const dir = path.join(outDir, rel)
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, 'index.html')
    fs.writeFileSync(file, html, 'utf8')
    written.push(file)
  }

  const notFoundPath = path.join(outDir, '404.html')
  fs.writeFileSync(notFoundPath, buildNotFoundHtml(template), 'utf8')
  written.push(notFoundPath)

  return written
}

type GeneratedAsset = {
  fileName: string
  contentType: string
  source: () => string
}

/**
 * Emits sitemap + agent discovery files from TOOL_META at build time and serves
 * them in dev. After a production client build, prerenders public routes into
 * the resolved outDir. robots.txt stays static under public/.
 */
function seoAssetsPlugin(): Plugin {
  const generatedAssets: GeneratedAsset[] = [
    {
      fileName: 'sitemap.xml',
      contentType: 'application/xml; charset=utf-8',
      source: () =>
        buildSitemapXml({
          lastmod: new Date().toISOString().slice(0, 10),
        }),
    },
    {
      fileName: 'llms.txt',
      contentType: 'text/plain; charset=utf-8',
      source: buildLlmsTxt,
    },
    {
      fileName: 'llms-full.txt',
      contentType: 'text/plain; charset=utf-8',
      source: buildLlmsFullTxt,
    },
    {
      fileName: 'tools.json',
      contentType: 'application/json; charset=utf-8',
      source: buildToolsJson,
    },
  ]

  let resolvedOutDir = ''
  /** Production `vite build` only — not dev, vitest, or SSR. */
  let shouldPrerender = false
  let cfAnalyticsToken: string | undefined

  return {
    name: 'finpal-seo-assets',
    configResolved(config: ResolvedConfig) {
      resolvedOutDir = path.resolve(config.root, config.build.outDir)
      // Vitest loads this config and may fire closeBundle against a leftover outDir.
      const isVitest = Boolean(process.env.VITEST)
      shouldPrerender =
        config.command === 'build' && config.mode === 'production' && !config.build.ssr && !isVitest
      const env = loadEnv(config.mode, config.root, 'VITE_')
      cfAnalyticsToken = env.VITE_CF_WEB_ANALYTICS_TOKEN || process.env.VITE_CF_WEB_ANALYTICS_TOKEN
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] ?? ''
        const asset = generatedAssets.find((a) => url === `/${a.fileName}`)
        if (!asset) {
          next()
          return
        }
        res.setHeader('Content-Type', asset.contentType)
        res.end(asset.source())
      })
    },
    generateBundle() {
      for (const asset of generatedAssets) {
        this.emitFile({
          type: 'asset',
          fileName: asset.fileName,
          source: asset.source(),
        })
      }
    },
    transformIndexHtml(html) {
      if (!shouldPrerender) return html
      return injectCloudflareAnalytics(html, cfAnalyticsToken)
    },
    closeBundle() {
      if (!shouldPrerender) return
      const written = writePrerenderedRoutes(resolvedOutDir)
      console.log(
        `[finpal-seo] prerendered ${written.length} HTML route(s) under ${resolvedOutDir}`,
      )
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), seoAssetsPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    // Website CI has no Expo tsconfig; mobile tests run in ci-mobile.yml.
    include: ['src/**/*.{test,spec}.ts'],
  },
})
