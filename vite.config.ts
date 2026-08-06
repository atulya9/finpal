import fs from 'node:fs'
import path from 'node:path'
import type { Plugin, ResolvedConfig } from 'vite'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { buildSitemapXml } from './src/lib/sitemap'
import {
  buildPrerenderedHtml,
  publicPrerenderPaths,
} from './src/lib/prerender'

/**
 * Write unique HTML shells for public routes under the build output dir.
 * `/` → index.html; `/tools/foo` → tools/foo/index.html.
 */
function writePrerenderedRoutes(outDir: string): string[] {
  const indexPath = path.join(outDir, 'index.html')
  if (!fs.existsSync(indexPath)) {
    throw new Error(`prerender: missing ${indexPath}`)
  }
  const template = fs.readFileSync(indexPath, 'utf8')
  const written: string[] = []

  for (const routePath of publicPrerenderPaths()) {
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

  return written
}

/**
 * Emits sitemap.xml from TOOL_META at build time and serves it in dev.
 * After a production client build, prerenders public routes into the resolved
 * outDir (unique head + crawlable body; React still boots client-side).
 * robots.txt stays static under public/.
 */
function seoAssetsPlugin(): Plugin {
  const sitemapFileName = 'sitemap.xml'
  const sitemapSource = () =>
    buildSitemapXml({
      lastmod: new Date().toISOString().slice(0, 10),
    })

  let resolvedOutDir = ''
  /** Production `vite build` only — not dev, vitest, or SSR. */
  let shouldPrerender = false

  return {
    name: 'finpal-seo-assets',
    configResolved(config: ResolvedConfig) {
      resolvedOutDir = path.resolve(config.root, config.build.outDir)
      // Vitest loads this config and may fire closeBundle against a leftover outDir.
      const isVitest = Boolean(process.env.VITEST)
      shouldPrerender =
        config.command === 'build' &&
        config.mode === 'production' &&
        !config.build.ssr &&
        !isVitest
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0]
        if (url !== `/${sitemapFileName}`) {
          next()
          return
        }
        res.setHeader('Content-Type', 'application/xml; charset=utf-8')
        res.end(sitemapSource())
      })
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: sitemapFileName,
        source: sitemapSource(),
      })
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
})
