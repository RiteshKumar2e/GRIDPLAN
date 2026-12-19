import { AlertTriangle, CircleCheck, CircleDashed, CircleX, Clock3, Loader2, RefreshCw, type LucideIcon } from 'lucide-react'
import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { countUp, pressFeedback } from '../../animations/motion'
import { errorMessage } from '../../services/http'
import type { OrderStatus, SolverStatus } from '../../types/api'

// ------------------------------------------------------------------ Button
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet'
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-primary text-ivory hover:bg-primary-deep border border-primary-deep/40 shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]',
  secondary: 'bg-surface text-ink border border-line-strong hover:border-ink-3 hover:bg-ivory',
  ghost: 'text-ink-2 hover:text-ink hover:bg-cream/70 border border-transparent',
  danger: 'bg-surface text-error border border-error/40 hover:bg-error-tint',
  quiet: 'text-primary-2 hover:text-primary hover:bg-primary-wash border border-transparent',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: 'sm' | 'md'
  icon?: LucideIcon
  loading?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon: Icon, loading, children, className = '', disabled, onClick, ...rest },
  ref,
) {
  const sz = size === 'sm'
    ? 'h-8 min-h-11 px-2.5 text-xs gap-1.5 md:min-h-0'
    : 'h-9 min-h-11 px-3.5 text-sm gap-2 md:min-h-0'
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      onClick={(e) => {
        if (variant === 'primary') pressFeedback(e.currentTarget)
        onClick?.(e)
      }}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-sm font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${sz} ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : Icon ? <Icon className={size === 'sm' ? 'size-3.5' : 'size-4'} aria-hidden /> : null}
      {children}
    </button>
  )
})

export function IconButton({ icon: Icon, label, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={`inline-flex size-11 items-center justify-center rounded-sm text-ink-2 transition-colors hover:bg-cream hover:text-ink disabled:opacity-40 md:size-8 ${className}`}
      {...rest}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  )
}

