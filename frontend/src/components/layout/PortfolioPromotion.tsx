import { gsap } from 'gsap'
import { ArrowUpRight, Layers, X } from 'lucide-react'
import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { reducedMotion } from '../../animations/motion'

// three.js + React Three Fiber load only when the card actually opens.
const PromoScene = lazy(() => import('./PromoScene'))

const SHOW_AFTER_MS = 10_000 // first appearance
const REAPPEAR_AFTER_MS = 120_000 // after someone closes it
const DISMISSED_KEY = 'gridplan.portfolio-promotion.dismissed-at' // sessionStorage: when it was last closed
const VISITED_KEY = 'gridplan.portfolio-promotion.visited' // localStorage: portfolio link opened, never show again
const DEMO_SELECTOR = 'figure, [role="radiogroup"], [role="tablist"], [role="tabpanel"], .industries-swiper'
const DEMO_QUIET_MS = 8_000
const AUTH_PATHS = new Set(['/login', '/register', '/forgot-password', '/reset-password', '/admin/login'])

function isTyping(): boolean {
  const active = document.activeElement
  return active instanceof HTMLElement && Boolean(active.closest('input, textarea, select, [contenteditable="true"]'))
}

function read(store: 'local' | 'session', key: string): string | null {
  try {
    return (store === 'local' ? window.localStorage : window.sessionStorage).getItem(key)
  } catch {
    return null
  }
}

function write(store: 'local' | 'session', key: string, value: string): void {
  try {
    ;(store === 'local' ? window.localStorage : window.sessionStorage).setItem(key, value)
  } catch {
    // Storage blocked: the in-memory state still governs this page view.
  }
}

/** How long to wait before the next appearance, or null when it must never appear again. */
function nextDelay(): number | null {
  if (read('local', VISITED_KEY)) return null
  const dismissedAt = Number(read('session', DISMISSED_KEY))
  if (!dismissedAt) return SHOW_AFTER_MS
  return Math.max(SHOW_AFTER_MS, dismissedAt + REAPPEAR_AFTER_MS - Date.now())
}

