import { Menu, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { gsap } from 'gsap'
import { pageEnter, reducedMotion } from '../../animations/motion'
import { useLocalStorage } from '../../hooks/useUi'
import { trackPageView } from '../../services/analytics'
import { usePlant } from '../../store/plant'
import { useAuth } from '../../store/auth'
import { DEMO_EMAIL_DOMAIN } from '../landing/primitives'
import { Logo } from '../common/Logo'
import { NavList, Sidebar } from '../navigation/Sidebar'
import { UserMenu } from '../navigation/UserMenu'
import { ConsentBanner } from './ConsentBanner'

export function AppShell() {
  const [collapsed, setCollapsed] = useLocalStorage('gridplan.sidebar.collapsed', false)
  const [menuOpen, setMenuOpen] = useState(false)
  const main = useRef<HTMLDivElement>(null)
  const drawer = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  const { settings } = usePlant()
  const { user, logout } = useAuth()

  // Page transition + scroll reset + analytics page view on every route change.
  useEffect(() => {
    window.scrollTo({ top: 0 })
    pageEnter(main.current)
    trackPageView(pathname)
    setMenuOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false)
    window.addEventListener('keydown', onKey)
    if (drawer.current && !reducedMotion()) gsap.fromTo(drawer.current, { x: -24, autoAlpha: 0 }, { x: 0, autoAlpha: 1, duration: 0.28, ease: 'power3.out' })
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only z-[80] rounded-sm bg-primary px-3 py-2 text-ivory focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />

      {/* Mobile / tablet header */}
      <div className="no-print fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-ivory/10 bg-primary-deep px-3 lg:hidden">
        <Logo tone="dark" className="h-7 w-auto" />
        <button
          onClick={() => setMenuOpen((o) => !o)}
          className="inline-flex size-11 items-center justify-center rounded-sm text-ivory hover:bg-ivory/10"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
        >
          {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" id="mobile-menu">
          <div className="absolute inset-0 bg-[#282321]/50" onClick={() => setMenuOpen(false)} aria-hidden />
          <div ref={drawer} role="dialog" aria-modal="true" aria-label="Navigation" className="absolute inset-y-0 left-0 flex w-[min(20rem,86vw)] flex-col bg-primary-deep text-ivory">
            <div className="flex h-14 items-center justify-between px-3">
              <Logo tone="dark" className="h-7 w-auto" animate={false} />
              <button onClick={() => setMenuOpen(false)} className="inline-flex size-11 items-center justify-center rounded-sm hover:bg-ivory/10" aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-2.5 py-3">
              <NavList onNavigate={() => setMenuOpen(false)} />
            </div>
            <div className="border-t border-ivory/10 p-2.5"><UserMenu /></div>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col pt-14 lg:pt-0">
        {user?.email.endsWith(DEMO_EMAIL_DOMAIN) && (
          <div className="no-print border-b border-primary/20 bg-primary-tint px-4 py-1.5 text-center text-xs text-primary-deep">
            <strong className="font-semibold">Temporary demo workspace.</strong> Explore freely; it is deleted after 24 hours ·{' '}
            <Link to="/register" onClick={() => void logout()} className="underline underline-offset-2 hover:text-ink">create your own account</Link>
          </div>
        )}
        {settings?.is_demo_data && !user?.email.endsWith(DEMO_EMAIL_DOMAIN) && (
          <div className="no-print border-b border-warning/25 bg-warning-tint px-4 py-1.5 text-center text-xs text-warning-ink">
            <strong className="font-semibold">Demonstration data.</strong> Orders, machines and tariffs describe a fictional plant ·{' '}
            <Link to="/settings" className="underline underline-offset-2 hover:text-ink">plant settings</Link>
          </div>
        )}
        <main id="main" ref={main} className="print-full mx-auto w-full max-w-[1480px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
      <ConsentBanner />
    </div>
  )
}
