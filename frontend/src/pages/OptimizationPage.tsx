import { AlertTriangle, ChartGantt, CircleCheck, Clock3, Gauge, History, Info, Play, Sigma, TrendingDown, Zap } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Checkbox, FormError, SelectField, TextField } from '../components/common/Field'
import { Badge, Button, Callout, EmptyState, ErrorState, Kpi, LoadingBlock, Meta, Panel, SolverBadge } from '../components/common/ui'
import { CostByPeriodChart, LoadProfileChart, buildLoadProfile } from '../components/energy/charts'
import { PageHeader } from '../components/layout/PageHeader'
import { useAsync } from '../hooks/useAsync'
import { usePageMeta } from '../hooks/useUi'
import { api } from '../services/api'
import { ApiError, errorMessage } from '../services/http'
import { usePlant } from '../store/plant'
import { useToast } from '../store/toast'
import type { OptimizationRun } from '../types/api'
import { dateTime, num, pct, relativeTime } from '../utils/format'

const MODEL_FACTS = [
  'Each order is placed on exactly one compatible machine, or reported as unscheduled with a reason.',
  'Starts respect release times, operating hours, maintenance windows and predecessor orders.',
  'Orders on the same machine never overlap; duration follows processing time and machine capacity.',
  'Total site load stays under the maximum power limit in every time slot.',
  'Objective: minimise Σ power × price × time over every slot each order runs in.',
]

