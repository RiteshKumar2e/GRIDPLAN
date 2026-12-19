import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

// Public, indexable pages only. The workspace and admin need a session and are kept out of search.
const PUBLIC_ROUTES = ['/', '/platform', '/how-it-works', '/optimization', '/solutions', '/privacy', '/terms', '/login', '/register']
const PRIVATE_PREFIXES = ['/admin', '/overview', '/orders', '/machines', '/tariffs', '/schedule', '/workspace', '/rescheduling',
  '/scenarios', '/reports', '/settings']

/** Emits robots.txt and sitemap.xml with absolute URLs for the configured site origin. */
function seoFiles(siteUrl: string): Plugin {
  const origin = siteUrl.replace(/\/$/, '')
  return {
    name: 'gridplan-seo-files',
    generateBundle() {
      const today = new Date().toISOString().slice(0, 10)
      const urls = PUBLIC_ROUTES.map((r) => `  <url><loc>${origin}${r}</loc><lastmod>${today}</lastmod></url>`).join('\n')
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
      })
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *\nAllow: /\n${PRIVATE_PREFIXES.map((p) => `Disallow: ${p}`).join('\n')}\n\nSitemap: ${origin}/sitemap.xml\n`,
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  // Not exposed to the browser (no VITE_ prefix): where the dev server forwards /api.
  const apiProxy = loadEnv(mode, process.cwd(), '').DEV_API_PROXY || 'https://gridplan-backend.vercel.app'
  const siteUrl = env.VITE_SITE_URL || 'http://localhost:5173'
  return {
    plugins: [react(), tailwindcss(), seoFiles(siteUrl)],
    server: {
      port: 5173,
      strictPort: true,
      // In development the browser calls same-origin /api and Vite forwards it to the backend,
      // exactly like the Vercel rewrite in production, so the sign-in cookie stays first-party.
      proxy: {
        '/api': { target: apiProxy, changeOrigin: true, secure: true },
      },
    },
    preview: { port: 4173 },
    build: {
      target: 'es2022',
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('recharts') || id.includes('d3-') || id.includes('victory')) return 'charts'
              if (id.includes('gsap')) return 'gsap'
              // three.js and R3F stay in their own lazy chunk (only the portfolio card loads them).
              if (id.includes('/three/') || id.includes('@react-three') || id.includes('its-fine') || id.includes('react-reconciler') || id.includes('react-use-measure') || id.includes('suspend-react') || id.includes('zustand')) return 'three'
              if (id.includes('swiper')) return 'swiper'
              if (id.includes('motion') || id.includes('lenis')) return 'motion'
              if (id.includes('react-hook-form') || id.includes('zod') || id.includes('@hookform')) return 'forms'
              if (id.includes('react') || id.includes('scheduler')) return 'react'
            }
          },
        },
      },
    },
  }
})
