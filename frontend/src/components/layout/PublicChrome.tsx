import { gsap } from 'gsap'
import { Menu, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { MotionConfig, motion } from 'motion/react'
import { useSmoothScroll } from '../../hooks/useSmoothScroll'
import { reducedMotion } from '../../animations/motion'
import { API_BASE_URL } from '../../services/http'
import { trackPageView } from '../../services/analytics'
import { useAuth } from '../../store/auth'
import { Logo } from '../common/Logo'
import { CtaLink } from '../landing/primitives'
import { ConsentBanner } from './ConsentBanner'
import { DeveloperCredit, SocialIcons } from './DeveloperCredit'
import { SUPPORT_EMAIL } from './Footer'

export const SITE_NAV = [
  { label: 'Platform', to: '/platform' },
  { label: 'How it Works', to: '/how-it-works' },
  { label: 'Optimization', to: '/optimization' },
  { label: 'Solutions', to: '/solutions' },
]

export const API_DOCS_URL = `${API_BASE_URL.replace(/\/$/, '')}/docs`

function AccountActions({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const { status } = useAuth()
  if (status === 'authenticated') {
    return <CtaLink to="/overview" size="sm" className={compact ? 'w-full' : ''} onClick={onNavigate}>Open workspace</CtaLink>
  }
  return (
    <>
      <NavLink to="/login" end onClick={onNavigate}
        className={({ isActive }) => `inline-flex min-h-11 items-center justify-center rounded-[4px] px-3 text-sm font-medium transition-colors lg:min-h-9 ${
          isActive ? 'bg-cream text-primary' : 'text-ink hover:bg-cream'
        } ${compact ? 'w-full border border-line-strong' : ''}`}>
        Sign in
      </NavLink>
      <NavLink to="/register" end onClick={onNavigate}
        className={({ isActive }) => `inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-[4px] border border-primary bg-primary px-3.5 text-sm font-medium text-ivory transition-colors hover:bg-primary-2 lg:min-h-9 ${
          isActive ? 'ring-2 ring-primary-2 ring-offset-2' : ''
        } ${compact ? 'w-full' : ''}`}>
        Join the network
      </NavLink>
    </>
  )
}

/** Sticky public navigation: logo left, section links centre, account actions right. */
export function PublicNav() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  useEffect(() => {
    setOpen(false)
  }, [pathname])
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [pathname])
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
              <NavLink
                to={l.to}
                end={l.to === '/'}
                className={({ isActive }) => `rounded-[4px] px-3 py-2 text-sm transition-colors ${
                  isActive ? 'bg-cream/70 font-medium text-primary' : 'text-ink-2 hover:bg-cream/70 hover:text-ink'
                }`}
              >
                {l.label}
              </NavLink>
            </li>
          ))}
        </ul>
        <div className="ml-auto hidden items-center gap-2 lg:ml-0 lg:flex">
          <AccountActions />
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="ml-auto inline-flex size-11 items-center justify-center rounded-[4px] text-ink hover:bg-cream lg:hidden"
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
                <NavLink
                  to={l.to}
                  end={l.to === '/'}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) => `block py-3 text-[15px] ${
                    isActive ? 'font-medium text-primary' : 'text-ink'
                  }`}
                >
                  {l.label}
                </NavLink>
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
  const cls = 'inline-flex min-h-10 items-center text-sm text-[#E6D5D9] transition-colors hover:text-ivory hover:underline underline-offset-4 md:min-h-8'
  if (/^(https?:|mailto:)/.test(to)) {
    const ext = to.startsWith('http')
    return <a href={to} className={cls} {...(ext ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{children}{ext && <span className="sr-only"> (opens in a new tab)</span>}</a>
  }
  return <Link to={to} className={cls}>{children}</Link>
}

/** Landing-page footer. Links point only at things that exist. */
export function PublicFooter() {
  const cols: { title: string; links: { label: string; to: string }[] }[] = [
    {
      title: 'Platform',
      links: [
        { label: 'Overview', to: '/' },
        { label: 'Platform', to: '/platform' },
        { label: 'How It Works', to: '/how-it-works' },
        { label: 'Optimization', to: '/optimization' },
      ],
    },
    {
      title: 'Resources',
      links: [
        { label: 'Solutions', to: '/solutions' },
        ...(SUPPORT_EMAIL ? [{ label: 'Contact', to: `mailto:${SUPPORT_EMAIL}` }] : []),
      ],
    },
  ]
  return (
    <footer className="bg-primary-deep text-ivory">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-6 pb-10 pt-14 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)] lg:gap-12">
        {/* Brand block: centred on phones, left-aligned beside the links on desktop. */}
        <div className="flex flex-col items-center text-center lg:max-w-sm lg:items-start lg:text-left">
          <Logo tone="dark" className="h-8 w-auto" to="/" label="GRIDPLAN home" animate={false} />
          <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.18em] text-[#D9B4BE]">Energy-aware scheduling</p>
          <p className="mt-5 max-w-xs text-sm leading-relaxed text-[#E6D5D9] sm:max-w-sm">
            Industrial production scheduling and energy optimization, designed to balance operational constraints with changing electricity tariffs.
          </p>
          <SocialIcons tone="dark" className="mt-5 lg:-ml-2.5" />
        </div>
        {/* Two link groups, side by side at every size. */}
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-8 border-t border-ivory/10 pt-8 lg:border-t-0 lg:pt-0">
          {cols.map((c) => (
            <div key={c.title}>
              <h2 className="text-sm font-semibold text-ivory sm:font-mono sm:text-xs sm:font-normal sm:uppercase sm:tracking-[0.14em] sm:text-[#D9B4BE]">{c.title}</h2>
              <ul className="mt-3 space-y-0.5 sm:mt-4 sm:space-y-1.5">
                {c.links.map((l) => <li key={l.label}><FooterLink to={l.to}>{l.label}</FooterLink></li>)}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <div className="border-t border-ivory/10">
        <div className="mx-auto flex max-w-[1200px] flex-col items-center gap-1 px-6 py-5 text-center text-xs text-[#E6D5D9] sm:flex-row sm:justify-between sm:gap-3 sm:px-8 sm:text-left">
          <div className="flex items-center gap-x-5">
            <NavLink to="/privacy" className="inline-flex min-h-10 items-center hover:text-ivory hover:underline underline-offset-4 md:min-h-8">Privacy Policy</NavLink>
            <NavLink to="/terms" className="inline-flex min-h-10 items-center hover:text-ivory hover:underline underline-offset-4 md:min-h-8">Terms of Service</NavLink>
          </div>
          <p className="sm:order-first">© 2026 GRIDPLAN. All rights reserved.</p>
          <DeveloperCredit tone="dark" icons={false} />
        </div>
      </div>
    </footer>
  )
}

/** Public page frame: nav, content, footer, consent banner, page-view tracking. */
export function PublicLayout({ children, footer = false }: { children: ReactNode; footer?: boolean }) {
  const { pathname } = useLocation()
  useSmoothScroll()
  useEffect(() => {
    trackPageView(pathname)
  }, [pathname])
  return (
    <MotionConfig reducedMotion="user">
    <div className="flex min-h-dvh flex-col bg-ivory">
      <PublicNav />
      {/* Motion page transition: each public page rises in as you move between nav items. */}
      <motion.main
        id="content"
        key={pathname}
        className="flex-1"
        initial={{ opacity: 0, y: 14, filter: 'blur(4px)' }}
        animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.main>
      {footer && <PublicFooter />}
      <ConsentBanner />
    </div>
    </MotionConfig>
  )
}
