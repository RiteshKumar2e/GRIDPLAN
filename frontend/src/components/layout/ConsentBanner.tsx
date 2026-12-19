import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { gsap } from 'gsap'
import { reducedMotion } from '../../animations/motion'
import { useConsent } from '../../store/consent'
import { Button } from '../common/ui'

/**
 * Privacy notice / consent banner. GRIDPLAN sets only a strictly necessary sign-in cookie; it stores interface
 * preferences locally. Optional analytics (if configured) load only on opt-in.
 */
export function ConsentBanner() {
  const { choice, setChoice, analyticsAvailable } = useConsent()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (choice === 'unset' && ref.current && !reducedMotion()) {
      gsap.fromTo(ref.current, { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.4, delay: 0.6, ease: 'power3.out' })
    }
  }, [choice])
  if (choice !== 'unset') return null

  return (
    <div
      ref={ref}
      role="region"
      aria-label="Privacy preferences"
      className="no-print fixed z-[65] mx-auto max-w-3xl rounded-md border border-line bg-surface p-4 shadow-[var(--shadow-overlay)]"
      style={{
        bottom: 'max(0.75rem, calc(1.5rem + env(safe-area-inset-bottom)))',
        left: 'max(0.75rem, calc(1rem + env(safe-area-inset-left)))',
        right: 'max(0.75rem, calc(1rem + env(safe-area-inset-right)))',
      }}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <p className="flex-1 text-sm text-ink-2">
          <strong className="font-semibold text-ink">Your privacy.</strong> GRIDPLAN sets one strictly necessary cookie only when you sign in, and keeps interface
          preferences in your browser&rsquo;s local storage
          {analyticsAvailable
            ? ' and can measure page views with cookie-less, aggregate analytics if you allow it.'
            : ' and does not track you.'}{' '}
          <Link to="/privacy" className="font-medium text-primary-2 underline underline-offset-2">Privacy policy</Link>
        </p>
        <div className="flex shrink-0 gap-2">
          {analyticsAvailable ? (
            <>
              <Button size="sm" variant="secondary" onClick={() => setChoice('essential')}>Essential only</Button>
              <Button size="sm" variant="primary" onClick={() => setChoice('analytics')}>Allow analytics</Button>
            </>
          ) : (
            <Button size="sm" variant="primary" onClick={() => setChoice('essential')}>Understood</Button>
          )}
        </div>
      </div>
    </div>
  )
}
