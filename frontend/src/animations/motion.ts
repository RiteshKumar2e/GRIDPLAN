// Reusable GSAP animations. Every helper is a no-op when the user prefers reduced motion,
// and callers run them inside gsap.context()/useGSAP so tweens are reverted on unmount.
import { gsap } from 'gsap'

export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const EASE = 'power3.out'

/** Page enter: content rises slightly and fades in. */
export function pageEnter(el: Element | null) {
  if (!el || reducedMotion()) return
  gsap.fromTo(el, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.42, ease: EASE, clearProps: 'transform' })
}

/** Staggered reveal for KPI tiles, cards and list rows. */
export function staggerIn(targets: gsap.TweenTarget, opts: { y?: number; stagger?: number; delay?: number } = {}) {
  if (reducedMotion()) return
  // Skip silently when nothing matches (e.g. an empty workspace has no KPI tiles).
  const els = gsap.utils.toArray(targets)
  if (!els.length) return
  gsap.fromTo(
    els,
    { autoAlpha: 0, y: opts.y ?? 12 },
    { autoAlpha: 1, y: 0, duration: 0.5, ease: EASE, stagger: opts.stagger ?? 0.05, delay: opts.delay ?? 0.05, clearProps: 'transform' },
  )
}

/** Count a number up into an element's text (formatter receives the tweened value). */
export function countUp(el: HTMLElement | null, to: number, format: (v: number) => string, duration = 0.9) {
  if (!el) return
  if (reducedMotion()) {
    el.textContent = format(to)
    return
  }
  const state = { v: 0 }
  gsap.to(state, { v: to, duration, ease: 'power2.out', onUpdate: () => { el.textContent = format(state.v) } })
}

/** Chart reveal: wipe from left using clip-path. */
export function chartReveal(el: Element | null) {
  if (!el || reducedMotion()) return
  gsap.fromTo(el, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 0.9, ease: 'power2.inOut', clearProps: 'clipPath' })
}

/** Gantt blocks grow from their start edge, staggered by start time. */
export function ganttBlocksIn(blocks: Element[]) {
  if (!blocks.length || reducedMotion()) return
  gsap.fromTo(
    blocks,
    { scaleX: 0, transformOrigin: 'left center', autoAlpha: 0.4 },
    { scaleX: 1, autoAlpha: 1, duration: 0.55, ease: EASE, stagger: { each: 0.025, from: 'start' }, clearProps: 'transform,opacity,visibility' },
  )
}

/** Overlay (modal/drawer) enter animations. */
export function overlayIn(backdrop: Element | null, panel: Element | null, from: 'center' | 'right' = 'center') {
  if (reducedMotion()) return
  if (backdrop) gsap.fromTo(backdrop, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2 })
  if (panel) {
    gsap.fromTo(
      panel,
      from === 'right' ? { x: 40, autoAlpha: 0 } : { y: 14, scale: 0.985, autoAlpha: 0 },
      { x: 0, y: 0, scale: 1, autoAlpha: 1, duration: 0.32, ease: EASE, clearProps: 'transform' },
    )
  }
}

export function overlayOut(backdrop: Element | null, panel: Element | null, from: 'center' | 'right', done: () => void) {
  if (reducedMotion()) return done()
  const tl = gsap.timeline({ onComplete: done })
  if (panel) tl.to(panel, from === 'right' ? { x: 40, autoAlpha: 0, duration: 0.2, ease: 'power2.in' } : { y: 8, autoAlpha: 0, duration: 0.16, ease: 'power2.in' }, 0)
  if (backdrop) tl.to(backdrop, { autoAlpha: 0, duration: 0.18 }, 0)
}

/** Subtle press feedback for primary actions. */
export function pressFeedback(el: HTMLElement | null) {
  if (!el || reducedMotion()) return
  gsap.fromTo(el, { scale: 0.97 }, { scale: 1, duration: 0.35, ease: 'back.out(3)', clearProps: 'transform' })
}
