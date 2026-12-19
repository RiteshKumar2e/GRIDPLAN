import { FlaskConical, Play, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Checkbox, FormError, SelectField, TextField } from '../components/common/Field'
import { ConfirmDialog } from '../components/common/Overlay'
import { Badge, Button, Callout, EmptyState, ErrorState, IconButton, LoadingBlock, Panel, SolverBadge } from '../components/common/ui'
import { CostByPeriodChart } from '../components/energy/charts'
import { PageHeader } from '../components/layout/PageHeader'
import { useAsync } from '../hooks/useAsync'
import { usePageMeta } from '../hooks/useUi'
import { api } from '../services/api'
import { ApiError, errorMessage } from '../services/http'
import { usePlant } from '../store/plant'
import { useToast } from '../store/toast'
import type { Kpis, Scenario, ScenarioModifications } from '../types/api'
import { addHours, dateTime, inputToIso, num, pct, relativeTime, toLocalInput } from '../utils/format'

type Mods = Omit<ScenarioModifications, 'urgent_order' | 'max_power_kw'>
const EMPTY: Mods = {
  peak_price_change_pct: 0, offpeak_price_change_pct: 0, unavailable_machine_ids: [], deadline_shift_hours: 0,
  deadline_shift_order_ids: [], capacity_change_pct: 0, capacity_machine_ids: [],
}