// ------------------------------------------------------------------ Panel
export function Panel({ title, subtitle, actions, children, className = '', bodyClass = 'p-4 sm:p-5', id }: {
  title?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClass?: string
  id?: string
}) {
  return (
    <section className={`panel min-w-0 ${className}`} aria-labelledby={title && id ? `${id}-title` : undefined}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="min-w-0">
            {title && <h2 id={id ? `${id}-title` : undefined} className="text-[0.9375rem] font-semibold text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-2">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  )
}

// ------------------------------------------------------------------ Badges
type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info'
const BADGE: Record<BadgeTone, string> = {
  neutral: 'bg-cream text-ink-2 border-line',
  primary: 'bg-primary-tint text-primary border-primary/15',
  success: 'bg-success-tint text-success border-success/20',
  warning: 'bg-warning-tint text-warning-ink border-warning/25',
  error: 'bg-error-tint text-error border-error/20',
  info: 'bg-[#e8f0f7] text-[#1b5d8d] border-[#1f6fa8]/20',
}

export function Badge({ tone = 'neutral', children, icon: Icon, className = '' }: { tone?: BadgeTone; children: ReactNode; icon?: LucideIcon; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-xs border px-1.5 py-0.5 text-2xs font-semibold whitespace-nowrap ${BADGE[tone]} ${className}`}>
      {Icon && <Icon className="size-3" aria-hidden />}
      {children}
    </span>
  )
}

const ORDER_TONE: Record<OrderStatus, BadgeTone> = {
  pending: 'warning', scheduled: 'info', in_progress: 'primary', completed: 'success', cancelled: 'neutral',
}
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={ORDER_TONE[status]}>{status.replace('_', ' ')}</Badge>
}

const SOLVER: Record<string, { tone: BadgeTone; icon: LucideIcon; label: string }> = {
  optimal: { tone: 'success', icon: CircleCheck, label: 'Optimal' },
  feasible: { tone: 'info', icon: CircleDashed, label: 'Feasible · not proven optimal' },
  infeasible: { tone: 'error', icon: CircleX, label: 'Infeasible' },
  unknown: { tone: 'warning', icon: Clock3, label: 'Timeout · no solution' },
  model_invalid: { tone: 'error', icon: CircleX, label: 'Model invalid' },
  trivial: { tone: 'neutral', icon: CircleDashed, label: 'Nothing to schedule' },
  manual: { tone: 'neutral', icon: CircleDashed, label: 'Manual edit' },
}
export function SolverBadge({ status, short }: { status: SolverStatus | string; short?: boolean }) {
  const s = SOLVER[status] ?? { tone: 'neutral' as BadgeTone, icon: CircleDashed, label: status }
  return <Badge tone={s.tone} icon={s.icon}>{short ? s.label.split(' ·')[0] : s.label}</Badge>
}

export function PriorityBadge({ priority }: { priority: number }) {
  const map: Record<number, [BadgeTone, string]> = { 1: ['neutral', 'Low'], 2: ['neutral', 'Medium'], 3: ['warning', 'High'], 4: ['error', 'Critical'] }
  const [tone, label] = map[priority] ?? ['neutral', String(priority)]
  return <Badge tone={tone}>{label}</Badge>
}

// ------------------------------------------------------------------ KPI tile
export function Kpi({ label, value, display, hint, icon: Icon, tone = 'default', className = '' }: {
  label: string
  value?: number | null
  display: (v: number) => string
  hint?: ReactNode
  icon?: LucideIcon
  tone?: 'default' | 'good' | 'warn' | 'bad'
  className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (value === null || value === undefined) return
    countUp(ref.current, value, display)
  }, [value, display])
  const ink = { default: 'text-ink', good: 'text-success', warn: 'text-warning-ink', bad: 'text-error' }[tone]
  return (
    <div className={`kpi panel flex min-w-0 flex-col gap-2 p-4 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="eyebrow truncate">{label}</span>
        {Icon && <Icon className="size-4 shrink-0 text-primary-2/70" aria-hidden />}
      </div>
      <span ref={ref} className={`num text-xl font-semibold leading-tight tracking-tight sm:text-2xl ${ink}`}>
        {value === null || value === undefined ? '—' : display(value)}
      </span>
      {hint && <div className="text-xs text-ink-2">{hint}</div>}
    </div>
  )
}

// ------------------------------------------------------------------ states
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-sm bg-cream ${className}`} aria-hidden />
}

export function LoadingBlock({ label = 'Loading…', rows = 4 }: { label?: string; rows?: number }) {
  return (
    <div role="status" aria-label={label} className="space-y-2.5 py-2">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className={`h-4 ${i % 3 === 2 ? 'w-2/3' : 'w-full'}`} />)}
      <span className="sr-only">{label}</span>
    </div>
  )
}

export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 flex size-11 items-center justify-center rounded-md border border-line bg-ivory">
        <Icon className="size-5 text-primary-2" aria-hidden />
      </div>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {children && <p className="mt-1 max-w-md text-sm text-ink-2">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry, title = 'Could not load data' }: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-md border border-error/25 bg-error-tint/60 p-4 sm:flex-row sm:items-center">
      <AlertTriangle className="size-5 shrink-0 text-error" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-error">{title}</p>
        <p className="text-sm text-ink-2">{errorMessage(error)}</p>
      </div>
      {onRetry && <Button size="sm" icon={RefreshCw} onClick={onRetry}>Retry</Button>}
    </div>
  )
}

export function Callout({ tone = 'info', title, children, icon: Icon }: { tone?: 'info' | 'warning' | 'error' | 'success'; title?: ReactNode; children?: ReactNode; icon?: LucideIcon }) {
  const t = {
    info: 'border-primary-2/20 bg-primary-wash text-ink',
    warning: 'border-warning/30 bg-warning-tint text-ink',
    error: 'border-error/25 bg-error-tint text-ink',
    success: 'border-success/25 bg-success-tint text-ink',
  }[tone]
  const ink = { info: 'text-primary-2', warning: 'text-warning-ink', error: 'text-error', success: 'text-success' }[tone]
  return (
    <div className={`flex gap-3 rounded-md border px-3.5 py-3 text-sm ${t}`}>
      {Icon && <Icon className={`mt-0.5 size-4 shrink-0 ${ink}`} aria-hidden />}
      <div className="min-w-0">
        {title && <p className={`font-semibold ${ink}`}>{title}</p>}
        {children && <div className="text-ink-2 [&_strong]:text-ink">{children}</div>}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ segmented control
export function Segmented<T extends string>({ value, onChange, options, label, size = 'md' }: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
  label: string
  size?: 'sm' | 'md'
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-sm border border-line-strong bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-11 rounded-xs font-medium transition-colors md:min-h-0 ${size === 'sm' ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm'} ${
            value === o.value ? 'bg-primary text-ivory' : 'text-ink-2 hover:bg-cream hover:text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Small key/value row used in detail panels. */
export function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line/70 py-1.5 text-sm last:border-0">
      <dt className="text-ink-2">{label}</dt>
      <dd className="num text-right font-medium text-ink">{children}</dd>
    </div>
  )
}
