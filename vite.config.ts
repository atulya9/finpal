import path from 'path'
import type { Plugin } from 'vite'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { buildSitemapXml } from './src/lib/sitemap'

/**
 * Emits sitemap.xml from TOOL_META at build time and serves it in dev.
 * robots.txt stays static under public/.
 */
function seoAssetsPlugin(): Plugin {
  const sitemapFileName = 'sitemap.xml'
  const sitemapSource = () =>
    buildSitemapXml({
      lastmod: new Date().toISOString().slice(0, 10),
    })

  return {
    name: 'finpal-seo-assets',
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
