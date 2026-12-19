import { ArrowRight, CalendarSync, ChartGantt, Info, Play } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { FormError, SelectField, TextField } from '../components/common/Field'
import { Badge, Button, Callout, EmptyState, ErrorState, Kpi, LoadingBlock, Panel, Segmented, SolverBadge } from '../components/common/ui'
import { PageHeader } from '../components/layout/PageHeader'
import { useAsync } from '../hooks/useAsync'
import { usePageMeta } from '../hooks/useUi'
import { api } from '../services/api'
import { ApiError, errorMessage } from '../services/http'
import { usePlant } from '../store/plant'
import { useToast } from '../store/toast'
import type { RescheduleReason, RescheduleRequest, RescheduleResult, ScheduleChange } from '../types/api'
import { addHours, inputToIso, span, toLocalInput } from '../utils/format'

const EVENTS: { value: RescheduleReason; label: string; help: string }[] = [
  { value: 'machine_unavailable', label: 'Machine breakdown', help: 'A machine is unavailable for a period. Work on it is moved or reassigned.' },
  { value: 'urgent_order', label: 'Urgent order', help: 'A new order arrives and must be fitted into the plan.' },
  { value: 'deadline_change', label: 'Deadline change', help: 'A customer moves a delivery deadline.' },
  { value: 'tariff_change', label: 'Tariff change', help: 'A different tariff profile becomes active.' },
  { value: 'capacity_change', label: 'Capacity change', help: 'A machine runs faster or slower than planned.' },
  { value: 'manual', label: 'Re-plan only', help: 'Re-optimize the remaining work without changing any data.' },
]

const CHANGE_TONE: Record<ScheduleChange['change'], 'neutral' | 'primary' | 'info' | 'warning' | 'error' | 'success'> = {
  preserved: 'neutral', unchanged: 'neutral', moved: 'info', reassigned: 'warning', new: 'success', dropped: 'error',
}

