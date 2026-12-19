import { gsap } from 'gsap'
import { useEffect, useId, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { reducedMotion } from '../../animations/motion'

interface LogoProps {
  /** horizontal = symbol + wordmark, symbol = mark only */
  variant?: 'horizontal' | 'symbol'
  /** light = for light backgrounds (burgundy), dark = for burgundy backgrounds (ivory) */
  tone?: 'light' | 'dark'
  /** Sidebar collapsed state: wordmark folds away smoothly. */
  collapsed?: boolean
  className?: string
  /** Play the path-drawing entrance on mount. */
  animate?: boolean
  /** Navigate on click (default true). */
  interactive?: boolean
  /** Click target; the workspace Overview by default. */
  to?: string
  /** Accessible label for the link. */
  label?: string
}

const TONES = {
  light: { bar: '#641C32', bar2: '#87364B', grid: '#641C32', gridOpacity: 0.28, text: '#451323' },
  dark: { bar: '#F7F2E9', bar2: '#D9B4BE', grid: '#F7F2E9', gridOpacity: 0.3, text: '#F7F2E9' },
}

/**
 * GRIDPLAN mark: three staggered production bars on a time grid (a schedule),
 * linked by a stepped pathway that ends in a forward chevron (optimization).
 */
export function Logo({ variant = 'horizontal', tone = 'light', collapsed = false, className = '', animate = true, interactive = true, to = '/overview', label = 'GRIDPLAN – go to Overview' }: LogoProps) {
  const root = useRef<SVGSVGElement>(null)
  const word = useRef<SVGGElement>(null)
  const navigate = useNavigate()
  const titleId = useId()
  const t = TONES[tone]
  const horizontal = variant === 'horizontal'

  // Entrance: grid lines draw, bars grow from their start edge, links draw in.
  useEffect(() => {
    const el = root.current
    if (!el || !animate || reducedMotion()) return
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
      tl.fromTo('.gp-grid path', { attr: { 'stroke-dashoffset': 42 } }, { attr: { 'stroke-dashoffset': 0 }, duration: 0.7, stagger: 0.06 })
        .fromTo('.gp-bar', { scaleX: 0, transformOrigin: '0% 50%' }, { scaleX: 1, duration: 0.55, stagger: 0.12 }, 0.25)
        .fromTo('.gp-link', { attr: { 'stroke-dashoffset': 8 } }, { attr: { 'stroke-dashoffset': 0 }, duration: 0.35, stagger: 0.12 }, 0.55)
      if (word.current) tl.fromTo(word.current, { autoAlpha: 0, x: -6 }, { autoAlpha: 1, x: 0, duration: 0.5 }, 0.45)
    }, el)
    return () => ctx.revert()
  }, [animate])

  // Sidebar collapse: fold the wordmark away.
  useEffect(() => {
    if (!word.current || !horizontal) return
    if (reducedMotion()) {
      gsap.set(word.current, { autoAlpha: collapsed ? 0 : 1 })
      return
    }
    gsap.to(word.current, { autoAlpha: collapsed ? 0 : 1, x: collapsed ? -8 : 0, duration: 0.25, ease: 'power2.out' })
  }, [collapsed, horizontal])

  const onEnter = () => {
    if (!root.current || reducedMotion()) return
    gsap.to(root.current.querySelectorAll('.gp-bar'), { x: 2, duration: 0.3, ease: 'power2.out', stagger: 0.05 })
    gsap.to(root.current.querySelectorAll('.gp-grid path'), { attr: { 'stroke-opacity': t.gridOpacity * 1.8 }, duration: 0.3 })
  }
  const onLeave = () => {
    if (!root.current || reducedMotion()) return
    gsap.to(root.current.querySelectorAll('.gp-bar'), { x: 0, duration: 0.4, ease: 'power2.out', stagger: 0.04 })
    gsap.to(root.current.querySelectorAll('.gp-grid path'), { attr: { 'stroke-opacity': t.gridOpacity }, duration: 0.4 })
  }

  const svg = (
    <svg
      ref={root}
      viewBox={horizontal ? '0 0 212 48' : '0 0 48 48'}
      className={className}
      role="img"
      aria-labelledby={titleId}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      <title id={titleId}>GRIDPLAN</title>
      <g className="gp-grid" fill="none" stroke={t.grid} strokeOpacity={t.gridOpacity} strokeWidth="1" strokeDasharray="42">
        <path d="M6 3v42" />
        <path d="M18 3v42" />
        <path d="M30 3v42" />
        <path d="M42 3v42" />
      </g>
      <g stroke={t.bar2} strokeWidth="2" strokeDasharray="8">
        <path className="gp-link" d="M17 35v-8" />
        <path className="gp-link" d="M29 21v-8" />
      </g>
      <rect className="gp-bar" x="6" y="35" width="14" height="6" fill={t.bar2} />
      <rect className="gp-bar" x="14" y="21" width="18" height="6" fill={t.bar} />
      <path className="gp-bar" d="M26 7h14l4 3-4 3H26z" fill={t.bar} />
      {horizontal && (
        <g ref={word}>
          <text x="60" y="32.5" fill={t.text} fontFamily="'IBM Plex Sans','Segoe UI',sans-serif" fontSize="23" letterSpacing="3.2">
            <tspan fontWeight="600">GRID</tspan>
            <tspan fontWeight="400">PLAN</tspan>
          </text>
        </g>
      )}
    </svg>
  )

  if (!interactive) return svg
  return (
    <button
      type="button"
      onClick={() => { navigate(to); if (to === '/') window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' }) }}
      className="group inline-flex items-center rounded-sm focus-visible:outline-offset-4"
      aria-label={label}
    >
      {svg}
    </button>
  )
}
