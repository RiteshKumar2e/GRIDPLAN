import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ArrowRight, FlaskConical, Loader2, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../store/auth'
import { errorMessage } from '../../services/http'
import { reducedMotion } from '../../animations/motion'
import { SUPPORT_EMAIL } from '../layout/Footer'

gsap.registerPlugin(ScrollTrigger)

/** Where "Request a demo" goes: e-mail when a contact address is configured, otherwise registration. */
export const DEMO_HREF = SUPPORT_EMAIL
  ? `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('GRIDPLAN demo request')}`
  : '/register'

export function Eyebrow({ children, tone = 'light' }: { children: ReactNode; tone?: 'light' | 'dark' }) {
  return (
    <p className={`flex items-center gap-2 font-mono text-xs uppercase tracking-[0.14em] ${tone === 'dark' ? 'text-[#D9B4BE]' : 'text-primary-2'}`}>
      <span aria-hidden className={`size-1.5 ${tone === 'dark' ? 'bg-[#D9B4BE]' : 'bg-primary'}`} />
      {children}
    </p>
  )
}

export function SectionHeading({ eyebrow, title, children, tone = 'light', className = '' }: {
  eyebrow: string
  title: ReactNode
  children?: ReactNode
  tone?: 'light' | 'dark'
  className?: string
}) {
  return (
    <div className={`max-w-2xl ${className}`} data-reveal>
      <Eyebrow tone={tone}>{eyebrow}</Eyebrow>
      <h2 className={`mt-4 text-3xl font-semibold leading-[1.1] tracking-[-0.02em] text-balance sm:text-[2.6rem] ${tone === 'dark' ? 'text-ivory' : 'text-ink'}`}>
        {title}
      </h2>
      {children && <div className={`mt-4 text-base leading-relaxed sm:text-lg ${tone === 'dark' ? 'text-[#E6D5D9]' : 'text-ink-2'}`}>{children}</div>}
    </div>
  )
}

type CtaVariant = 'dark' | 'outline' | 'light'
const CTA: Record<CtaVariant, string> = {
  dark: 'bg-[#171717] text-white hover:bg-black border border-[#171717]',
  outline: 'bg-surface text-ink border border-line-strong hover:border-ink',
  light: 'bg-ivory text-primary-deep border border-ivory hover:bg-white',
}

/** Call-to-action link. Internal routes use the router; mailto and http use <a>. The arrow nudges on hover. */
export function CtaLink({ to, children, variant = 'dark', icon: Icon = ArrowRight, size = 'md', className = '', onClick }: {
  to: string
  children: ReactNode
  variant?: CtaVariant
  icon?: LucideIcon | null
  size?: 'sm' | 'md'
  className?: string
  onClick?: () => void
}) {
  const arrow = useRef<SVGSVGElement>(null)
  const nudge = (x: number) => {
    if (!arrow.current || reducedMotion()) return
    gsap.to(arrow.current, { x, duration: 0.28, ease: 'power2.out' })
  }
  const cls = `group inline-flex items-center justify-center gap-2 rounded-[4px] font-medium transition-colors ${
    size === 'sm' ? 'h-9 px-3.5 text-sm' : 'h-12 px-5 text-[15px]'
  } ${CTA[variant]} ${className}`
  const inner = (
    <>
      {children}
      {Icon && <Icon ref={arrow} className="size-4" aria-hidden />}
    </>
  )
  const handlers = { onMouseEnter: () => nudge(3), onMouseLeave: () => nudge(0), onFocus: () => nudge(3), onBlur: () => nudge(0), onClick }
  if (to.startsWith('/')) {
    return <Link to={to} className={cls} {...handlers}>{inner}</Link>
  }
  const external = /^https?:/.test(to)
  return (
    <a href={to} className={cls} {...handlers} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      {inner}
    </a>
  )
}

export const DEMO_EMAIL_DOMAIN = '@demo.gridplan.invalid'

/**
 * Opens a temporary workspace preloaded with the fictional sample plant: no sign-up,
 * so evaluators can try every screen at once. Signed-in users go straight to their workspace.
 */
export function DemoButton({ variant = 'dark', className = '', label = 'Try the demo plant' }: { variant?: CtaVariant; className?: string; label?: string }) {
  const { status, tryDemo } = useAuth()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cls = `group inline-flex h-12 items-center justify-center gap-2 rounded-[4px] px-5 text-[15px] font-medium transition-colors disabled:cursor-wait disabled:opacity-80 ${CTA[variant]} ${className}`
  if (status === 'authenticated') return <CtaLink to="/overview" variant={variant} className={className}>Open workspace</CtaLink>
  const start = async () => {
    setBusy(true)
    setError(null)
    try {
      await tryDemo()
      navigate('/overview')
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }
  return (
    <span className={`inline-flex flex-col ${className.includes('w-full') ? 'w-full' : ''}`}>
      <button type="button" onClick={start} disabled={busy} className={cls} aria-describedby={error ? 'demo-error' : undefined}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <FlaskConical className="size-4" aria-hidden />}
        {busy ? 'Preparing demo plant…' : label}
      </button>
      {error && <span id="demo-error" role="alert" className="mt-1.5 text-xs text-error">{error}</span>}
    </span>
  )
}

/** Fades [data-reveal] descendants in as they scroll into view (once). No-op with reduced motion. */
export function useScrollReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current
    if (!el || reducedMotion()) return
    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>('[data-reveal]').forEach((target) => {
        gsap.fromTo(
          target,
          { autoAlpha: 0, y: 18 },
          {
            autoAlpha: 1, y: 0, duration: 0.7, ease: 'power3.out', clearProps: 'transform',
            scrollTrigger: { trigger: target, start: 'top 88%', once: true },
          },
        )
      })
    }, el)
    return () => ctx.revert()
  }, [root])
}

/** Runs `play` once when the element first scrolls into view (immediately with reduced motion). */
export function useInView(ref: RefObject<HTMLElement | null>, play: () => void) {
  const fn = useRef(play)
  fn.current = play
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (reducedMotion() || typeof IntersectionObserver === 'undefined') {
      fn.current()
      return
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        fn.current()
        io.disconnect()
      }
    }, { threshold: 0.35 })
    io.observe(el)
    return () => io.disconnect()
  }, [ref])
}

/** Thin section wrapper with consistent width and vertical rhythm. */
export function Section({ id, children, className = '', label }: { id?: string; children: ReactNode; className?: string; label?: string }) {
  return (
    <section id={id} aria-label={label} className={`scroll-mt-20 border-b border-line ${className}`}>
      <div className="mx-auto max-w-[1200px] px-5 py-14 sm:px-8 sm:py-20 lg:py-28">{children}</div>
    </section>
  )
}
