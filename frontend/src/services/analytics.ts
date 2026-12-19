// Optional, privacy-friendly page analytics (Plausible-compatible script, no cookies).
// Disabled unless VITE_ANALYTICS_DOMAIN is set, and loaded only after explicit opt-in.

const domain = (import.meta.env.VITE_ANALYTICS_DOMAIN as string | undefined)?.trim() || ''
const src = (import.meta.env.VITE_ANALYTICS_SRC as string | undefined)?.trim() || 'https://plausible.io/js/script.js'

export const analyticsConfigured = domain.length > 0
let loaded = false

type PlausibleFn = (event: string, opts?: { u?: string; props?: Record<string, string> }) => void

export function loadAnalytics() {
  if (!analyticsConfigured || loaded || typeof document === 'undefined') return
  loaded = true
  const s = document.createElement('script')
  s.defer = true
  s.src = src
  s.dataset.domain = domain
  s.dataset.manual = 'true' // SPA: we send page views on route changes ourselves
  document.head.appendChild(s)
}

export function trackPageView(path: string) {
  if (!loaded) return
  const w = window as unknown as { plausible?: PlausibleFn }
  w.plausible?.('pageview', { u: `${window.location.origin}${path}` })
}

export function trackEvent(name: string, props?: Record<string, string>) {
  if (!loaded) return
  const w = window as unknown as { plausible?: PlausibleFn }
  w.plausible?.(name, props ? { props } : undefined)
}
