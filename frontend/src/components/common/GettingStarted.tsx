import { ArrowRight, Check, ClipboardList, Drill, Sigma, Zap, type LucideIcon } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import type { AccountRole } from '../../types/api'
import { Button, Panel } from './ui'

type StepKey = 'machines' | 'tariff' | 'orders' | 'optimize'

interface Step {
  key: StepKey
  icon: LucideIcon
  title: string
  body: string
  to: string
  cta: string
}

const STEPS: Record<StepKey, Step> = {
  machines: {
    key: 'machines', icon: Drill, title: 'Register your machines',
    body: 'Machine type, capacity, auxiliary power draw and daily operating hours. Orders are matched to compatible machines.',
    to: '/machines?new=1', cta: 'Add machine',
  },
  tariff: {
    key: 'tariff', icon: Zap, title: 'Enter your electricity tariff',
    body: 'Hourly prices by period (off-peak, normal, peak) from your supply contract. The optimizer prices every slot with it.',
    to: '/tariffs?new=1', cta: 'Add tariff',
  },
  orders: {
    key: 'orders', icon: ClipboardList, title: 'Create production orders',
    body: 'Quantity, processing time, machine type, power draw, release time and deadline. Add them one by one or import a CSV file.',
    to: '/orders?new=1', cta: 'Add order',
  },
  optimize: {
    key: 'optimize', icon: Sigma, title: 'Generate the schedule',
    body: 'Run the CP-SAT optimizer to place every order in the lowest-cost window that still meets its deadline.',
    to: '/workspace/optimization', cta: 'Open optimizer',
  },
}

const ROLE_PLAN: Record<AccountRole, { lead: string; order: StepKey[] }> = {
  production_manager: {
    lead: 'Start with the production floor: machines first, then the orders they will run.',
    order: ['machines', 'orders', 'tariff', 'optimize'],
  },
  operations_manager: {
    lead: 'Start with energy: your tariff decides when production is cheapest.',
    order: ['tariff', 'machines', 'orders', 'optimize'],
  },
  planner: {
    lead: 'Set up the plant once, then plan orders against it.',
    order: ['machines', 'tariff', 'orders', 'optimize'],
  },
  other: {
    lead: 'Four steps from an empty workspace to a cost-aware production schedule.',
    order: ['machines', 'tariff', 'orders', 'optimize'],
  },
}

/** Setup checklist for a workspace that is not yet ready to schedule, ordered for the user's role. */
export function GettingStarted({ role, done }: { role: AccountRole | undefined; done: Record<StepKey, boolean> }) {
  const navigate = useNavigate()
  const plan = ROLE_PLAN[role ?? 'other'] ?? ROLE_PLAN.other
  const steps = plan.order.map((k) => STEPS[k])
  const completed = steps.filter((s) => done[s.key]).length
  const next = steps.find((s) => !done[s.key] && (s.key !== 'optimize' || (done.machines && done.orders && done.tariff)))
  // Orders need at least one machine of the matching type.
  const blocked = (k: StepKey) => (k === 'orders' && !done.machines) || (k === 'optimize' && !(done.machines && done.orders && done.tariff))

  return (
    <Panel title="Set up your workspace" subtitle={plan.lead}
      actions={<span className="num text-xs text-ink-2">{completed} of {steps.length} complete</span>}>
      <div className="mb-4 h-1 overflow-hidden rounded-full bg-cream" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={completed} aria-label="Setup progress">
        <div className="h-full bg-primary transition-[width] duration-500" style={{ width: `${(completed / steps.length) * 100}%` }} />
      </div>
      <ol className="divide-y divide-line/70">
        {steps.map((s, i) => {
          const isDone = done[s.key]
          const isBlocked = !isDone && blocked(s.key)
          const isNext = next?.key === s.key
          return (
            <li key={s.key} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
              <span aria-hidden className={`flex size-9 shrink-0 items-center justify-center rounded-full border text-sm font-semibold ${
                isDone ? 'border-primary bg-primary text-ivory' : isNext ? 'border-primary text-primary' : 'border-line text-ink-2'}`}>
                {isDone ? <Check className="size-4" /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <s.icon className="size-4 text-ink-2" aria-hidden />{s.title}
                  {isDone && <span className="sr-only">(complete)</span>}
                </p>
                <p className="mt-0.5 text-sm text-ink-2">{s.body}</p>
                {isBlocked && <p className="mt-1 text-xs text-ink-2">{s.key === 'orders' ? 'Add a machine first.' : 'Needs machines, a tariff and at least one order.'}</p>}
              </div>
              <div className="shrink-0 sm:pl-3">
                {isDone ? (
                  <Link to={s.to.replace('?new=1', '')} className="inline-flex items-center gap-1 text-sm font-medium text-primary-2 hover:underline">
                    Manage <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                ) : isBlocked ? (
                  <Button size="sm" disabled>{s.cta}</Button>
                ) : (
                  <Button size="sm" variant={isNext ? 'primary' : 'secondary'} icon={isNext ? s.icon : undefined} onClick={() => navigate(s.to)}>{s.cta}</Button>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </Panel>
  )
}