export default function OptimizationPage() {
  usePageMeta('Optimization', 'Run the CP-SAT energy-cost optimizer and compare the result with an energy-agnostic baseline schedule.')
  const toast = useToast()
  const { settings, fmtMoney, currency } = usePlant()
  const [params, setParams] = useSearchParams()
  const runs = useAsync(() => api.optimization.list(25), [])
  const tariffs = useAsync(() => api.tariffs.list(), [])
  const requested = params.get('run') ? Number(params.get('run')) : null
  const runId = requested ?? runs.data?.[0]?.id ?? null
  const run = useAsync(() => (runId ? api.optimization.get(runId) : Promise.resolve(null)), [runId])

  // ---- run form
  const [tariffId, setTariffId] = useState('')
  const [timeLimit, setTimeLimit] = useState('')
  const [maxPower, setMaxPower] = useState('')
  const [allowPartial, setAllowPartial] = useState(true)
  const [respectLocked, setRespectLocked] = useState(true)
  const [activate, setActivate] = useState(true)
  const [running, setRunning] = useState(false)
  const [formErr, setFormErr] = useState<{ message: string; lines?: string[] } | null>(null)
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({})

  useEffect(() => {
    if (settings) {
      setTimeLimit((v) => v || String(settings.solver_time_limit_s))
      setMaxPower((v) => v || (settings.max_power_kw ? String(settings.max_power_kw) : ''))
    }
  }, [settings])
  useEffect(() => {
    const active = tariffs.data?.find((t) => t.is_active)
    if (active) setTariffId((v) => v || String(active.id))
  }, [tariffs.data])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    const tl = Number(timeLimit)
    if (!Number.isFinite(tl) || tl < 1 || tl > 120) errs.timeLimit = 'Between 1 and 120 seconds'
    const mp = maxPower.trim() === '' ? null : Number(maxPower)
    if (mp !== null && (!Number.isFinite(mp) || mp <= 0)) errs.maxPower = 'Must be greater than 0, or leave empty for no limit'
    setFieldErr(errs)
    if (Object.keys(errs).length) return
    setRunning(true)
    setFormErr(null)
    try {
      const r = await api.optimization.run({
        tariff_profile_id: tariffId ? Number(tariffId) : null,
        time_limit_s: tl,
        max_power_kw: mp,
        allow_partial: allowPartial,
        respect_locked: respectLocked,
        activate,
      })
      const ok = r.solver_status === 'optimal' || r.solver_status === 'feasible'
      if (ok) toast.success(`Run #${r.id}: ${r.solver_status === 'optimal' ? 'optimal' : 'feasible'} schedule`, r.cost_reduction_pct !== null ? `${pct(r.cost_reduction_pct)} cheaper than the baseline` : undefined)
      else toast.error(`Run #${r.id}: no schedule`, r.status_description)
      setParams({ run: String(r.id) })
      await runs.reload()
    } catch (err) {
      setFormErr({ message: errorMessage(err), lines: err instanceof ApiError ? err.detailLines : undefined })
    } finally {
      setRunning(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Optimize"
        title="Optimization"
        description="Solve a constraint model with Google OR-Tools CP-SAT that moves energy-intensive work into cheaper tariff periods without breaking deadlines or machine limits."
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Panel title="Run optimizer" subtitle="Uses the current orders, machines and plant settings">
            <form onSubmit={submit} className="space-y-4" noValidate>
              <SelectField label="Tariff profile" value={tariffId} onChange={(e) => setTariffId(e.target.value)} hint="Defaults to the active profile">
                {(tariffs.data ?? []).map((t) => (
                  <option key={t.id} value={t.id}>{t.name}{t.is_active ? ' (active)' : ''}</option>
                ))}
              </SelectField>
              <div className="grid grid-cols-2 gap-3">
                <TextField label="Time limit (s)" type="number" min={1} max={120} step={1} value={timeLimit}
                  onChange={(e) => setTimeLimit(e.target.value)} error={fieldErr.timeLimit} required />
                <TextField label="Max power (kW)" type="number" min={1} step={1} value={maxPower} placeholder="No limit"
                  onChange={(e) => setMaxPower(e.target.value)} error={fieldErr.maxPower} />
              </div>
              <div className="space-y-2.5">
                <Checkbox label="Allow partial schedule" hint="Leave orders unscheduled with a reason instead of failing the whole run." checked={allowPartial} onChange={(e) => setAllowPartial(e.target.checked)} />
                <Checkbox label="Keep locked assignments" hint="Locked blocks in the active schedule stay where they are." checked={respectLocked} onChange={(e) => setRespectLocked(e.target.checked)} />
                <Checkbox label="Activate result" hint="Make the new schedule the active plan if a solution is found." checked={activate} onChange={(e) => setActivate(e.target.checked)} />
              </div>
              <FormError message={formErr?.message} lines={formErr?.lines} />
              <Button type="submit" variant="primary" icon={Play} loading={running} className="w-full">
                {running ? `Solving… up to ${timeLimit || '—'} s` : 'Run optimization'}
              </Button>
            </form>
          </Panel>

          <Panel title="What the model enforces">
            <ul className="space-y-2 text-sm text-ink-2">
              {MODEL_FACTS.map((f) => (
                <li key={f} className="flex gap-2"><CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />{f}</li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink-2">
              The baseline is a second CP-SAT solve over the same orders and constraints that ignores prices and finishes work as early as possible.
            </p>
          </Panel>
        </div>

        <div className="min-w-0 space-y-5">
          {runs.error ? <ErrorState error={runs.error} onRetry={runs.reload} /> : null}
          {run.loading && !run.data ? (
            <Panel><LoadingBlock label="Loading run" rows={6} /></Panel>
          ) : run.error ? (
            <ErrorState error={run.error} onRetry={run.reload} title="Could not load this run" />
          ) : run.data ? (
            <RunResultView run={run.data} fmtMoney={fmtMoney} currency={currency} />
          ) : (
            <Panel>
              <EmptyState icon={Sigma} title="No optimization runs yet">
                Choose a tariff and press <strong>Run optimization</strong>. The first solve takes a few seconds.
              </EmptyState>
            </Panel>
          )}

          <Panel title="Run history" subtitle="Most recent first" bodyClass="p-0">
            {runs.data && runs.data.length ? (
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Run</th><th>When</th><th>Status</th><th className="text-right">Cost</th>
                      <th className="text-right">Saving</th><th className="text-right">Orders</th><th className="text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.data.map((r) => (
                      <tr key={r.id} className={r.id === runId ? 'bg-primary-wash' : undefined}>
                        <td>
                          <button className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => setParams({ run: String(r.id) })}
                            aria-current={r.id === runId ? 'true' : undefined}>
                            #{r.id}
                          </button>
                          {r.trigger === 'reschedule' && <span className="ml-1.5 text-xs text-ink-2">reschedule</span>}
                        </td>
                        <td className="whitespace-nowrap text-ink-2" title={dateTime(r.created_at)}>{relativeTime(r.created_at)}</td>
                        <td><SolverBadge status={r.solver_status} short /></td>
                        <td className="num text-right">{fmtMoney(r.objective_cost)}</td>
                        <td className="num text-right">{r.cost_reduction_pct === null ? '—' : pct(r.cost_reduction_pct)}</td>
                        <td className="num text-right">{r.jobs_scheduled}/{r.jobs_total}</td>
                        <td className="num text-right">{num(r.execution_ms / 1000, 1)} s</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : runs.loading ? (
              <LoadingBlock rows={3} />
            ) : (
              <EmptyState icon={History} title="History is empty">Every run, including reschedules, is recorded here.</EmptyState>
            )}
          </Panel>
        </div>
      </div>
    </div>
  )
}

function RunResultView({ run, fmtMoney, currency }: { run: OptimizationRun; fmtMoney: (v: number | null | undefined, d?: number) => string; currency: string }) {
  const r = run.result
  const solved = run.solver_status === 'optimal' || run.solver_status === 'feasible'
  const k = r.kpis
  const bk = r.baseline_kpis
  const cmp = r.comparison
  const sched = useAsync(() => (run.schedule_id ? api.schedules.get(run.schedule_id) : Promise.resolve(null)), [run.schedule_id])
  const base = useAsync(() => (run.baseline_schedule_id ? api.schedules.get(run.baseline_schedule_id) : Promise.resolve(null)), [run.baseline_schedule_id])
  const points = useMemo(() => {
    const slots = sched.data?.kpis.slot_prices
    if (!slots || !sched.data) return null
    return buildLoadProfile(slots, sched.data.assignments, base.data?.assignments)
  }, [sched.data, base.data])

  return (
    <div className="space-y-5">
      <Panel
        title={`Run #${run.id}`}
        subtitle={`${dateTime(run.created_at)} · ${r.tariff_profile ?? 'no tariff'} · ${run.jobs_scheduled} of ${run.jobs_total} orders scheduled`}
        actions={run.schedule_id ? (
          <Link to={`/schedule?id=${run.schedule_id}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
            <ChartGantt className="size-4" aria-hidden />Open schedule
          </Link>
        ) : null}
      >
        <div className="flex flex-wrap items-center gap-2">
          <SolverBadge status={run.solver_status} />
          {run.result.event && <Badge tone="info">{run.result.event}</Badge>}
          <span className="text-sm text-ink-2">{r.status_description}</span>
        </div>
        <dl className="mt-4 grid gap-x-8 sm:grid-cols-2">
          <Meta label="Solver time">{num(r.solver_ms / 1000, 2)} s</Meta>
          <Meta label="Optimality gap">{run.solver_status === 'optimal' ? '0 % (proven)' : r.optimality_gap_pct === null ? '—' : `≤ ${pct(r.optimality_gap_pct, 2)}`}</Meta>
          <Meta label="Baseline solve">{r.baseline_status ? `${r.baseline_status} · ${num((r.baseline_ms ?? 0) / 1000, 2)} s` : '—'}</Meta>
          <Meta label="Time slot">{r.slot_minutes} min</Meta>
          <Meta label="Power limit">{r.max_power_kw ? `${num(r.max_power_kw)} kW` : 'None'}</Meta>
          <Meta label="Horizon">{dateTime(r.horizon_start)} – {dateTime(r.horizon_end)}</Meta>
        </dl>
        {run.solver_status === 'feasible' && (
          <div className="mt-4">
            <Callout tone="warning" icon={Clock3} title="Feasible, not proven optimal">
              The time limit ended before CP-SAT could prove optimality. The schedule is valid; a longer limit may find a cheaper one.
            </Callout>
          </div>
        )}
        {!solved && (
          <div className="mt-4">
            <Callout tone="error" icon={AlertTriangle} title={run.solver_status === 'unknown' ? 'Time limit reached without a solution' : 'No feasible schedule'}>
              {r.diagnostics.length ? (
                <ul className="mt-1 list-disc space-y-1 pl-4">{r.diagnostics.map((d) => <li key={d}>{d}</li>)}</ul>
              ) : 'Relax deadlines, add capacity or enable a partial schedule and try again.'}
            </Callout>
          </div>
        )}
      </Panel>

      {solved && k && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Optimized cost" value={k.total_cost} display={(v) => fmtMoney(v)} icon={Zap} hint={`${num(k.total_energy_kwh)} kWh`} />
            <Kpi label="Baseline cost" value={cmp?.baseline_cost ?? null} display={(v) => fmtMoney(v)} icon={Gauge} hint="Energy-agnostic plan" />
            <Kpi label="Saving" value={cmp?.cost_difference ?? null} display={(v) => fmtMoney(v)} icon={TrendingDown}
              tone={cmp && cmp.cost_difference > 0 ? 'good' : 'default'} hint={cmp?.cost_reduction_pct !== null && cmp ? `${pct(cmp.cost_reduction_pct)} lower` : 'No baseline'} />
            <Kpi label="On time" value={k.deadline_compliance_pct} display={(v) => pct(v)} icon={CircleCheck}
              tone={k.late ? 'warn' : 'good'} hint={`${k.on_time} on time · ${k.late} late`} />
          </div>

          <div className="grid gap-5 2xl:grid-cols-2">
            <Panel title="Cost by tariff period" subtitle="Where the money goes, baseline vs optimized">
              <CostByPeriodChart currency={currency} cases={[{ label: 'Baseline', kpis: bk }, { label: 'Optimized', kpis: k }]} />
            </Panel>
            <Panel title="KPI comparison">
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead><tr><th>Metric</th><th className="text-right">Baseline</th><th className="text-right">Optimized</th></tr></thead>
                  <tbody>
                    {[
                      ['Energy cost', fmtMoney(bk?.total_cost), fmtMoney(k.total_cost)],
                      ['Avg. price per kWh', bk?.average_price_per_kwh ? `${num(bk.average_price_per_kwh, 2)}` : '—', k.average_price_per_kwh ? num(k.average_price_per_kwh, 2) : '—'],
                      ['Peak-period cost share', pct(bk?.peak_period_cost_share_pct), pct(k.peak_period_cost_share_pct)],
                      ['Peak load', `${num(bk?.peak_load_kw, 1)} kW`, `${num(k.peak_load_kw, 1)} kW`],
                      ['Makespan', `${num(bk?.makespan_hours, 1)} h`, `${num(k.makespan_hours, 1)} h`],
                      ['Deadline compliance', pct(bk?.deadline_compliance_pct), pct(k.deadline_compliance_pct)],
                      ['Avg. utilization', pct(bk?.average_utilization_pct), pct(k.average_utilization_pct)],
                    ].map(([m, b, o]) => (
                      <tr key={m}><td>{m}</td><td className="num text-right text-ink-2">{b}</td><td className="num text-right font-medium">{o}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>

          <Panel title="Site load profile" subtitle="Total kW drawn per time slot; peak tariff periods shaded">
            {points ? <LoadProfileChart points={points} maxPowerKw={r.max_power_kw} showBaseline={!!base.data} />
              : sched.error ? <ErrorState error={sched.error} onRetry={sched.reload} />
              : <LoadingBlock rows={4} />}
          </Panel>
        </>
      )}

      {(r.unscheduled.length > 0 || r.preserved.length > 0 || r.tariff_notes.length > 0 || (solved && r.diagnostics.length > 0)) && (
        <Panel title="Notes from the solver">
          <div className="space-y-4">
            {r.unscheduled.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-ink">Unscheduled orders ({r.unscheduled.length})</h3>
                <ul className="divide-y divide-line rounded-sm border border-line">
                  {r.unscheduled.map((u) => (
                    <li key={u.order_id} className="px-3 py-2 text-sm">
                      <span className="font-medium">{u.order_code}</span>
                      <ul className="mt-0.5 list-disc pl-4 text-ink-2">{u.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {r.preserved.length > 0 && (
              <Callout tone="info" icon={Info} title={`${r.preserved.length} assignment(s) kept fixed`}>
                Completed, in-progress or locked work was not moved by this run.
              </Callout>
            )}
            {[...r.tariff_notes, ...(solved ? r.diagnostics : [])].map((n) => (
              <Callout key={n} tone="info" icon={Info}>{n}</Callout>
            ))}
          </div>
        </Panel>
      )}
    </div>
  )
}
