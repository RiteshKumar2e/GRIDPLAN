import { useEffect, useRef, type ReactNode } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { chartReveal } from '../../animations/motion'
import type { Kpis, MachineUtilization, Period, TariffRate } from '../../types/api'
import { PERIOD_LABEL, num } from '../../utils/format'

// Validated palette (dataviz validator: all checks pass on #FFFCF7)
export const SERIES = ['#87364B', '#1F6FA8'] as const
export const PERIOD_COLOR: Record<Period, string> = { offpeak: '#D9B4BE', normal: '#B0687C', peak: '#641C32' }
const AXIS = { fontSize: 11, fill: '#6B645F' }
const AXIS_LINE = '#D6CABB'
const GRID = '#EFE7DB'

export function ChartFrame({ children, height = 240, label }: { children: ReactNode; height?: number; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    chartReveal(ref.current)
  }, [])
  return (
    <div ref={ref} role="img" aria-label={label} style={{ height }} className="w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">{children as React.ReactElement}</ResponsiveContainer>
    </div>
  )
}

export function Legend({ items }: { items: { label: string; color: string; shape?: 'square' | 'line' | 'dash' }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          {i.shape === 'line' || i.shape === 'dash' ? (
            <span className="h-0 w-4 border-t-2" style={{ borderColor: i.color, borderStyle: i.shape === 'dash' ? 'dashed' : 'solid' }} aria-hidden />
          ) : (
            <span className="size-2.5 rounded-[2px]" style={{ background: i.color }} aria-hidden />
          )}
          {i.label}
        </li>
      ))}
    </ul>
  )
}

export const periodLegend = (['offpeak', 'normal', 'peak'] as Period[]).map((p) => ({ label: PERIOD_LABEL[p], color: PERIOD_COLOR[p] }))

interface TipRow { label: string; value: string; color?: string }
function TipBox({ title, rows }: { title: string; rows: TipRow[] }) {
  return (
    <div className="rounded-sm border border-line bg-surface px-3 py-2 text-xs shadow-[var(--shadow-raised)]">
      <p className="mb-1 font-semibold text-ink">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center justify-between gap-4 text-ink-2">
          <span className="flex items-center gap-1.5">
            {r.color && <span className="size-2 rounded-[2px]" style={{ background: r.color }} />}
            {r.label}
          </span>
          <span className="num font-medium text-ink">{r.value}</span>
        </p>
      ))}
    </div>
  )
}

// ------------------------------------------------------------------ tariff timeline
export function TariffTimeline({ rates, currency, currentHour, height = 200 }: { rates: TariffRate[]; currency: string; currentHour?: number; height?: number }) {
  const data = rates.map((r) => ({ ...r, label: `${String(r.hour).padStart(2, '0')}:00` }))
  return (
    <div className="space-y-2">
      <ChartFrame height={height} label={`Hourly electricity price, ${currency} per kWh, coloured by tariff period`}>
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -12 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: AXIS_LINE }} interval={2} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={44} />
          <Tooltip
            cursor={{ fill: 'rgb(100 28 50 / 0.06)' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const d = payload[0].payload as TariffRate & { label: string }
              return <TipBox title={`${d.label}–${String((d.hour + 1) % 24).padStart(2, '0')}:00`} rows={[
                { label: PERIOD_LABEL[d.period], value: `${d.price_per_kwh.toFixed(2)} ${currency}/kWh`, color: PERIOD_COLOR[d.period] },
              ]} />
            }}
          />
          <Bar dataKey="price_per_kwh" radius={[3, 3, 0, 0]} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.hour} fill={PERIOD_COLOR[d.period]} stroke={d.hour === currentHour ? '#282321' : undefined} strokeWidth={d.hour === currentHour ? 1.5 : 0} />
            ))}
          </Bar>
        </BarChart>
      </ChartFrame>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Legend items={periodLegend} />
        {currentHour !== undefined && <span className="text-xs text-ink-2">Outlined bar: current hour</span>}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ utilization
