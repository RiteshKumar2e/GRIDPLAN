import { useGSAP } from '@gsap/react'
import { Activity, AlertTriangle, ArrowRight, CalendarClock, ChartGantt, ClipboardList, Drill, Gauge, Banknote, Sigma, Zap } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { staggerIn } from '../animations/motion'
import { Badge, Button, EmptyState, ErrorState, Kpi, LoadingBlock, Panel, PriorityBadge, SolverBadge } from '../components/common/ui'
import { ProductionChart, TariffTimeline, UtilizationChart, PERIOD_COLOR } from '../components/energy/charts'
import { PageHeader } from '../components/layout/PageHeader'
import { SetupNotice } from '../components/common/SetupNotice'
import { GettingStarted } from '../components/common/GettingStarted'
import { useAsync } from '../hooks/useAsync'
import { useNow, usePageMeta } from '../hooks/useUi'
import { api } from '../services/api'
import { useAuth } from '../store/auth'
import { usePlant } from '../store/plant'
import { useToast } from '../store/toast'
import { PERIOD_LABEL, dateLong, dateTime, num, pct, relativeTime, timeOnly } from '../utils/format'

export default function OverviewPage() {
  usePageMeta('Overview', 'Live production, machine and electricity-tariff status for the plant, with the latest optimization results.')
  const { data, error, loading, reload } = useAsync(() => api.overview(), [])
  const { fmtMoney, currency, settings, error: plantError } = usePlant()
  const toast = useToast()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [running, setRunning] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useNow(60_000)

  useGSAP(() => {
    if (data) staggerIn('.kpi', { stagger: 0.06 })
  }, { scope: root, dependencies: [!!data] })

  const runOptimization = useCallback(async () => {
    setRunning(true)
    try {
      const run = await api.optimization.run({})
      if (run.schedule_id) {
        toast.success(`Run #${run.id}: ${run.solver_status}`,
          run.cost_reduction_pct !== null ? `${fmtMoney(run.cost_difference)} (${pct(run.cost_reduction_pct)}) below the energy-agnostic baseline.` : undefined)
      } else {
        toast.error(`Run #${run.id}: ${run.solver_status}`, new Error(run.status_description))
      }
      await reload()
    } catch (e) {
      toast.error('Optimization failed', e)
    } finally {
      setRunning(false)
    }
  }, [fmtMoney, reload, toast])

  if (plantError && !settings) return <SetupNotice error={plantError} />

  const a = data?.active_schedule
  const t = data?.tariff
  const conflicts = a?.conflicts.filter((c) => c.severity === 'error').length ?? 0
  const setup = {
    machines: (data?.machines.total ?? 0) > 0,
    tariff: !!t,
    orders: (data?.orders.total ?? 0) > 0,
    optimize: (data?.recent_runs.length ?? 0) > 0,
  }
  const setupComplete = setup.machines && setup.tariff && setup.orders && setup.optimize
  // A brand-new workspace: show only the checklist, not a wall of empty panels.
  const fresh = !!data && !setup.machines && !setup.orders && !setup.tariff
  const canRun = setup.machines && setup.orders

  return (
    <div ref={root}>
      <PageHeader
        eyebrow={data?.plant_name ?? 'Plant'}
        title="Overview"
        description={data?.horizon ? <>Planning horizon {dateTime(data.horizon.start)} – {dateTime(data.horizon.end)}</> : 'Production, machines and electricity at a glance.'}
        actions={
          <>
            {!fresh && <Button variant="quiet" icon={ChartGantt} onClick={() => navigate('/schedule')}>Open schedule</Button>}
            {!fresh && <Button variant="primary" icon={Sigma} loading={running} onClick={runOptimization} disabled={!canRun}>Run optimization</Button>}
          </>
        }
      />

      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {loading && !data ? <div className="panel p-6"><LoadingBlock rows={8} /></div> : null}

      {data && !setupComplete && <div className={fresh ? '' : 'mb-5'}><GettingStarted role={user?.role} done={setup} /></div>}

      {data && !fresh && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi label="Orders" icon={ClipboardList} value={data.orders.total} display={(v) => num(v)}
              hint={<>{data.orders.completed} completed · {data.orders.pending} open</>} />
            <Kpi label="Machines" icon={Drill} value={data.machines.active} display={(v) => `${num(v)} / ${data.machines.total}`}
              hint={data.machines.by_status.maintenance || data.machines.by_status.offline
                ? `${data.machines.by_status.maintenance} maintenance · ${data.machines.by_status.offline} offline` : 'All machines available'} />
            <Kpi label="Utilization" icon={Gauge} value={a?.average_utilization_pct ?? null} display={(v) => pct(v)}
              hint={a ? 'Busy share of available hours' : 'No active schedule'} />
            <Kpi label="Tariff now" icon={Zap} value={t?.current_price ?? null} display={(v) => `${v.toFixed(2)}`}
              hint={t ? (
                <span className="flex flex-wrap items-center gap-1">
                  <span className="inline-block size-2 rounded-[2px]" style={{ background: PERIOD_COLOR[t.current_period] }} />
                  {PERIOD_LABEL[t.current_period]} · {currency}/kWh
                  {t.next_change && <> · {PERIOD_LABEL[t.next_change.period].toLowerCase()} at {timeOnly(t.next_change.at)}</>}
                </span>
              ) : 'No active tariff'} />
            <Kpi label="Energy cost" icon={Banknote} value={a?.total_cost ?? null} display={(v) => fmtMoney(v)}
              hint={a ? `${num(a.total_energy_kwh)} kWh · schedule v${a.version}` : 'Run an optimization'} />
            <Kpi label="Conflicts" icon={AlertTriangle} value={a ? conflicts : null} display={(v) => num(v)} tone={conflicts ? 'bad' : 'good'}
              hint={a ? (conflicts ? 'Active schedule violates constraints' : 'Active schedule is valid') : '—'} />
          </div>

          {!a && canRun && (
            <Panel>
              <EmptyState icon={Sigma} title="No active production schedule"
                action={<Button variant="primary" icon={Sigma} loading={running} onClick={runOptimization}>Run optimization</Button>}>
                Run the CP-SAT optimizer to schedule {data.orders.pending} open orders around the {t?.profile_name ?? 'active'} tariff.
              </EmptyState>
            </Panel>
          )}

          <div className="grid gap-5 xl:grid-cols-3">
            <Panel className="xl:col-span-2" title="Electricity tariff today" id="tariff"
              subtitle={t ? <>{t.profile_name}{!t.valid_today && <span className="text-error"> · not valid today</span>}</> : undefined}
              actions={<Link to="/tariffs" className="text-xs font-medium text-primary-2 hover:underline">Manage tariffs</Link>}>
              {t ? (
                <div className="space-y-5">
                  <TariffTimeline rates={t.rates} currency={currency} currentHour={t.current_hour} height={230} />
                  <TariffFacts rates={t.rates} currency={currency} />
                </div>
              )
                : <EmptyState icon={Zap} title="No active tariff profile" action={<Link to="/tariffs"><Button size="sm">Configure tariffs</Button></Link>} />}
            </Panel>

            <Panel title="Upcoming deadlines" id="deadlines" bodyClass="px-0 py-1"
              actions={<Link to="/orders" className="text-xs font-medium text-primary-2 hover:underline">All orders</Link>}>
              {data.upcoming_deadlines.length === 0 ? (
                <EmptyState icon={CalendarClock} title="No open orders">New orders appear here with their delivery status.</EmptyState>
              ) : (
                <ul className="divide-y divide-line/70">
                  {data.upcoming_deadlines.map((d) => (
                    <li key={d.order_id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-sm font-medium text-ink">
                          <span className="num">{d.code}</span>
                          <PriorityBadge priority={d.priority} />
                        </p>
                        <p className="truncate text-xs text-ink-2">{d.product_name} · due {dateTime(d.deadline)}</p>
                      </div>
                      {d.risk === 'on_track' ? (
                        <Badge tone="success">{d.slack_hours !== null ? `${num(d.slack_hours, 1)} h slack` : 'on track'}</Badge>
                      ) : d.risk === 'late' ? <Badge tone="error">late</Badge> : <Badge tone="warning">unscheduled</Badge>}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          {a && (
            <div className="grid gap-5 xl:grid-cols-2">
              <Panel title="Production performance" id="production" subtitle={`Units planned to finish vs. units due per day · schedule v${a.version}`}>
                <ProductionChart data={a.daily} />
              </Panel>
              <Panel title="Machine utilization" id="utilization" subtitle="Busy hours as a share of available hours in the horizon">
                <UtilizationChart data={a.machine_utilization} />
              </Panel>
            </div>
          )}

          {a && conflicts > 0 && (
            <Panel title="Scheduling conflicts" id="conflicts" subtitle="Constraint violations in the active schedule under current plant data">
              <ul className="space-y-1.5 text-sm">
                {a.conflicts.slice(0, 8).map((c, i) => (
                  <li key={i} className="flex gap-2 text-ink"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-error" aria-hidden />{c.message}</li>
                ))}
              </ul>
              <div className="mt-3 flex gap-2">
                <Link to="/schedule"><Button size="sm" icon={ChartGantt}>Inspect in Gantt</Button></Link>
                <Link to="/rescheduling"><Button size="sm" variant="quiet" icon={ArrowRight}>Reschedule</Button></Link>
              </div>
            </Panel>
          )}

          <div className="grid gap-5 xl:grid-cols-5">
            <Panel className="xl:col-span-3" title="Recent optimization runs" id="runs" bodyClass="overflow-x-auto"
              actions={<Link to="/workspace/optimization" className="text-xs font-medium text-primary-2 hover:underline">Run history</Link>}>
              {data.recent_runs.length === 0 ? (
                <EmptyState icon={Sigma} title="No optimization runs yet">Results appear here after the first run.</EmptyState>
              ) : (
                <table className="data-table">
                  <thead><tr><th>Run</th><th>Status</th><th className="text-right">Scheduled</th><th className="text-right">Baseline</th><th className="text-right">Optimized</th><th className="text-right">Saving</th></tr></thead>
                  <tbody>
                    {data.recent_runs.map((r) => (
                      <tr key={r.id}>
                        <td className="whitespace-nowrap">
                          <Link to={`/workspace/optimization?run=${r.id}`} className="num font-medium text-primary-2 hover:underline">#{r.id}</Link>
                          <span className="ml-2 text-xs text-ink-2">{r.trigger === 'reschedule' ? 'reschedule · ' : ''}{relativeTime(r.created_at)}</span>
                        </td>
                        <td><SolverBadge status={r.solver_status} short /></td>
                        <td className="num text-right">{r.jobs_scheduled}/{r.jobs_total}</td>
                        <td className="num text-right">{fmtMoney(r.baseline_cost)}</td>
                        <td className="num text-right">{fmtMoney(r.objective_cost)}</td>
                        <td className="num text-right font-medium">{r.cost_reduction_pct !== null ? pct(r.cost_reduction_pct) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Panel>
            <Panel className="xl:col-span-2" title="Latest activity" id="activity" bodyClass="px-0 py-1">
              {data.activity.length === 0 ? (
                <EmptyState icon={Activity} title="No activity yet" />
              ) : (
                <ol className="max-h-80 divide-y divide-line/70 overflow-y-auto">
                  {data.activity.map((e) => (
                    <li key={e.id} className="px-4 py-2.5 sm:px-5">
                      <p className="text-sm text-ink">{e.message}</p>
                      <p className="mt-0.5 text-xs text-ink-2"><span className="capitalize">{e.category}</span> · <time dateTime={e.created_at} title={dateLong(e.created_at)}>{relativeTime(e.created_at)}</time></p>
                    </li>
                  ))}
                </ol>
              )}
            </Panel>
          </div>
        </div>
      )}
    </div>
  )
}

/** Plain-language facts derived from the active hourly tariff. */
function TariffFacts({ rates, currency }: { rates: { hour: number; price_per_kwh: number; period: string }[]; currency: string }) {
  const prices = rates.map((r) => r.price_per_kwh)
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  // Longest contiguous (wrapping) window at the minimum price.
  let best = { start: 0, len: 0 }
  for (let s = 0; s < 24; s++) {
    let len = 0
    while (len < 24 && prices[(s + len) % 24] === min) len++
    if (len > best.len) best = { start: s, len }
  }
  const hh = (h: number) => `${String(h % 24).padStart(2, '0')}:00`
  const peakHours = rates.filter((r) => r.period === 'peak').length
  const facts = [
    { label: 'Cheapest window', value: `${hh(best.start)}–${hh(best.start + best.len)}`, note: `${min.toFixed(2)} ${currency}/kWh` },
    { label: 'Most expensive', value: `${max.toFixed(2)} ${currency}/kWh`, note: `${peakHours} peak hours per day` },
    { label: 'Peak / cheapest', value: `${(max / Math.max(min, 0.0001)).toFixed(2)}×`, note: 'Price spread the optimizer exploits' },
  ]
  return (
    <dl className="grid gap-3 border-t border-line pt-4 sm:grid-cols-3">
      {facts.map((f) => (
        <div key={f.label}>
          <dt className="eyebrow">{f.label}</dt>
          <dd className="num mt-1 text-lg font-semibold text-ink">{f.value}</dd>
          <dd className="text-xs text-ink-2">{f.note}</dd>
        </div>
      ))}
    </dl>
  )
}
