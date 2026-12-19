import { AlertTriangle, CalendarSync, ChartGantt, ChevronLeft, ChevronRight, History, Power, Search, Sigma } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Checkbox } from '../components/common/Field'
import { Overlay } from '../components/common/Overlay'
import { Badge, Button, Callout, EmptyState, ErrorState, Kpi, LoadingBlock, Panel, Segmented, SolverBadge } from '../components/common/ui'
import { Legend, PERIOD_COLOR } from '../components/energy/charts'
import { PageHeader } from '../components/layout/PageHeader'
import { AssignmentPanel, MoveResult } from '../components/scheduling/AssignmentPanel'
import { GanttChart } from '../components/scheduling/GanttChart'
import { useAsync } from '../hooks/useAsync'
import { useMediaQuery, usePageMeta } from '../hooks/useUi'
import { api } from '../services/api'
import { errorMessage } from '../services/http'
import { usePlant } from '../store/plant'
import { useToast } from '../store/toast'
import type { Assignment, MoveValidation, ScheduleDetail, ScheduleKind } from '../types/api'
import { dateTime, num, pct, relativeTime, toLocalInput } from '../utils/format'

const KIND_LABEL: Record<ScheduleKind, string> = { baseline: 'Baseline', optimized: 'Optimized', rescheduled: 'Rescheduled', manual: 'Manual edit' }
const KIND_TONE: Record<ScheduleKind, 'neutral' | 'primary' | 'info' | 'warning'> = { baseline: 'neutral', optimized: 'primary', rescheduled: 'info', manual: 'warning' }