export function UtilizationChart({ data, height }: { data: MachineUtilization[]; height?: number }) {
  const rows = data.map((d) => ({ ...d, pct: d.utilization_pct }))
  return (
    <ChartFrame height={height ?? Math.max(160, rows.length * 40)} label="Machine utilization over the planning horizon, percent of available hours">
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 40, bottom: 0, left: 0 }} barCategoryGap={10}>
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" domain={[0, 100]} tick={AXIS} tickLine={false} axisLine={false} unit="%" />
        <YAxis type="category" dataKey="code" tick={{ ...AXIS, fill: '#282321' }} tickLine={false} axisLine={false} width={64} />
        <Tooltip
          cursor={{ fill: 'rgb(100 28 50 / 0.05)' }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null
            const d = payload[0].payload as MachineUtilization
            return <TipBox title={d.code} rows={[
              { label: 'Utilization', value: `${d.utilization_pct.toFixed(1)}%` },
              { label: 'Busy', value: `${num(d.busy_hours, 1)} h` },
              { label: 'Available', value: `${num(d.available_hours, 1)} h` },
            ]} />
          }}
        />
        <Bar dataKey="pct" fill={SERIES[0]} radius={[0, 3, 3, 0]} isAnimationActive={false}
          label={{ position: 'right', fontSize: 11, fill: '#282321', formatter: (v: unknown) => `${Number(v).toFixed(0)}%` }} />
      </BarChart>
    </ChartFrame>
  )
}

