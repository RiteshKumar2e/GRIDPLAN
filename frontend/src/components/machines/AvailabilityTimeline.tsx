import type { Assignment, Machine } from '../../types/api'
import { dateTime, span } from '../../utils/format'
import { Legend } from '../energy/charts'

/**
 * Per-machine availability across the planning horizon: operating hours,
 * maintenance/breakdown windows and work scheduled in the active plan.
 */
export function AvailabilityTimeline({ machines, start, end, assignments }: {
  machines: Machine[]
  start: string
  end: string
  assignments: Assignment[]
}) {
  const t0 = new Date(start).getTime()
  const t1 = new Date(end).getTime()
  const total = t1 - t0
  const pos = (iso: string | number) => {
    const t = typeof iso === 'number' ? iso : new Date(iso).getTime()
    return Math.min(100, Math.max(0, ((t - t0) / total) * 100))
  }
  const days: number[] = []
  for (let d = new Date(start); d.getTime() < t1; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) days.push(d.getTime())

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <div className="min-w-[640px]">
          <div className="relative ml-28 h-6 border-b border-line text-2xs text-ink-2">
            {days.map((d) => (
              <span key={d} className="absolute top-0 border-l border-line pl-1.5" style={{ left: `${pos(d)}%` }}>{new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' })}</span>
            ))}
          </div>
          {machines.map((m) => {
            const off: { a: number; b: number }[] = []
            if (!(m.available_from_hour === 0 && m.available_to_hour === 24)) {
              for (const d of days) {
                off.push({ a: d, b: d + m.available_from_hour * 3600_000 })
                off.push({ a: d + m.available_to_hour * 3600_000, b: d + 24 * 3600_000 })
              }
            }
            const work = assignments.filter((a) => a.machine_id === m.id)
            return (
              <div key={m.id} className="flex items-center border-b border-line/60 py-1.5 last:border-0">
                <div className="w-28 shrink-0 pr-3">
                  <p className="num text-sm font-medium text-ink">{m.code}</p>
                  <p className="truncate text-2xs text-ink-2">{m.status === 'active' ? m.machine_type : m.status}</p>
                </div>
                <div className={`relative h-7 flex-1 rounded-xs border border-line ${m.status === 'active' ? 'bg-success-tint/60' : 'hatch bg-cream'}`}>
                  {off.map((o, i) => (
                    <span key={i} className="absolute inset-y-0 bg-cream" style={{ left: `${pos(o.a)}%`, width: `${pos(o.b) - pos(o.a)}%` }} title="Outside operating hours" />
                  ))}
                  {work.map((a) => (
                    <span key={a.id} className="absolute inset-y-1 rounded-[2px] bg-series-1" style={{ left: `${pos(a.start_time)}%`, width: `${Math.max(0.4, pos(a.end_time) - pos(a.start_time))}%` }}
                      title={`${a.order_code}: ${span(a.start_time, a.end_time)}`} />
                  ))}
                  {m.maintenance_windows.map((w) => (
                    <span key={w.id} className={`absolute inset-y-0 border-x ${w.kind === 'breakdown' ? 'hatch-error border-error/50 bg-error-tint/70' : 'hatch border-ink-3/50 bg-surface/70'}`}
                      style={{ left: `${pos(w.start_time)}%`, width: `${Math.max(0.4, pos(w.end_time) - pos(w.start_time))}%` }}
                      title={`${w.kind === 'breakdown' ? 'Breakdown' : 'Maintenance'}: ${dateTime(w.start_time)} – ${dateTime(w.end_time)}${w.reason ? ` · ${w.reason}` : ''}`} />
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <Legend items={[
        { label: 'Available', color: '#E7F0EA' },
        { label: 'Outside operating hours', color: '#EFE7DB' },
        { label: 'Scheduled work (active plan)', color: '#87364B' },
        { label: 'Planned maintenance', color: '#C9C2BC' },
        { label: 'Breakdown', color: '#E7B9B4' },
      ]} />
    </div>
  )
}
