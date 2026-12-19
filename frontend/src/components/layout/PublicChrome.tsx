import { gsap } from 'gsap'
import { Menu, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { reducedMotion } from '../../animations/motion'
import { API_BASE_URL } from '../../services/http'
import { trackPageView } from '../../services/analytics'
import { useAuth } from '../../store/auth'
import { Logo } from '../common/Logo'
import { CtaLink, DEMO_HREF } from '../landing/primitives'
import { ConsentBanner } from './ConsentBanner'
import { DeveloperCredit } from './DeveloperCredit'
import { SUPPORT_EMAIL } from './Footer'

export const SITE_NAV = [
  { label: 'Platform', to: '/#platform' },
  { label: 'How it Works', to: '/#how-it-works' },
  { label: 'Optimization', to: '/#optimization' },
  { label: 'Solutions', to: '/#solutions' },
  { label: 'Resources', to: '/#resources' },
]

export const API_DOCS_URL = `${API_BASE_URL.replace(/\/$/, '')}/docs`

function AccountActions({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const { status } = useAuth()
  if (status === 'authenticated') {
    return <CtaLink to="/overview" size="sm" className={compact ? 'w-full' : ''} onClick={onNavigate}>Open workspace</CtaLink>
  }
  return (
    <>
      <Link to="/login" onClick={onNavigate}
        className={`inline-flex h-9 items-center justify-center rounded-[4px] px-3 text-sm font-medium text-ink transition-colors hover:bg-cream ${compact ? 'w-full border border-line-strong' : ''}`}>
        Sign in
      </Link>
      <CtaLink to="/register" size="sm" icon={null} className={compact ? 'w-full' : ''} onClick={onNavigate}>Join the network</CtaLink>
    </>
  )
}

/** Sticky public navigation: logo left, section links centre, account actions right. */
export function PublicNav() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const { pathname, hash } = useLocation()

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  useEffect(() => setOpen(false), [pathname, hash])
  useEffect(() => {
    if (!open) return
    if (panel.current && !reducedMotion()) {
      gsap.fromTo(panel.current, { autoAlpha: 0, y: -8 }, { autoAlpha: 1, y: 0, duration: 0.25, ease: 'power3.out' })
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-[background-color,box-shadow,border-color] duration-300 ${
        scrolled || open ? 'border-line bg-surface shadow-[0_1px_0_rgb(40_35_33/0.03),0_8px_24px_-18px_rgb(40_35_33/0.25)]' : 'border-line bg-ivory'
      }`}
    >
      <a href="#content" className="sr-only z-[80] rounded-sm bg-primary px-3 py-2 text-ivory focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>
      <nav aria-label="Main" className={`mx-auto flex max-w-[1200px] items-center gap-6 px-5 transition-[height] duration-300 sm:px-8 ${scrolled ? 'h-14' : 'h-16'}`}>
        <Logo className="h-7 w-auto" to="/" label="GRIDPLAN home" />
        <ul className="mx-auto hidden items-center gap-1 lg:flex">
          {SITE_NAV.map((l) => (
            <li key={l.to}>
              <Link to={l.to} className="rounded-[4px] px-3 py-2 text-sm text-ink-2 transition-colors hover:bg-cream/70 hover:text-ink">{l.label}</Link>
            </li>
          ))}
        </ul>
        <div className="ml-auto hidden items-center gap-2 lg:ml-0 lg:flex">
          <AccountActions />
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="ml-auto inline-flex size-10 items-center justify-center rounded-[4px] text-ink hover:bg-cream lg:hidden"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="public-menu"
        >
          {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
        </button>
      </nav>
      {open && (
        <div ref={panel} id="public-menu" className="border-t border-line bg-surface px-5 pb-5 pt-2 sm:px-8 lg:hidden">
          <ul className="divide-y divide-line">
            {SITE_NAV.map((l) => (
              <li key={l.to}>
                <Link to={l.to} onClick={() => setOpen(false)} className="block py-3 text-[15px] text-ink">{l.label}</Link>
              </li>
            ))}
          </ul>
          <div className="mt-4 grid gap-2">
            <AccountActions compact onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
    </header>
  )
}

function FooterLink({ to, children }: { to: string; children: ReactNode }) {
  const cls = 'text-sm text-[#E6D5D9] transition-colors hover:text-ivory hover:underline underline-offset-4'
  if (/^(https?:|mailto:)/.test(to)) {
    const ext = to.startsWith('http')
    return <a href={to} className={cls} {...(ext ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{children}{ext && <span className="sr-only"> (opens in a new tab)</span>}</a>
  }
  return <Link to={to} className={cls}>{children}</Link>
}

/** Footer for every public page. Links point only at things that exist. */
export function PublicFooter() {
  const cols: { title: string; links: { label: string; to: string }[] }[] = [
    {
      title: 'Platform',
      links: [
        { label: 'Overview', to: '/#platform' },
        { label: 'How It Works', to: '/#how-it-works' },
        { label: 'Optimization', to: '/#optimization' },
        { label: 'Dynamic Rescheduling', to: '/#rescheduling' },
      ],
    },
    {
      title: 'Resources',
      links: [
        { label: 'Solutions', to: '/#solutions' },
        { label: 'API documentation', to: API_DOCS_URL },
        ...(SUPPORT_EMAIL ? [{ label: 'Contact', to: `mailto:${SUPPORT_EMAIL}` }] : []),
      ],
    },
    {
      title: 'Account',
      links: [
        { label: 'Sign In', to: '/login' },
        { label: 'Create Account', to: '/register' },
        ...(SUPPORT_EMAIL ? [{ label: 'Request a Demo', to: DEMO_HREF }] : []),
      ],
    },
  ]
  return (
    <footer className="bg-primary-deep text-ivory">
      <div className="mx-auto grid max-w-[1200px] gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)]">
        <div className="max-w-sm">
          <Logo tone="dark" className="h-8 w-auto" to="/" label="GRIDPLAN home" animate={false} />
          <p className="mt-5 text-sm leading-relaxed text-[#E6D5D9]">
            Industrial production scheduling and energy optimization, designed to balance operational constraints with changing electricity tariffs.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
          {cols.map((c) => (
            <div key={c.title}>
              <h2 className="font-mono text-xs uppercase tracking-[0.14em] text-[#D9B4BE]">{c.title}</h2>
              <ul className="mt-4 space-y-2.5">
                {c.links.map((l) => <li key={l.label}><FooterLink to={l.to}>{l.label}</FooterLink></li>)}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t border-ivory/10">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-5 py-5 text-xs text-[#E6D5D9] sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>© 2026 GRIDPLAN. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <NavLink to="/privacy" className="hover:text-ivory hover:underline underline-offset-4">Privacy Policy</NavLink>
            <NavLink to="/terms" className="hover:text-ivory hover:underline underline-offset-4">Terms of Service</NavLink>
            <DeveloperCredit tone="dark" />
          </div>
        </div>
      </div>
    </footer>
  )
}

/** Public page frame: nav, content, footer, consent banner, page-view tracking. */
export function PublicLayout({ children, footer = true }: { children: ReactNode; footer?: boolean }) {
  const { pathname } = useLocation()
  useEffect(() => trackPageView(pathname), [pathname])
  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <PublicNav />
      <main id="content" className="flex-1">{children}</main>
      {footer && <PublicFooter />}
      <ConsentBanner />
    </div>
  )
}