// ------------------------------------------------------------------ production performance
export function ProductionChart({ data }: { data: { date: string; planned_units: number; due_units: number }[] }) {
  const rows = data.map((d) => ({ ...d, label: new Date(`${d.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' }) }))
  return (
    <div className="space-y-2">
      <ChartFrame height={220} label="Units planned to finish per day compared with units due per day">
        <BarChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: -8 }} barGap={2} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: AXIS_LINE }} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={48} />
          <Tooltip
            cursor={{ fill: 'rgb(100 28 50 / 0.05)' }}
            content={({ active, payload, label }) => active && payload?.length ? (
              <TipBox title={String(label)} rows={[
                { label: 'Planned to finish', value: `${num(Number(payload[0].payload.planned_units))} units`, color: SERIES[0] },
                { label: 'Due', value: `${num(Number(payload[0].payload.due_units))} units`, color: SERIES[1] },
              ]} />
            ) : null}
          />
          <Bar dataKey="planned_units" fill={SERIES[0]} radius={[3, 3, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="due_units" fill={SERIES[1]} radius={[3, 3, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ChartFrame>
      <Legend items={[{ label: 'Planned to finish', color: SERIES[0] }, { label: 'Due (deadlines)', color: SERIES[1] }]} />
    </div>
  )
}

// ------------------------------------------------------------------ cost by period (stacked)
export function CostByPeriodChart({ cases, currency }: { cases: { label: string; kpis: Kpis | null }[]; currency: string }) {
  const rows = cases.filter((c) => c.kpis?.cost_by_period).map((c) => ({ label: c.label, ...c.kpis!.cost_by_period!, total: c.kpis!.total_cost }))
  const fmt = (v: number) => `${currency} ${num(v)}`
  return (
    <div className="space-y-2">
      <ChartFrame height={Math.max(120, rows.length * 56)} label="Electricity cost split by tariff period for each schedule">
        <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap={12}>
          <CartesianGrid horizontal={false} stroke={GRID} />
          <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v) => num(v)} />
          <YAxis type="category" dataKey="label" tick={{ ...AXIS, fill: '#282321' }} tickLine={false} axisLine={false} width={84} />
          <Tooltip
            cursor={{ fill: 'rgb(100 28 50 / 0.05)' }}
            content={({ active, payload, label }) => active && payload?.length ? (
              <TipBox title={`${label} · ${fmt(Number(payload[0].payload.total))}`} rows={(['offpeak', 'normal', 'peak'] as Period[]).map((p) => ({
                label: PERIOD_LABEL[p], value: fmt(Number(payload[0].payload[p])), color: PERIOD_COLOR[p],
              }))} />
            ) : null}
          />
          {(['offpeak', 'normal', 'peak'] as Period[]).map((p) => (
            <Bar key={p} dataKey={p} stackId="c" fill={PERIOD_COLOR[p]} stroke="#FFFCF7" strokeWidth={2} isAnimationActive={false} />
          ))}
        </BarChart>
      </ChartFrame>
      <Legend items={periodLegend} />
    </div>
  )
}

// ------------------------------------------------------------------ load profile
export interface LoadPoint { t: number; label: string; optimized: number; baseline?: number; period: Period }

export function LoadProfileChart({ points, maxPowerKw, showBaseline = true }: { points: LoadPoint[]; maxPowerKw: number | null; showBaseline?: boolean }) {
  // Merge consecutive peak slots into shaded bands.
  const bands: { x1: number; x2: number }[] = []
  points.forEach((p, i) => {
    if (p.period !== 'peak') return
    const last = bands[bands.length - 1]
    if (last && last.x2 === points[i - 1]?.t) last.x2 = p.t
    else bands.push({ x1: p.t, x2: p.t })
  })
  return (
    <div className="space-y-2">
      <ChartFrame height={240} label="Total site electrical load over time for the optimized and baseline schedules, with peak tariff periods shaded">
        <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          {bands.map((b, i) => <ReferenceArea key={i} x1={b.x1} x2={b.x2} fill="#641C32" fillOpacity={0.07} strokeOpacity={0} ifOverflow="extendDomain" />)}
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tick={AXIS} tickLine={false} axisLine={{ stroke: AXIS_LINE }}
            tickFormatter={(t) => new Date(t).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })} minTickGap={48} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={48} unit=" kW" />
          {maxPowerKw && <ReferenceLine y={maxPowerKw} stroke="#A54141" strokeDasharray="4 3" ifOverflow="extendDomain" />}
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const d = payload[0].payload as LoadPoint
              const rows: TipRow[] = [{ label: 'Optimized', value: `${num(d.optimized, 1)} kW`, color: SERIES[0] }]
              if (showBaseline && d.baseline !== undefined) rows.push({ label: 'Baseline', value: `${num(d.baseline, 1)} kW`, color: SERIES[1] })
              rows.push({ label: 'Tariff', value: PERIOD_LABEL[d.period] })
              return <TipBox title={d.label} rows={rows} />
            }}
          />
          {showBaseline && <Area type="stepAfter" dataKey="baseline" stroke={SERIES[1]} strokeWidth={2} fill={SERIES[1]} fillOpacity={0.06} isAnimationActive={false} />}
          <Area type="stepAfter" dataKey="optimized" stroke={SERIES[0]} strokeWidth={2} fill={SERIES[0]} fillOpacity={0.14} isAnimationActive={false} />
        </AreaChart>
      </ChartFrame>
      <Legend items={[
        { label: 'Optimized load', color: SERIES[0], shape: 'line' },
        ...(showBaseline ? [{ label: 'Baseline load', color: SERIES[1], shape: 'line' as const }] : []),
        ...(maxPowerKw ? [{ label: `Site limit ${num(maxPowerKw)} kW`, color: '#A54141', shape: 'dash' as const }] : []),
        { label: 'Peak tariff period', color: 'rgb(100 28 50 / 0.18)' },
      ]} />
    </div>
  )
}

/** Build a load profile from schedule blocks (each block draws power_kw while running). */
export function buildLoadProfile(
  slots: { t: string; period: Period }[],
  optimized: { start_time: string; end_time: string; power_kw: number }[],
  baseline?: { start_time: string; end_time: string; power_kw: number }[],
): LoadPoint[] {
  const load = (blocks: typeof optimized, ts: number) =>
    blocks.reduce((s, b) => (new Date(b.start_time).getTime() <= ts && ts < new Date(b.end_time).getTime() ? s + b.power_kw : s), 0)
  return slots.map((s) => {
    const ts = new Date(s.t).getTime()
    return {
      t: ts,
      label: new Date(ts).toLocaleString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }),
      optimized: load(optimized, ts),
      baseline: baseline ? load(baseline, ts) : undefined,
      period: s.period,
    }
  })
}