export default function ReschedulingPage() {
  usePageMeta('Rescheduling', 'Re-plan production after a machine breakdown, urgent order, deadline, capacity or tariff change while keeping finished work fixed.')
  const toast = useToast()
  const { fmtMoney, settings } = usePlant()
  const machines = useAsync(() => api.machines.list(), [])
  const orders = useAsync(() => api.orders.list({ sort: 'deadline' }), [])
  const tariffs = useAsync(() => api.tariffs.list(), [])
  const active = useAsync(() => api.schedules.active(), [])

  const base = settings ? new Date(Math.max(Date.now(), new Date(settings.horizon_start).getTime())) : new Date()
  base.setMinutes(0, 0, 0)
  const [reason, setReason] = useState<RescheduleReason>('machine_unavailable')
  const [f, setF] = useState<Record<string, string>>({
    machine_id: '', start_time: toLocalInput(addHours(base, 2)), end_time: toLocalInput(addHours(base, 8)), mreason: 'Unplanned breakdown',
    code: 'URG-' + String(Date.now()).slice(-4), product_name: 'Express batch', quantity: '200', processing_minutes: '180', machine_type: '',
    power_kw: '60', release_time: toLocalInput(base), deadline: toLocalInput(addHours(base, 30)), priority: '4',
    order_id: '', new_deadline: '', capacity: '', tariff_id: '', freeze: '',
  })
  const set = (k: string) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formErr, setFormErr] = useState<{ message: string; lines?: string[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<RescheduleResult | null>(null)

  const types = useMemo(() => [...new Set((machines.data ?? []).map((m) => m.machine_type))].sort(), [machines.data])
  const openOrders = (orders.data ?? []).filter((o) => o.status !== 'completed' && o.status !== 'cancelled')
  const pick = (k: string, fallback?: string) => f[k] || fallback || ''

  const build = (): RescheduleRequest | null => {
    const e: Record<string, string> = {}
    const req: RescheduleRequest = { reason, freeze_until: f.freeze ? inputToIso(f.freeze) : null }
    const need = (k: string, msg: string, v = f[k]) => { if (!v) e[k] = msg }
    if (reason === 'machine_unavailable') {
      const mid = pick('machine_id', String(machines.data?.[0]?.id ?? ''))
      need('machine_id', 'Choose a machine', mid)
      need('start_time', 'Choose a start')
      need('end_time', 'Choose an end')
      if (f.start_time && f.end_time && f.end_time <= f.start_time) e.end_time = 'End must be after start'
      req.machine_unavailable = { machine_id: Number(mid), start_time: inputToIso(f.start_time), end_time: inputToIso(f.end_time), reason: f.mreason || null }
    } else if (reason === 'urgent_order') {
      const mt = pick('machine_type', types[0])
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,31}$/.test(f.code)) e.code = 'Use 2–32 letters, digits, - or _'
      if (f.product_name.trim().length < 2) e.product_name = 'Enter a product name'
      for (const k of ['quantity', 'processing_minutes'] as const) if (!(Number(f[k]) > 0) || !Number.isInteger(Number(f[k]))) e[k] = 'Whole number above 0'
      if (!(Number(f.power_kw) >= 0)) e.power_kw = 'Cannot be negative'
      need('machine_type', 'Choose a machine type', mt)
      if (f.deadline <= f.release_time) e.deadline = 'Deadline must be after release'
      req.urgent_order = {
        code: f.code.trim(), product_name: f.product_name.trim(), quantity: Number(f.quantity), processing_minutes: Number(f.processing_minutes),
        machine_type: mt, operation: null, power_kw: Number(f.power_kw), release_time: inputToIso(f.release_time),
        deadline: inputToIso(f.deadline), priority: Number(f.priority),
      }
    } else if (reason === 'deadline_change') {
      need('order_id', 'Choose an order')
      need('new_deadline', 'Choose the new deadline')
      req.deadline_change = { order_id: Number(f.order_id), deadline: inputToIso(f.new_deadline) }
    } else if (reason === 'capacity_change') {
      const mid = pick('machine_id', String(machines.data?.[0]?.id ?? ''))
      need('machine_id', 'Choose a machine', mid)
      if (!(Number(f.capacity) > 0)) e.capacity = 'Units per hour, above 0'
      req.capacity_change = { machine_id: Number(mid), capacity_per_hour: Number(f.capacity) }
    } else if (reason === 'tariff_change') {
      need('tariff_id', 'Choose a tariff profile')
      req.tariff_change = { tariff_profile_id: Number(f.tariff_id) }
    }
    setErrors(e)
    return Object.keys(e).length ? null : req
  }

  const submit = async (ev: FormEvent) => {
    ev.preventDefault()
    const req = build()
    if (!req) return
    setBusy(true)
    setFormErr(null)
    try {
      const r = await api.rescheduling.run(req)
      setResult(r)
      const ok = r.new_schedule_id !== null
      if (ok) toast.success('Schedule revised', r.event_applied ?? undefined)
      else toast.error('Event saved, but no new schedule was found', r.run.status_description)
      void Promise.all([active.reload(), orders.reload(), machines.reload()])
    } catch (err) {
      setFormErr({ message: errorMessage(err), lines: err instanceof ApiError ? err.detailLines : undefined })
    } finally {
      setBusy(false)
    }
  }

  const loadErr = machines.error || orders.error || tariffs.error
  const help = EVENTS.find((x) => x.value === reason)!.help

  return (
    <div>
      <PageHeader
        eyebrow="Optimize"
        title="Dynamic rescheduling"
        description="Record what changed on the shop floor and re-plan the remaining work. Finished, running and locked work before the freeze time stays fixed."
      />
      {loadErr ? <div className="mb-5"><ErrorState error={loadErr} onRetry={() => { void machines.reload(); void orders.reload(); void tariffs.reload() }} /></div> : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        <Panel title="What happened?" subtitle={active.data ? `Revises active schedule v${active.data.version}` : 'No active schedule: a new plan will be created'}>
          <form onSubmit={submit} className="space-y-4" noValidate>
            <SelectField label="Event" value={reason} onChange={(e) => { setReason(e.target.value as RescheduleReason); setErrors({}) }} hint={help}>
              {EVENTS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
            </SelectField>

            {(reason === 'machine_unavailable' || reason === 'capacity_change') && (
              <SelectField label="Machine" value={pick('machine_id', String(machines.data?.[0]?.id ?? ''))} onChange={set('machine_id')} error={errors.machine_id} required>
                {(machines.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name} ({m.capacity_per_hour}/h)</option>)}
              </SelectField>
            )}
            {reason === 'machine_unavailable' && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField label="Unavailable from" type="datetime-local" value={f.start_time} onChange={set('start_time')} error={errors.start_time} required />
                  <TextField label="Until" type="datetime-local" value={f.end_time} onChange={set('end_time')} error={errors.end_time} required />
                </div>
                <TextField label="Reason" value={f.mreason} onChange={set('mreason')} maxLength={200} />
              </>
            )}
            {reason === 'capacity_change' && (
              <TextField label="New capacity (units per hour)" type="number" min={0.1} step="any" value={f.capacity} onChange={set('capacity')} error={errors.capacity} required />
            )}
            {reason === 'urgent_order' && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField label="Order code" value={f.code} onChange={set('code')} error={errors.code} required />
                  <TextField label="Product" value={f.product_name} onChange={set('product_name')} error={errors.product_name} required />
                  <TextField label="Quantity" type="number" min={1} value={f.quantity} onChange={set('quantity')} error={errors.quantity} required />
                  <TextField label="Processing (min)" type="number" min={1} value={f.processing_minutes} onChange={set('processing_minutes')} error={errors.processing_minutes} required />
                  <SelectField label="Machine type" value={pick('machine_type', types[0])} onChange={set('machine_type')} error={errors.machine_type} required>
                    {types.map((t) => <option key={t} value={t}>{t}</option>)}
                  </SelectField>
                  <TextField label="Power (kW)" type="number" min={0} step="any" value={f.power_kw} onChange={set('power_kw')} error={errors.power_kw} required />
                  <TextField label="Release" type="datetime-local" value={f.release_time} onChange={set('release_time')} required />
                  <TextField label="Deadline" type="datetime-local" value={f.deadline} onChange={set('deadline')} error={errors.deadline} required />
                </div>
                <SelectField label="Priority" value={f.priority} onChange={set('priority')}>
                  <option value="4">Critical</option><option value="3">High</option><option value="2">Medium</option><option value="1">Low</option>
                </SelectField>
              </>
            )}
            {reason === 'deadline_change' && (
              <>
                <SelectField label="Order" value={f.order_id} onChange={(e) => {
                  const o = openOrders.find((x) => String(x.id) === e.target.value)
                  setF((p) => ({ ...p, order_id: e.target.value, new_deadline: o ? o.deadline.slice(0, 16) : '' }))
                }} error={errors.order_id} required>
                  <option value="">Choose an order…</option>
                  {openOrders.map((o) => <option key={o.id} value={o.id}>{o.code} · {o.product_name}</option>)}
                </SelectField>
                <TextField label="New deadline" type="datetime-local" value={f.new_deadline} onChange={set('new_deadline')} error={errors.new_deadline} required />
              </>
            )}
            {reason === 'tariff_change' && (
              <SelectField label="New tariff profile" value={f.tariff_id} onChange={set('tariff_id')} error={errors.tariff_id} required>
                <option value="">Choose a profile…</option>
                {(tariffs.data ?? []).map((t) => <option key={t.id} value={t.id} disabled={t.is_active}>{t.name}{t.is_active ? ' (already active)' : ''}</option>)}
              </SelectField>
            )}

            <TextField label="Freeze until (optional)" type="datetime-local" value={f.freeze} onChange={set('freeze')}
              hint="Work starting before this time is kept as is. Defaults to now." />
            <FormError message={formErr?.message} lines={formErr?.lines} />
            <Button type="submit" variant="primary" icon={busy ? undefined : Play} loading={busy} className="w-full">
              {busy ? 'Applying event and re-planning…' : 'Apply event and reschedule'}
            </Button>
            <p className="text-xs text-ink-2">The event is saved to the plant data first (for example the breakdown becomes a maintenance window), then the remaining work is re-optimized.</p>
          </form>
        </Panel>

        <div className="min-w-0">
          {result ? <ResultView r={result} fmtMoney={fmtMoney} />
            : active.loading ? <Panel><LoadingBlock rows={5} /></Panel>
            : (
              <Panel>
                <EmptyState icon={CalendarSync} title="No event applied in this session">
                  Describe a disruption on the left. GRIDPLAN will show the previous and revised plan side by side and explain every change.
                </EmptyState>
              </Panel>
            )}
        </div>
      </div>
    </div>
  )
}