export default function SchedulePage() {
  usePageMeta('Production schedule', 'Interactive Gantt chart of production orders on machines with tariff periods, maintenance windows, deadlines and conflicts.')
  const toast = useToast()
  const { fmtMoney } = usePlant()
  const [params, setParams] = useSearchParams()
  const requested = params.get('id') ? Number(params.get('id')) : null
  const versions = useAsync(() => api.schedules.list(), [])
  const machines = useAsync(() => api.machines.list(), [])
  const scheduleId = requested ?? versions.data?.find((s) => s.is_active)?.id ?? versions.data?.[0]?.id ?? null
  const detail = useAsync(() => (scheduleId ? api.schedules.get(scheduleId) : Promise.resolve(null)), [scheduleId])

  const narrow = useMediaQuery('(max-width: 767px)')
  const [view, setView] = useState<'day' | 'week'>('week')
  const [dayStart, setDayStart] = useState<number | null>(null)
  const [filterType, setFilterType] = useState('')
  const [highlight, setHighlight] = useState('')
  const [showDeadlines, setShowDeadlines] = useState(true)
  const [selected, setSelected] = useState<Assignment | null>(null)
  const [pending, setPending] = useState<{ a: Assignment; machineId: number; start: Date; v?: MoveValidation; err?: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const s = detail.data
  useEffect(() => {
    if (narrow) setView('day')
  }, [narrow])
  useEffect(() => {
    if (s) {
      const d = new Date(s.horizon_start)
      setDayStart(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime())
    }
  }, [s?.horizon_start]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setSelected((cur) => (cur && s ? s.assignments.find((a) => a.id === cur.id) ?? null : null))
  }, [s])

  const types = useMemo(() => [...new Set((machines.data ?? []).map((m) => m.machine_type))].sort(), [machines.data])
  const errors = s?.conflicts.filter((c) => c.severity === 'error') ?? []

  const reloadAll = async (id?: number) => {
    if (id && id !== scheduleId) setParams({ id: String(id) })
    await Promise.all([versions.reload(), id && id !== scheduleId ? Promise.resolve() : detail.reload()])
  }

  const onApplied = async (d: ScheduleDetail) => {
    toast.success(`Schedule v${d.version} saved`, d.notes ?? undefined)
    setSelected(null)
    setPending(null)
    await reloadAll(d.id)
  }

  const onDropMove = async (a: Assignment, machineId: number, start: Date) => {
    setPending({ a, machineId, start })
    try {
      const v = await api.schedules.validateMove(s!.id, a.id, { machine_id: machineId, start_time: `${toLocalInput(start)}:00` })
      setPending({ a, machineId, start, v })
    } catch (e) {
      setPending({ a, machineId, start, err: errorMessage(e) })
    }
  }

  const applyPending = async () => {
    if (!pending?.v?.valid || !s) return
    setBusy(true)
    try {
      await onApplied(await api.schedules.move(s.id, pending.a.id, { machine_id: pending.machineId, start_time: `${toLocalInput(pending.start)}:00` }))
    } catch (e) {
      toast.error('Move rejected', e)
    } finally {
      setBusy(false)
    }
  }

  const activate = async () => {
    if (!s) return
    try {
      await api.schedules.activate(s.id)
      toast.success(`Schedule v${s.version} is now active`)
      await reloadAll()
    } catch (e) {
      toast.error('Activation failed', e)
    }
  }

  const horizonDays = s ? Math.round((new Date(s.horizon_end).getTime() - new Date(s.horizon_start).getTime()) / 86400000) : 0
  const firstDay = s ? new Date(new Date(s.horizon_start).setHours(0, 0, 0, 0)).getTime() : 0
  const dayIdx = dayStart !== null ? Math.round((dayStart - firstDay) / 86400000) : 0

  return (
    <>
      <PageHeader
        eyebrow="Plan"
        title="Production schedule"
        description="Machines as rows, time as columns. Drag a block to move it; every move is validated by the backend before it is saved as a new version."
        actions={
          <>
            {s && !s.is_active && <Button icon={Power} onClick={activate}>Activate this version</Button>}
            <Link to="/rescheduling"><Button icon={CalendarSync}>Reschedule</Button></Link>
            <Link to="/workspace/optimization"><Button variant="primary" icon={Sigma}>Optimize</Button></Link>
          </>
        }
      />

      {(versions.error || detail.error) ? <ErrorState error={versions.error || detail.error} onRetry={() => reloadAll()} /> : null}
      {(versions.loading && !versions.data) || (detail.loading && !detail.data && scheduleId) ? <div className="panel p-6"><LoadingBlock rows={8} /></div> : null}

      {versions.data && versions.data.length === 0 && (
        <Panel>
          <EmptyState icon={ChartGantt} title="No schedules yet" action={<Link to="/workspace/optimization"><Button variant="primary" icon={Sigma}>Run the optimizer</Button></Link>}>
            The first optimization run stores an energy-agnostic baseline and the optimized schedule.
          </EmptyState>
        </Panel>
      )}

      {s && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={KIND_TONE[s.kind]}>{KIND_LABEL[s.kind]}</Badge>
            <span className="text-sm font-medium text-ink">v{s.version} · {s.name}</span>
            {s.is_active ? <Badge tone="success">active</Badge> : <Badge>inactive</Badge>}
            {s.kind !== 'manual' && <SolverBadge status={s.status_label} />}
            {s.notes && <span className="w-full text-xs text-ink-2 sm:w-auto">{s.notes}</span>}
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi label="Energy cost" value={s.kpis.total_cost} display={(v) => fmtMoney(v)} hint={s.kpis.tariff_note ?? 'At current tariff'} />
            <Kpi label="Energy" value={s.kpis.total_energy_kwh} display={(v) => `${num(v)} kWh`} hint={`Peak share ${pct(s.kpis.peak_period_cost_share_pct)} of cost`} />
            <Kpi label="Peak load" value={s.kpis.peak_load_kw} display={(v) => `${num(v)} kW`} hint={s.kpis.max_power_kw ? `Limit ${num(s.kpis.max_power_kw)} kW` : 'No site limit'}
              tone={s.kpis.max_power_kw && s.kpis.peak_load_kw > s.kpis.max_power_kw ? 'bad' : 'default'} />
            <Kpi label="Utilization" value={s.kpis.average_utilization_pct} display={(v) => pct(v)} hint="Of available machine hours" />
            <Kpi label="Deadlines met" value={s.kpis.deadline_compliance_pct} display={(v) => pct(v)} hint={`${s.kpis.on_time} on time · ${s.kpis.late} late`}
              tone={s.kpis.late ? 'bad' : 'good'} />
            <Kpi label="Conflicts" value={errors.length} display={(v) => num(v)} tone={errors.length ? 'bad' : 'good'} hint={errors.length ? 'Highlighted in red' : 'None'} />
          </div>

          <Panel bodyClass="p-3 sm:p-4" id="gantt" title="Gantt chart" subtitle={`${s.assignment_count} blocks · ${s.slot_minutes}-minute slots · ${dateTime(s.horizon_start)} – ${dateTime(s.horizon_end)}`}
            actions={
              <Segmented size="sm" label="Timeline range" value={view} onChange={setView} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Horizon' }]} />
            }>
            <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center">
              {view === 'day' && dayStart !== null && (
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" icon={ChevronLeft} aria-label="Previous day" disabled={dayIdx <= 0} onClick={() => setDayStart(dayStart - 86400000)} />
                  <span className="num min-w-32 text-center text-sm font-medium">
                    {new Date(dayStart).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' })}
                  </span>
                  <Button size="sm" variant="ghost" icon={ChevronRight} aria-label="Next day" disabled={dayIdx >= horizonDays - 1} onClick={() => setDayStart(dayStart + 86400000)} />
                </div>
              )}
              <label className="relative lg:w-64">
                <span className="sr-only">Highlight orders</span>
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
                <input value={highlight} onChange={(e) => setHighlight(e.target.value)} placeholder="Highlight order or product" className="field-input h-11 py-1 pl-8 text-xs lg:h-8" />
              </label>
              <select aria-label="Filter machine type" value={filterType} onChange={(e) => setFilterType(e.target.value)} className="field-input h-11 py-1 text-xs lg:h-8 lg:w-44">
                <option value="">All machine types</option>
                {types.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <div className="lg:ml-auto"><Checkbox label="Deadline markers" checked={showDeadlines} onChange={(e) => setShowDeadlines(e.target.checked)} /></div>
            </div>
            {machines.data && dayStart !== null && (
              <GanttChart schedule={s} machines={machines.data} view={view} dayStart={dayStart} filterType={filterType} highlight={highlight}
                showDeadlines={showDeadlines} selectedId={selected?.id ?? null} onSelect={setSelected} onDropMove={onDropMove} editable />
            )}
            <div className="mt-3">
              <Legend items={[
                { label: 'Order', color: '#87364B' },
                { label: 'Critical order', color: '#451323' },
                { label: 'Preserved work', color: '#C9BFB6' },
                { label: 'Off-peak / normal / peak tariff', color: `linear-gradient(90deg, ${PERIOD_COLOR.offpeak} 33%, ${PERIOD_COLOR.normal} 33% 66%, ${PERIOD_COLOR.peak} 66%)` },
                { label: 'Outside operating hours', color: '#EFE7DB' },
                { label: 'Deadline', color: '#A54141', shape: 'line' },
                { label: 'Now', color: '#47765E', shape: 'line' },
              ]} />
            </div>
          </Panel>

          <div className="grid gap-5 xl:grid-cols-5">
            <Panel className="xl:col-span-3" title="Conflicts" id="conflicts" subtitle="Checked live against current orders, machines, maintenance and power limit">
              {errors.length === 0 ? (
                <p className="flex items-center gap-2 text-sm text-success"><span className="size-2 rounded-full bg-success" />No constraint violations in this version.</p>
              ) : (
                <ul className="space-y-2">
                  {s.conflicts.map((c, i) => (
                    <li key={i} className="flex gap-2 text-sm">
                      <AlertTriangle className={`mt-0.5 size-4 shrink-0 ${c.severity === 'error' ? 'text-error' : 'text-warning'}`} aria-hidden />
                      <button className="text-left text-ink hover:underline" onClick={() => setSelected(s.assignments.find((a) => c.refs.includes(a.id)) ?? null)}>{c.message}</button>
                    </li>
                  ))}
                </ul>
              )}
              {errors.length > 0 && (
                <Callout tone="info" title="Resolve conflicts">Move the highlighted blocks, or <Link to="/rescheduling" className="font-medium text-primary-2 underline">reschedule</Link> to let the optimizer repair the plan.</Callout>
              )}
            </Panel>
            <Panel className="xl:col-span-2" title="Version history" id="versions" bodyClass="p-0" actions={<History className="size-4 text-ink-3" aria-hidden />}>
              <ol className="max-h-96 divide-y divide-line/70 overflow-y-auto">
                {(versions.data ?? []).map((v) => (
                  <li key={v.id}>
                    <button onClick={() => setParams({ id: String(v.id) })}
                      className={`flex w-full items-start justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-ivory ${v.id === s.id ? 'bg-primary-wash' : ''}`}
                      aria-current={v.id === s.id}>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-ink">
                          v{v.version} <Badge tone={KIND_TONE[v.kind]}>{KIND_LABEL[v.kind]}</Badge>{v.is_active && <Badge tone="success">active</Badge>}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-ink-2">{v.name} · {relativeTime(v.created_at)}</span>
                      </span>
                      <span className="num shrink-0 text-sm text-ink">{fmtMoney(v.total_cost)}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </Panel>
          </div>
        </div>
      )}

      <Overlay kind="drawer" size="md" open={!!selected && !!s} onClose={() => setSelected(null)}
        title={selected ? `${selected.order_code} · ${selected.product_name}` : ''} description={selected ? `Schedule v${s?.version}` : undefined}>
        {selected && s && machines.data && (
          <AssignmentPanel schedule={s} assignment={selected} machines={machines.data} onApplied={onApplied} onLockChanged={() => detail.reload()} />
        )}
      </Overlay>

      <Overlay open={!!pending} onClose={() => setPending(null)} title={pending ? `Move ${pending.a.order_code}?` : ''} size="sm"
        description="Dragged blocks snap to the slot grid. The backend checks every constraint before saving."
        footer={<>
          <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
          <Button variant="primary" disabled={!pending?.v?.valid} loading={busy} onClick={applyPending}>Save as new version</Button>
        </>}>
        {pending && !pending.v && !pending.err && <LoadingBlock label="Validating move" rows={3} />}
        {pending?.err && <Callout tone="error" icon={AlertTriangle} title="Move rejected">{pending.err}</Callout>}
        {pending?.v && <MoveResult v={pending.v} currentCost={pending.a.cost} />}
      </Overlay>
    </>
  )
}
