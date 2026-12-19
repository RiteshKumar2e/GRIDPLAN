import { gsap } from 'gsap'
import { ArrowUpRight, Layers, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { reducedMotion } from '../../animations/motion'
import { useAuth } from '../../store/auth'

const SHOW_AFTER_MS = 60_000
const IDLE_BEFORE_SHOW_MS = 8_000
const SESSION_KEY = 'gridplan.portfolio-promotion.v1'
const AUTH_PATHS = new Set(['/login', '/register', '/forgot-password', '/reset-password', '/admin/login'])

function hasActiveForm(): boolean {
  const active = document.activeElement
  return active instanceof HTMLElement && Boolean(active.closest('form, input, textarea, select, [contenteditable="true"]'))
}

function wasShownThisSession(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_KEY) !== null
  } catch {
    return false
  }
}

function markShownThisSession(): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, 'shown')
  } catch {
    // The in-memory guard still prevents another display while this page is mounted.
  }
}

/** A delayed, non-modal portfolio invitation; it never takes focus or interrupts auth forms. */
export function PortfolioPromotion() {
  const { pathname } = useLocation()
  const { status } = useAuth()
  const [open, setOpen] = useState(false)
  const [footerOffset, setFooterOffset] = useState(24)
  const eligible = useRef(false)
  const panel = useRef<HTMLElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const arrow = useRef<SVGSVGElement>(null)
  const elapsed = useRef(0)
  const lastTick = useRef(0)
  const lastActivity = useRef(0)
  const shown = useRef(false)
  const animation = useRef<gsap.core.Timeline | null>(null)
  const closing = useRef(false)

  useLayoutEffect(() => {
    eligible.current = status === 'anonymous' && !AUTH_PATHS.has(pathname) && !pathname.startsWith('/admin')
    lastActivity.current = performance.now()
  }, [pathname, status])

  useEffect(() => {
    if (wasShownThisSession()) {
      shown.current = true
      return
    }

    const now = () => performance.now()
    lastTick.current = now()
    lastActivity.current = now()
    let timer: number | undefined
    const markActivity = () => {
      lastActivity.current = now()
    }
    const onVisibilityChange = () => {
      lastActivity.current = now()
      lastTick.current = now()
    }
    const stopTracking = () => {
      if (timer !== undefined) window.clearInterval(timer)
      window.removeEventListener('pointerdown', markActivity)
      window.removeEventListener('pointermove', markActivity)
      window.removeEventListener('keydown', markActivity)
      window.removeEventListener('scroll', markActivity)
      window.removeEventListener('touchstart', markActivity)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }

    const tick = () => {
      const current = now()
      const visible = document.visibilityState === 'visible'
      if (visible && eligible.current) elapsed.current += current - lastTick.current
      lastTick.current = current

      const dialogOpen = Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'))
      const privacyNoticeOpen = Boolean(document.querySelector('[aria-label="Privacy preferences"]'))
      if (
        !shown.current &&
        visible &&
        eligible.current &&
        elapsed.current >= SHOW_AFTER_MS &&
        current - lastActivity.current >= IDLE_BEFORE_SHOW_MS &&
        !hasActiveForm() &&
        !dialogOpen &&
        !privacyNoticeOpen
      ) {
        shown.current = true
        markShownThisSession()
        setOpen(true)
        stopTracking()
      }
    }

    window.addEventListener('pointerdown', markActivity, { passive: true })
    window.addEventListener('pointermove', markActivity, { passive: true })
    window.addEventListener('keydown', markActivity)
    window.addEventListener('scroll', markActivity, { passive: true })
    window.addEventListener('touchstart', markActivity, { passive: true })
    document.addEventListener('visibilitychange', onVisibilityChange)
    timer = window.setInterval(tick, 1000)
    return stopTracking
  }, [])

  useEffect(() => {
    if (!open) return
    const footer = document.querySelector('footer')
    if (!footer) return
    let frame = 0
    const updateOffset = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        const visibleFooter = window.innerHeight - footer.getBoundingClientRect().top
        const panelHeight = panel.current?.offsetHeight ?? 0
        const maxOffset = Math.max(24, window.innerHeight - panelHeight - 16)
        const nextOffset = Math.round(Math.min(Math.max(24, visibleFooter + 20), maxOffset))
        setFooterOffset((previous) => Math.abs(previous - nextOffset) < 8 ? previous : nextOffset)
      })
    }
    const observer = new IntersectionObserver(updateOffset, { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] })
    observer.observe(footer)
    window.addEventListener('resize', updateOffset)
    window.addEventListener('scroll', updateOffset, { passive: true })
    updateOffset()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', updateOffset)
      window.removeEventListener('scroll', updateOffset)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [open])

  useEffect(() => {
    if (!open || !panel.current || reducedMotion()) return
    const ctx = gsap.context(() => {
      animation.current = gsap.timeline()
        .fromTo(panel.current, {
          autoAlpha: 0,
          y: 28,
          z: -80,
          rotationX: 9,
          rotationY: -16,
          scale: 0.96,
        }, {
          autoAlpha: 1,
          y: 0,
          z: 0,
          rotationX: 0,
          rotationY: 0,
          scale: 1,
          duration: 0.7,
          ease: 'power3.out',
        })
        .to(panel.current, {
          y: -3,
          rotationY: 0.8,
          duration: 3.4,
          ease: 'sine.inOut',
          repeat: -1,
          yoyo: true,
        })
    }, panel)
    return () => {
      animation.current?.kill()
      animation.current = null
      ctx.revert()
    }
  }, [open])

  const dismiss = () => {
    if (closing.current) return
    closing.current = true
    animation.current?.kill()
    if (reducedMotion() || !panel.current) {
      setOpen(false)
      return
    }
    gsap.to(panel.current, {
      autoAlpha: 0,
      y: 14,
      z: -40,
      rotationY: 9,
      duration: 0.24,
      ease: 'power2.in',
      onComplete: () => setOpen(false),
    })
  }

  const tilt = (active: boolean) => {
    if (reducedMotion() || !card.current) return
    gsap.to(card.current, {
      rotationX: active ? 1.2 : 0,
      rotationY: active ? -2 : 0,
      z: active ? 7 : 0,
      duration: 0.3,
      ease: 'power2.out',
    })
  }

  const animateArrow = (active: boolean) => {
    if (reducedMotion() || !arrow.current) return
    gsap.to(arrow.current, {
      x: active ? 3 : 0,
      y: active ? -3 : 0,
      duration: 0.18,
      ease: 'power2.out',
    })
  }

  if (!open) return null

  return (
    <div
      className="pointer-events-none fixed right-4 z-[55] w-[min(22rem,calc(100vw-2rem))] sm:right-6"
      style={{ bottom: `calc(${footerOffset}px + env(safe-area-inset-bottom))`, perspective: '1000px' }}
    >
      <aside
        ref={panel}
        role="region"
        aria-label="Portfolio invitation"
        aria-live="polite"
        className="pointer-events-auto"
        style={{ transformStyle: 'preserve-3d' }}
      >
        <div
          ref={card}
          onPointerEnter={() => tilt(true)}
          onPointerLeave={() => tilt(false)}
          className="relative overflow-hidden rounded-lg border border-[#D8C8B9] bg-[#F7F1E8] p-4 text-ink shadow-[0_24px_70px_-28px_rgba(40,20,25,0.65),0_8px_24px_-12px_rgba(40,20,25,0.3)] sm:p-5"
          style={{ transformStyle: 'preserve-3d' }}
        >
          <div aria-hidden className="pointer-events-none absolute -right-10 -top-12 size-32 rounded-full border border-primary/10" />
          <div aria-hidden className="pointer-events-none absolute -right-5 -top-7 size-20 rotate-12 rounded-lg border border-primary/10 bg-white/30" />

        <div className="relative flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] tracking-[0.12em] text-primary-2">Build by Ritesh Kumar</p>
            <h2 className="mt-1 text-lg font-semibold leading-tight tracking-[-0.02em] text-ink">Check out my Portfolio</h2>
            </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Close portfolio invitation"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div aria-hidden className="relative mt-4 flex h-[74px] items-center gap-3 overflow-hidden rounded-md bg-primary-deep px-3 text-ivory">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-md border border-ivory/20 bg-ivory/10">
            <Layers className="size-5 text-[#E3C5CE]" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="h-1.5 w-3/5 rounded-full bg-ivory/70" />
            <div className="h-1 w-full rounded-full bg-ivory/25" />
            <div className="h-1 w-4/5 rounded-full bg-ivory/25" />
          </div>
          <div className="flex h-10 items-end gap-1 rounded-sm border border-ivory/15 bg-black/10 px-2 py-1.5">
            <span className="h-3 w-1.5 rounded-t-sm bg-[#D9A9B6]" />
            <span className="h-5 w-1.5 rounded-t-sm bg-[#EDD9D2]" />
            <span className="h-4 w-1.5 rounded-t-sm bg-[#C78296]" />
            <span className="h-7 w-1.5 rounded-t-sm bg-ivory" />
          </div>
        </div>

        <div className="relative mt-4 flex items-center justify-between gap-3">
          <a
            href="https://riteshkr.info/"
            target="_blank"
            rel="noopener noreferrer"
            onPointerEnter={() => animateArrow(true)}
            onPointerLeave={() => animateArrow(false)}
            onFocus={() => animateArrow(true)}
            onBlur={() => animateArrow(false)}
            className="group inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[4px] bg-primary px-4 py-2.5 text-sm font-medium text-ivory transition-colors hover:bg-primary-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            Explore Portfolio
            <ArrowUpRight ref={arrow} className="size-4" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          <button
            type="button"
            onClick={dismiss}
            className="min-h-11 rounded-[4px] px-2 text-sm text-ink-2 underline-offset-4 transition-colors hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Not now
          </button>
        </div>
      </div>
      </aside>
    </div>
  )
}