function ResultView({ r, fmtMoney }: { r: RescheduleResult; fmtMoney: (v: number | null | undefined, d?: number) => string }) {
  const [filter, setFilter] = useState<'changed' | 'all'>('changed')
  const counts = r.changes.reduce<Record<string, number>>((acc, c) => ({ ...acc, [c.change]: (acc[c.change] ?? 0) + 1 }), {})
  const shown = filter === 'all' ? r.changes : r.changes.filter((c) => c.change !== 'unchanged' && c.change !== 'preserved')
  const diff = r.previous_plan_cost_now !== null && r.new_cost !== null ? r.new_cost - r.previous_plan_cost_now : null

  return (
    <div className="space-y-5">
      <Panel
        title="Revised plan"
        subtitle={r.event_applied ?? 'Re-planned remaining work'}
        actions={r.new_schedule_id ? (
          <Link to={`/schedule?id=${r.new_schedule_id}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
            <ChartGantt className="size-4" aria-hidden />Open in Gantt
          </Link>
        ) : null}
      >
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <SolverBadge status={r.run.solver_status} />
          <span className="text-sm text-ink-2">{r.run.status_description}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Previous plan" value={r.previous_plan_cost_now} display={(v) => fmtMoney(v)} hint="Re-priced after the event" />
          <Kpi label="Revised plan" value={r.new_cost} display={(v) => fmtMoney(v)} hint={`Run #${r.run.id}`} />
          <Kpi label="Difference" value={diff} display={(v) => `${v > 0 ? '+' : ''}${fmtMoney(v)}`} tone={diff !== null && diff <= 0 ? 'good' : 'warn'} />
          <Kpi label="Old plan conflicts" value={r.previous_plan_conflicts} display={(v) => String(v)} tone={r.previous_plan_conflicts ? 'bad' : 'good'} hint="Resolved by the revision" />
        </div>
        {r.summary.length > 0 && (
          <ul className="mt-4 space-y-1.5 text-sm text-ink-2">
            {r.summary.map((s) => <li key={s} className="flex gap-2"><Info className="mt-0.5 size-4 shrink-0 text-primary-2" aria-hidden />{s}</li>)}
          </ul>
        )}
        {r.run.result.diagnostics.length > 0 && r.new_schedule_id === null && (
          <div className="mt-4">
            <Callout tone="error" title="Why no plan was found">
              <ul className="list-disc space-y-1 pl-4">{r.run.result.diagnostics.map((d) => <li key={d}>{d}</li>)}</ul>
            </Callout>
          </div>
        )}
      </Panel>

      <Panel
        title="Changes, order by order"
        subtitle={Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(' · ') || 'No orders in the plan'}
        actions={<Segmented size="sm" label="Show" value={filter} onChange={setFilter} options={[{ value: 'changed', label: 'Changed' }, { value: 'all', label: 'All' }]} />}
        bodyClass="p-0"
      >
        {shown.length ? (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>Order</th><th>Change</th><th>Before</th><th aria-hidden /><th>After</th><th className="min-w-64">Why</th></tr></thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.order_id}>
                    <td className="font-medium">{c.order_code}</td>
                    <td><Badge tone={CHANGE_TONE[c.change]}>{c.change}</Badge></td>
                    <td className="whitespace-nowrap text-ink-2">{c.before ? <>{c.before.machine_code} · {span(c.before.start_time, c.before.end_time)}</> : '—'}</td>
                    <td aria-hidden><ArrowRight className="size-3.5 text-ink-3" /></td>
                    <td className="whitespace-nowrap">{c.after ? <>{c.after.machine_code} · {span(c.after.start_time, c.after.end_time)}</> : '—'}</td>
                    <td className="text-ink-2">{c.explanation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={CalendarSync} title="Nothing moved">Every order kept its machine and start time.</EmptyState>
        )}
      </Panel>
    </div>
  )
}