/** A delayed, non-modal portfolio invitation; it never takes focus or interrupts auth forms. */
export function PortfolioPromotion() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [footerOffset, setFooterOffset] = useState(24)
  const eligible = useRef(false)
  const panel = useRef<HTMLElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const arrow = useRef<SVGSVGElement>(null)
  const edge = useRef<HTMLDivElement>(null)
  const elapsed = useRef(0)
  const lastTick = useRef(0)
  const animation = useRef<gsap.core.Timeline | null>(null)
  const closing = useRef(false)

  useLayoutEffect(() => {
    // Everywhere except the sign-in / registration screens, so it never interrupts a login.
    eligible.current = !AUTH_PATHS.has(pathname)
  }, [pathname])

  // Schedule the next appearance whenever the card is closed (and once on mount).
  useEffect(() => {
    if (open) return
    const delay = nextDelay()
    if (delay === null) return
    closing.current = false
    elapsed.current = 0
    const now = () => performance.now()
    lastTick.current = now()
    // Time spent in a hidden tab or on the sign-in screens does not count.
    const onVisibilityChange = () => {
      lastTick.current = now()
    }
    const tick = () => {
      const current = now()
      const visible = document.visibilityState === 'visible'
      if (visible && eligible.current) elapsed.current += current - lastTick.current
      lastTick.current = current
      const dialogOpen = Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'))
      if (visible && eligible.current && elapsed.current >= delay && !isTyping() && !dialogOpen && !read('local', VISITED_KEY)) {
        setOpen(true)
      }
    }
    // Never pop up over a demo someone is using: wait until they have left it alone for a while.
    let lastDemoUse = 0
    const onInteract = (e: Event) => {
      if (e.target instanceof Element && e.target.closest(DEMO_SELECTOR)) lastDemoUse = now()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    document.addEventListener('pointerdown', onInteract, true)
    document.addEventListener('pointermove', onInteract, { capture: true, passive: true })
    document.addEventListener('keydown', onInteract, true)
    const timer = window.setInterval(() => {
      if (now() - lastDemoUse < DEMO_QUIET_MS) return
      tick()
    }, 1000)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      document.removeEventListener('pointerdown', onInteract, true)
      document.removeEventListener('pointermove', onInteract, true)
      document.removeEventListener('keydown', onInteract, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const footer = document.querySelector('footer')
    let frame = 0
    const updateOffset = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        const banner = document.querySelector('[aria-label="Privacy preferences"]')
        const bannerSpace = banner ? window.innerHeight - banner.getBoundingClientRect().top + 12 : 0
        const footerSpace = footer ? window.innerHeight - footer.getBoundingClientRect().top : 0
        const visibleFooter = Math.max(footerSpace, bannerSpace)
        const panelHeight = panel.current?.offsetHeight ?? 0
        const maxOffset = Math.max(24, window.innerHeight - panelHeight - 16)
        const nextOffset = Math.round(Math.min(Math.max(24, visibleFooter + 20), maxOffset))
        setFooterOffset((previous) => Math.abs(previous - nextOffset) < 8 ? previous : nextOffset)
      })
    }
    const observer = new IntersectionObserver(updateOffset, { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] })
    if (footer) observer.observe(footer)
    // The privacy banner can close while the card is open; re-measure now and then.
    const poll = window.setInterval(updateOffset, 1000)
    window.addEventListener('resize', updateOffset)
    window.addEventListener('scroll', updateOffset, { passive: true })
    updateOffset()
    return () => {
      observer.disconnect()
      window.clearInterval(poll)
      window.removeEventListener('resize', updateOffset)
      window.removeEventListener('scroll', updateOffset)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [open])

  useLayoutEffect(() => {
    if (!open || !panel.current || reducedMotion()) return
    const card = panel.current
    // On the landing page the card hides behind the hero schedule and slides out from it.
    const anchor = document.querySelector<HTMLElement>('[data-promo-anchor]')
    const a = anchor?.getBoundingClientRect()
    const anchorVisible = !!a && a.bottom > 80 && a.top < window.innerHeight - 80 && a.width > 0
    const float = { y: -3, rotationY: 0.8, duration: 3.4, ease: 'sine.inOut', repeat: -1, yoyo: true }
    let restoreAnchor = () => {}

    const ctx = gsap.context(() => {
      if (anchorVisible && anchor && a) {
        // Put the schedule card above the promotion while it is "behind" it.
        const prev = { position: anchor.style.position, zIndex: anchor.style.zIndex }
        if (getComputedStyle(anchor).position === 'static') anchor.style.position = 'relative'
        anchor.style.zIndex = '60'
        restoreAnchor = () => { anchor.style.position = prev.position; anchor.style.zIndex = prev.zIndex }

        const p = card.getBoundingClientRect()
        // Start centred under the schedule card, fully hidden by it.
        const hideX = a.left + a.width / 2 - (p.left + p.width / 2)
        const hideY = a.top + a.height / 2 - (p.top + p.height / 2)
        animation.current = gsap.timeline()
          .set(card, { autoAlpha: 1, x: hideX, y: hideY, scale: 0.86, rotationZ: -2, rotationY: -14 })
          // peek: a corner nudges out from behind the schedule, then tucks back
          .to(card, { x: hideX + a.width * 0.34, y: hideY + 26, rotationZ: 4, duration: 0.55, ease: 'power2.out', delay: 0.15 })
          .to(card, { x: hideX + a.width * 0.28, rotationZ: 2, duration: 0.25, ease: 'power1.inOut' })
          // and slides out into the corner with a little 3D swing
          .to(card, { x: 0, y: 0, scale: 1, rotationZ: 0, rotationY: 0, duration: 0.9, ease: 'back.out(1.4)' })
          // once it is clear of the schedule card, let it sit on top
          .add(() => restoreAnchor(), '-=0.45')
          .fromTo('[data-promo-item]', { autoAlpha: 0, x: 18 }, { autoAlpha: 1, x: 0, duration: 0.4, ease: 'power3.out', stagger: 0.07 }, '-=0.45')
          .to(card, float)
      } else {
        // Elsewhere: a burgundy strip grows on the right edge and the card slides out from behind it.
        animation.current = gsap.timeline()
          .fromTo(edge.current, { scaleY: 0, autoAlpha: 1 }, { scaleY: 1, duration: 0.45, ease: 'power3.out' })
          .fromTo(card, { autoAlpha: 1, xPercent: 115, rotationY: -24, z: -60 },
            { xPercent: 0, rotationY: 0, z: 0, duration: 0.95, ease: 'expo.out' }, '-=0.1')
          .fromTo('[data-promo-item]', { autoAlpha: 0, x: 18 }, { autoAlpha: 1, x: 0, duration: 0.45, ease: 'power3.out', stagger: 0.07 }, '-=0.55')
          .to(edge.current, { scaleY: 0, autoAlpha: 0, duration: 0.5, ease: 'power2.inOut' }, '-=0.2')
          .to(card, float)
      }
    }, panel)
    return () => {
      animation.current?.kill()
      animation.current = null
      restoreAnchor()
      ctx.revert()
    }
  }, [open])

  /** Closed with the X: come back after REAPPEAR_AFTER_MS. */
  const dismiss = () => {
    write('session', DISMISSED_KEY, String(Date.now()))
    hide()
  }

  /** Portfolio opened: never show it again on this browser. */
  const visited = () => {
    write('local', VISITED_KEY, String(Date.now()))
    hide()
  }

  const hide = () => {
    if (closing.current) return
    closing.current = true
    animation.current?.kill()
    if (reducedMotion() || !panel.current) {
      setOpen(false)
      return
    }
    // Leave the way it came: back behind the right edge.
    gsap.to(panel.current, {
      xPercent: 115,
      rotationY: -18,
      duration: 0.45,
      ease: 'power3.in',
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
      className="pointer-events-none fixed right-3 z-[55] w-[min(16.5rem,calc(100vw-1.5rem))] sm:right-6 sm:w-[min(22rem,calc(100vw-2rem))]"
      style={{ bottom: `calc(${footerOffset}px + env(safe-area-inset-bottom))`, perspective: '1000px' }}
    >
      <div ref={edge} aria-hidden
        className="pointer-events-none fixed right-0 top-1/2 z-[56] h-48 w-1.5 -translate-y-1/2 rounded-l-full bg-primary opacity-0 shadow-[0_0_24px_rgba(100,28,50,0.45)]" />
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
          className="relative overflow-hidden rounded-lg border border-[#D8C8B9] bg-[#F7F1E8] p-3 text-ink shadow-[0_24px_70px_-28px_rgba(40,20,25,0.65),0_8px_24px_-12px_rgba(40,20,25,0.3)] sm:p-5"
          style={{ transformStyle: 'preserve-3d' }}
        >
          <div aria-hidden className="pointer-events-none absolute -right-10 -top-12 size-32 rounded-full border border-primary/10" />
          <div aria-hidden className="pointer-events-none absolute -right-5 -top-7 size-20 rotate-12 rounded-lg border border-primary/10 bg-white/30" />

        <div className="relative flex items-start justify-between gap-3" data-promo-item>
          <div>
            <p className="font-mono text-[10px] tracking-[0.12em] text-primary-2">Built by Ritesh Kumar</p>
            <h2 className="mt-1 text-base font-semibold sm:text-lg leading-tight tracking-[-0.02em] text-ink">Check out my Portfolio</h2>
            </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Close portfolio invitation"
            className="inline-flex size-9 shrink-0 items-center sm:size-11 justify-center rounded-full text-ink-2 transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div aria-hidden data-promo-item className="relative mt-2.5 h-[64px] overflow-hidden rounded-md bg-primary-deep sm:mt-4 sm:h-[96px]">
          {reducedMotion() ? (
            <StaticPreview />
          ) : (
            <Suspense fallback={<StaticPreview />}>
              <PromoScene />
            </Suspense>
          )}
          <span className="pointer-events-none absolute bottom-2 left-3 font-mono text-[9px] tracking-[0.14em] text-ivory/70"><span className="hidden sm:inline">MOVE YOUR CURSOR</span><span className="sm:hidden">TOUCH TO TILT</span></span>
        </div>

        <div className="relative mt-2.5 flex items-center justify-between gap-2 sm:mt-4 sm:gap-3" data-promo-item>
          <a
            href="https://riteshkr.info/"
            target="_blank"
            rel="noopener noreferrer"
            onClick={visited}
            onAuxClick={visited}
            onPointerEnter={() => animateArrow(true)}
            onPointerLeave={() => animateArrow(false)}
            onFocus={() => animateArrow(true)}
            onBlur={() => animateArrow(false)}
            className="group inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-[4px] bg-primary px-3 py-2 text-sm sm:min-h-11 sm:px-4 sm:py-2.5 font-medium text-ivory transition-colors hover:bg-primary-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            Explore Portfolio
            <ArrowUpRight ref={arrow} className="size-4" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          <button
            type="button"
            onClick={dismiss}
            className="min-h-10 rounded-[4px] px-2 text-sm text-ink-2 sm:min-h-11 underline-offset-4 transition-colors hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Not now
          </button>
        </div>
      </div>
      </aside>
    </div>
  )
}

function StaticPreview() {
  return (
    <div className="relative flex h-full items-center gap-3 overflow-hidden rounded-md bg-primary-deep px-3 text-ivory">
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
  )
}