export default function ScenariosPage() {
  usePageMeta('Scenario simulator', 'Ask what-if questions about tariffs, machine outages, urgent orders and deadlines without changing the production plan.')
  const toast = useToast()
  const { fmtMoney, currency, settings } = usePlant()
  const presets = useAsync(() => api.scenarios.presets(), [])
  const list = useAsync(() => api.scenarios.list(), [])
  const machines = useAsync(() => api.machines.list(), [])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const current = list.data?.find((s) => s.id === (selectedId ?? list.data?.[0]?.id)) ?? null

  const [preset, setPreset] = useState('custom')
  const [name, setName] = useState('')
  const [mods, setMods] = useState<Mods>(EMPTY)
  const [maxPower, setMaxPower] = useState('')
  const [urgent, setUrgent] = useState(false)
  const [urg, setUrg] = useState({ quantity: '300', processing_minutes: '240', machine_type: '', power_kw: '80', deadline_h: '24' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<{ message: string; lines?: string[] } | null>(null)
  const [del, setDel] = useState<Scenario | null>(null)
  const [deleting, setDeleting] = useState(false)

  const types = useMemo(() => [...new Set((machines.data ?? []).map((m) => m.machine_type))].sort(), [machines.data])
  useEffect(() => { if (types[0]) setUrg((u) => ({ ...u, machine_type: u.machine_type || types[0] })) }, [types])

  const choosePreset = (key: string) => {
    setPreset(key)
    const p = presets.data?.find((x) => x.key === key)
    setMods({ ...EMPTY, ...(p?.modifications ?? {}) } as Mods)
    setUrgent(key === 'urgent_order')
    setMaxPower('')
    setName(p ? p.name : '')
    setErr(null)
  }
  const num0 = (k: keyof Mods) => (e: { target: { value: string } }) => setMods((m) => ({ ...m, [k]: e.target.value === '' ? 0 : Number(e.target.value) }))
  const toggleId = (k: 'unavailable_machine_ids' | 'capacity_machine_ids', id: number) =>
    setMods((m) => ({ ...m, [k]: m[k].includes(id) ? m[k].filter((x) => x !== id) : [...m[k], id] }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim() || presets.data?.find((x) => x.key === preset)?.name || 'Custom scenario'
    if (preset === 'machine_down' && mods.unavailable_machine_ids.length === 0) return setErr({ message: 'Choose at least one machine to take offline.' })
    if (urgent && !(Number(urg.quantity) > 0 && Number(urg.processing_minutes) > 0 && Number(urg.deadline_h) > 0)) return setErr({ message: 'Urgent order quantity, duration and deadline must be above 0.' })
    const start = settings ? new Date(Math.max(Date.now(), new Date(settings.horizon_start).getTime())) : new Date()
    start.setMinutes(0, 0, 0)
    setBusy(true)
    setErr(null)
    try {
      const s = await api.scenarios.create({
        name: n.slice(0, 160),
        preset,
        modifications: {
          ...mods,
          max_power_kw: maxPower ? Number(maxPower) : null,
          urgent_order: urgent ? {
            code: 'SIM-URG', product_name: 'Simulated urgent order', quantity: Number(urg.quantity), processing_minutes: Number(urg.processing_minutes),
            machine_type: urg.machine_type, operation: null, power_kw: Number(urg.power_kw), release_time: `${toLocalInput(start)}:00`,
            deadline: inputToIso(toLocalInput(addHours(start, Number(urg.deadline_h)))), priority: 4,
          } : null,
        },
      })
      toast.success('Simulation finished', `${s.name}: ${s.result.simulated.status_description}`)
      await list.reload()
      setSelectedId(s.id)
    } catch (x) {
      setErr({ message: errorMessage(x), lines: x instanceof ApiError ? x.detailLines : undefined })
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!del) return
    setDeleting(true)
    try {
      await api.scenarios.remove(del.id)
      toast.success('Scenario deleted')
      if (selectedId === del.id) setSelectedId(null)
      setDel(null)
      await list.reload()
    } catch (x) {
      toast.error('Could not delete scenario', errorMessage(x))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Optimize"
        title="Scenario simulator"
        description="Test a change before it happens. Each scenario solves the current plan and a modified copy in memory; nothing in production data changes."
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Panel title="New scenario">
            <form onSubmit={submit} className="space-y-4" noValidate>
              <div>
                <p className="mb-1.5 text-xs font-medium text-ink">Start from</p>
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Scenario preset">
                  {[...(presets.data ?? []), { key: 'custom', name: 'Custom', description: 'Set every parameter yourself.' }].map((p) => (
                    <button key={p.key} type="button" role="radio" aria-checked={preset === p.key} title={p.description} onClick={() => choosePreset(p.key)}
                      className={`min-h-11 rounded-sm border px-2.5 py-1.5 text-xs font-medium transition-colors sm:min-h-0 ${preset === p.key ? 'border-primary bg-primary text-ivory' : 'border-line-strong bg-surface text-ink-2 hover:bg-cream hover:text-ink'}`}>
                      {p.name}
                    </button>
                  ))}
                </div>
                {presets.error ? <p className="mt-1 text-xs text-error">Presets unavailable: {errorMessage(presets.error)}</p> : null}
              </div>
              <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={160} placeholder="e.g. Summer peak surcharge" />

              <fieldset className="space-y-3">
                <legend className="eyebrow mb-1">Tariff</legend>
                <div className="grid grid-cols-2 gap-3">
                  <TextField label="Peak price change (%)" type="number" min={-90} max={500} value={mods.peak_price_change_pct} onChange={num0('peak_price_change_pct')} />
                  <TextField label="Off-peak change (%)" type="number" min={-90} max={500} value={mods.offpeak_price_change_pct} onChange={num0('offpeak_price_change_pct')} />
                </div>
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="eyebrow mb-1">Machines offline for the whole horizon</legend>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                  {(machines.data ?? []).map((m) => (
                    <Checkbox key={m.id} label={m.code} checked={mods.unavailable_machine_ids.includes(m.id)} onChange={() => toggleId('unavailable_machine_ids', m.id)} />
                  ))}
                </div>
              </fieldset>

              <fieldset className="space-y-3">
                <legend className="eyebrow mb-1">Orders and capacity</legend>
                <div className="grid grid-cols-2 gap-3">
                  <TextField label="Shift deadlines (h)" type="number" min={-168} max={168} value={mods.deadline_shift_hours} onChange={num0('deadline_shift_hours')} hint="Negative = earlier" />
                  <TextField label="Capacity change (%)" type="number" min={-90} max={500} value={mods.capacity_change_pct} onChange={num0('capacity_change_pct')} hint="All machines" />
                  <TextField label="Max power (kW)" type="number" min={1} value={maxPower} onChange={(e) => setMaxPower(e.target.value)} placeholder="Plant setting" />
                </div>
                <Checkbox label="Add an urgent order" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />
                {urgent && (
                  <div className="grid grid-cols-2 gap-3 rounded-sm border border-line bg-ivory p-3">
                    <SelectField label="Machine type" value={urg.machine_type} onChange={(e) => setUrg({ ...urg, machine_type: e.target.value })}>
                      {types.map((t) => <option key={t}>{t}</option>)}
                    </SelectField>
                    <TextField label="Quantity" type="number" min={1} value={urg.quantity} onChange={(e) => setUrg({ ...urg, quantity: e.target.value })} />
                    <TextField label="Duration (min)" type="number" min={1} value={urg.processing_minutes} onChange={(e) => setUrg({ ...urg, processing_minutes: e.target.value })} />
                    <TextField label="Power (kW)" type="number" min={0} value={urg.power_kw} onChange={(e) => setUrg({ ...urg, power_kw: e.target.value })} />
                    <TextField label="Due in (h)" type="number" min={1} value={urg.deadline_h} onChange={(e) => setUrg({ ...urg, deadline_h: e.target.value })} className="col-span-2" />
                  </div>
                )}
              </fieldset>

              <FormError message={err?.message} lines={err?.lines} />
              <Button type="submit" variant="primary" icon={Play} loading={busy} className="w-full">
                {busy ? 'Solving reference and scenario…' : 'Run simulation'}
              </Button>
            </form>
          </Panel>
        </div>

        <div className="min-w-0 space-y-5">
          {list.error ? <ErrorState error={list.error} onRetry={list.reload} />
            : list.loading && !list.data ? <Panel><LoadingBlock rows={6} /></Panel>
            : current ? <ScenarioResult s={current} fmtMoney={fmtMoney} currency={currency} />
            : (
              <Panel>
                <EmptyState icon={FlaskConical} title="No simulations yet">
                  Pick a preset such as <strong>Peak price +20%</strong> and run it to see how cost, deadlines and utilization would change.
                </EmptyState>
              </Panel>
            )}

          {list.data && list.data.length > 0 && (
            <Panel title="Saved simulations" bodyClass="p-0">
              <ul className="divide-y divide-line">
                {list.data.map((s) => {
                  const d = s.result.deltas.total_cost
                  return (
                    <li key={s.id} className={`flex items-center gap-3 px-4 py-2.5 ${s.id === current?.id ? 'bg-primary-wash' : ''}`}>
                      <button className="min-w-0 flex-1 text-left" onClick={() => setSelectedId(s.id)} aria-current={s.id === current?.id ? 'true' : undefined}>
                        <span className="block truncate text-sm font-medium text-ink">{s.name}</span>
                        <span className="text-xs text-ink-2">{relativeTime(s.created_at)} · {d === null || d === undefined ? 'no comparison' : `${d > 0 ? '+' : ''}${fmtMoney(d)} cost`}</span>
                      </button>
                      <SolverBadge status={s.status} short />
                      <IconButton icon={Trash2} label={`Delete ${s.name}`} onClick={() => setDel(s)} />
                    </li>
                  )
                })}
              </ul>
            </Panel>
          )}
        </div>
      </div>

      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={remove} title="Delete simulation?" confirmLabel="Delete" danger loading={deleting}>
        <p>“{del?.name}” will be removed from the history. Production data is not affected.</p>
      </ConfirmDialog>
    </div>
  )
}

const ROWS: { key: keyof Kpis; label: string; fmt: (v: number, money: (v: number) => string) => string; better: 'lower' | 'higher' }[] = [
  { key: 'total_cost', label: 'Energy cost', fmt: (v, m) => m(v), better: 'lower' },
  { key: 'total_energy_kwh', label: 'Energy', fmt: (v) => `${num(v)} kWh`, better: 'lower' },
  { key: 'jobs_scheduled', label: 'Orders scheduled', fmt: (v) => num(v), better: 'higher' },
  { key: 'deadline_compliance_pct', label: 'Deadline compliance', fmt: (v) => pct(v), better: 'higher' },
  { key: 'makespan_hours', label: 'Makespan', fmt: (v) => `${num(v, 1)} h`, better: 'lower' },
  { key: 'peak_load_kw', label: 'Peak load', fmt: (v) => `${num(v, 1)} kW`, better: 'lower' },
  { key: 'average_utilization_pct', label: 'Avg. utilization', fmt: (v) => pct(v), better: 'higher' },
]

function ScenarioResult({ s, fmtMoney, currency }: { s: Scenario; fmtMoney: (v: number | null | undefined, d?: number) => string; currency: string }) {
  const { reference: ref, simulated: sim, deltas, applied, disclaimer } = s.result
  const money = (v: number) => fmtMoney(v)
  return (
    <div className="space-y-5">
      <Panel title={s.name} subtitle={`${dateTime(s.created_at)} · ${s.result.tariff_profile ?? 'no tariff'} · ${num(s.execution_ms / 1000, 1)} s`}
        actions={<Badge tone="info" icon={FlaskConical}>Simulated</Badge>}>
        <Callout tone="info">{disclaimer}</Callout>
        {applied.length > 0 && (
          <div className="mt-4">
            <p className="eyebrow mb-1.5">Changes applied in the simulation</p>
            <ul className="list-disc space-y-0.5 pl-5 text-sm text-ink-2">{applied.map((a) => <li key={a}>{a}</li>)}</ul>
          </div>
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {[{ label: 'Current plan', c: ref }, { label: 'Scenario', c: sim }].map(({ label, c }) => (
            <div key={label} className="rounded-sm border border-line bg-ivory p-3">
              <p className="eyebrow mb-1">{label}</p>
              <SolverBadge status={c.solver_status} />
              <p className="mt-1.5 text-xs text-ink-2">{c.status_description}</p>
            </div>
          ))}
        </div>
      </Panel>

      {ref.kpis && sim.kpis ? (
        <div className="grid gap-5 2xl:grid-cols-2">
          <Panel title="Current plan vs scenario" bodyClass="p-0">
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead><tr><th>Metric</th><th className="text-right">Current</th><th className="text-right">Scenario</th><th className="text-right">Change</th></tr></thead>
                <tbody>
                  {ROWS.map((r) => {
                    const a = Number(ref.kpis![r.key]); const b = Number(sim.kpis![r.key]); const d = deltas[r.key] ?? b - a
                    const good = d === 0 ? null : (d < 0) === (r.better === 'lower')
                    return (
                      <tr key={r.key}>
                        <td>{r.label}</td>
                        <td className="num text-right text-ink-2">{r.fmt(a, money)}</td>
                        <td className="num text-right font-medium">{r.fmt(b, money)}</td>
                        <td className={`num text-right ${good === null ? 'text-ink-2' : good ? 'text-success' : 'text-error'}`}>
                          {d === 0 ? '±0' : `${d > 0 ? '+' : '−'}${r.fmt(Math.abs(d), money)}`}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title="Cost by tariff period">
            <CostByPeriodChart currency={currency} cases={[{ label: 'Current', kpis: ref.kpis }, { label: 'Scenario', kpis: sim.kpis }]} />
          </Panel>
        </div>
      ) : (
        <Callout tone="error" icon={TriangleAlert} title="The scenario has no feasible plan">
          {sim.diagnostics.length ? <ul className="mt-1 list-disc space-y-1 pl-4">{sim.diagnostics.map((d) => <li key={d}>{d}</li>)}</ul> : sim.status_description}
        </Callout>
      )}

      {sim.unscheduled.length > 0 && (
        <Panel title={`Orders the scenario could not fit (${sim.unscheduled.length})`}>
          <ul className="space-y-2 text-sm">
            {sim.unscheduled.map((u) => (
              <li key={u.order_id}><span className="font-medium">{u.order_code}</span><span className="text-ink-2">: {u.reasons.join('; ')}</span></li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  )
}
