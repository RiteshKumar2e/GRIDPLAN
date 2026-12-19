import { gsap } from 'gsap'
import { ArrowLeft, Eye, EyeOff } from 'lucide-react'
import { forwardRef, useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { reducedMotion } from '../../animations/motion'
import { Logo } from '../common/Logo'
import { ConsentBanner } from '../layout/ConsentBanner'
import { DeveloperCredit } from '../layout/DeveloperCredit'
import { CompareSchedules } from '../landing/ScheduleViz'

/** Password rules shared with the backend: 10–128 characters with at least one letter and one digit. */
export const PASSWORD_MIN = 10
export function passwordProblem(pw: string): string | null {
  if (pw.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters`
  if (pw.length > 128) return 'Use at most 128 characters'
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Include at least one letter and one number'
  return null
}

export function passwordStrength(pw: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  if (!pw) return { score: 0, label: '' }
  let s = 0
  if (pw.length >= PASSWORD_MIN) s++
  if (pw.length >= 14) s++
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++
  if (/\d/.test(pw)) s++
  if (/[^A-Za-z0-9]/.test(pw)) s++
  if (passwordProblem(pw)) s = Math.min(s, 1)
  const score = Math.min(4, Math.max(1, s - 1)) as 1 | 2 | 3 | 4
  return { score, label: ['', 'Weak', 'Fair', 'Good', 'Strong'][score] }
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/** Split authentication layout: form on the left, an illustrative schedule on the right (desktop). */
export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const card = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!card.current || reducedMotion()) return
    gsap.fromTo(card.current, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.5, ease: 'power3.out', clearProps: 'transform' })
  }, [])
  return (
    <div className="grid min-h-dvh bg-ivory lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between gap-4">
          <Logo className="h-7 w-auto" to="/" label="GRIDPLAN home" />
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink">
            <ArrowLeft className="size-4" aria-hidden />Back to homepage
          </Link>
        </div>
        <main id="content" className="flex flex-1 items-center justify-center py-12">
          <div ref={card} className="w-full max-w-[420px]">
            <h1 className="text-[1.9rem] font-semibold leading-tight tracking-[-0.02em] text-ink">{title}</h1>
            {subtitle && <p className="mt-2 leading-relaxed text-ink-2">{subtitle}</p>}
            <div className="mt-8">{children}</div>
            {footer && <div className="mt-8 border-t border-line pt-6 text-sm text-ink-2">{footer}</div>}
          </div>
        </main>
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-2">
          <p>© 2026 GRIDPLAN</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <Link to="/privacy" className="hover:text-ink hover:underline underline-offset-4">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-ink hover:underline underline-offset-4">Terms of Service</Link>
            <DeveloperCredit />
          </div>
        </div>
      </div>
      <aside aria-label="About GRIDPLAN" className="bg-grid-dark relative hidden flex-col justify-center bg-primary-deep px-12 py-16 text-ivory lg:flex xl:px-20">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#D9B4BE]">Energy-aware production scheduling</p>
        <p className="mt-5 max-w-lg text-3xl font-semibold leading-[1.15] tracking-[-0.02em]">
          The same orders and constraints, planned around the electricity price.
        </p>
        <div className="mt-10 max-w-xl rounded-[6px] border border-ivory/15 bg-black/15 p-6">
          <CompareSchedules />
          <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.12em] text-[#D9B4BE]">Illustrative example</p>
        </div>
      </aside>
      <ConsentBanner />
    </div>
  )
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: ReactNode; aside?: ReactNode }

/** Labelled input sized for authentication forms. */
export const AuthField = forwardRef<HTMLInputElement, InputProps>(function AuthField({ label, error, hint, aside, className = '', ...rest }, ref) {
  const id = useId()
  const described = error ? `${id}-e` : hint ? `${id}-h` : undefined
  return (
    <div className={className}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-ink">{label}</label>
        {aside}
      </div>
      <input
        ref={ref}
        id={id}
        aria-invalid={!!error}
        aria-describedby={described}
        className={`h-11 w-full rounded-[4px] border bg-surface px-3.5 text-[15px] text-ink outline-none transition-colors placeholder:text-ink-3 focus:border-primary-2 focus:ring-2 focus:ring-primary-2/15 ${error ? 'border-error' : 'border-line-strong'}`}
        {...rest}
      />
      {error ? <p id={`${id}-e`} role="alert" className="mt-1.5 text-xs text-error">{error}</p>
        : hint ? <div id={`${id}-h`} className="mt-1.5 text-xs text-ink-2">{hint}</div> : null}
    </div>
  )
})

/** Password input with a show/hide toggle. */
export const PasswordField = forwardRef<HTMLInputElement, InputProps>(function PasswordField({ label, error, hint, aside, className = '', ...rest }, ref) {
  const id = useId()
  const [show, setShow] = useState(false)
  const described = error ? `${id}-e` : hint ? `${id}-h` : undefined
  return (
    <div className={className}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-ink">{label}</label>
        {aside}
      </div>
      <div className="relative">
        <input
          ref={ref}
          id={id}
          type={show ? 'text' : 'password'}
          aria-invalid={!!error}
          aria-describedby={described}
          className={`h-11 w-full rounded-[4px] border bg-surface pl-3.5 pr-11 text-[15px] text-ink outline-none transition-colors focus:border-primary-2 focus:ring-2 focus:ring-primary-2/15 ${error ? 'border-error' : 'border-line-strong'}`}
          {...rest}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? 'Hide password' : 'Show password'}
          aria-pressed={show}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-[4px] text-ink-2 hover:text-ink"
        >
          {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
        </button>
      </div>
      {error ? <p id={`${id}-e`} role="alert" className="mt-1.5 text-xs text-error">{error}</p>
        : hint ? <div id={`${id}-h`} className="mt-1.5 text-xs text-ink-2">{hint}</div> : null}
    </div>
  )
})

const STRENGTH_COLOR = ['', '#A54141', '#B77B35', '#87364B', '#47765E']

export function StrengthMeter({ password }: { password: string }) {
  const { score, label } = passwordStrength(password)
  return (
    <div className="mt-2" aria-live="polite">
      <div className="grid grid-cols-4 gap-1" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className="h-1 rounded-full transition-colors" style={{ background: i <= score ? STRENGTH_COLOR[score] : '#E6DDD2' }} />
        ))}
      </div>
      <p className="mt-1.5 text-xs text-ink-2">
        {password ? <>Password strength: <span className="font-medium text-ink">{label}</span>. </> : null}
        At least {PASSWORD_MIN} characters with a letter and a number.
      </p>
    </div>
  )
}

export function AuthAlert({ tone, children }: { tone: 'error' | 'success' | 'info'; children: ReactNode }) {
  const cls = { error: 'border-error/30 bg-error-tint text-error', success: 'border-success/30 bg-success-tint text-success', info: 'border-line bg-surface text-ink' }[tone]
  return <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-[4px] border px-3.5 py-3 text-sm ${cls}`}>{children}</div>
}

export function SubmitButton({ loading, children, loadingText }: { loading: boolean; children: ReactNode; loadingText: string }) {
  return (
    <button
      type="submit"
      disabled={loading}
      aria-busy={loading}
      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[4px] bg-primary text-[15px] font-medium text-ivory transition-colors hover:bg-primary-deep disabled:cursor-not-allowed disabled:opacity-70"
    >
      {loading && <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-ivory/40 border-t-ivory" />}
      {loading ? loadingText : children}
    </button>
  )
}
