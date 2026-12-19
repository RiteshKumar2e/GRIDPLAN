import { AlertTriangle, Lock } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ganttBlocksIn } from '../../animations/motion'
import type { Assignment, Machine, Period, ScheduleDetail } from '../../types/api'
import { PERIOD_LABEL, dateTime, span } from '../../utils/format'
import { PERIOD_COLOR } from '../energy/charts'

const LABEL_W = 132
const hhmm = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
const ROW_H = 54
const HOUR = 3600_000

export interface GanttProps {
  schedule: ScheduleDetail
  machines: Machine[]
  view: 'day' | 'week'
  dayStart: number // ms, start of the visible day in day view
  filterType: string
  highlight: string
  showDeadlines: boolean
  selectedId: number | null
  onSelect: (a: Assignment | null) => void
  onDropMove?: (a: Assignment, machineId: number, start: Date) => void
  editable: boolean
}

interface DragState {
  a: Assignment
  pointerId: number
  x0: number
  y0: number
  dxMs: number
  row: number
  moved: boolean
}

export function GanttChart(props: GanttProps) {
  const { schedule, machines, view, dayStart, filterType, highlight, showDeadlines, selectedId, onSelect, onDropMove, editable } = props
  const wrap = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(900)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useLayoutEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(t)
  }, [])

  const hStart = new Date(schedule.horizon_start).getTime()
  const hEnd = new Date(schedule.horizon_end).getTime()
  const winStart = view === 'day' ? dayStart : hStart
  const winEnd = view === 'day' ? dayStart + 24 * HOUR : hEnd
  const hours = (winEnd - winStart) / HOUR
  const pxPerHour = Math.max(view === 'day' ? 44 : 15, (width - LABEL_W) / hours)
  const timelineW = hours * pxPerHour
  const x = (t: number) => ((t - winStart) / HOUR) * pxPerHour
  const slotMs = schedule.slot_minutes * 60_000

  const rows = useMemo(() => machines.filter((m) => !filterType || m.machine_type === filterType), [machines, filterType])
  const rowIndex = useMemo(() => new Map(rows.map((m, i) => [m.id, i])), [rows])
  const conflictRefs = useMemo(() => {
    const s = new Map<number, string[]>()
    for (const c of schedule.conflicts) for (const r of c.refs) s.set(r, [...(s.get(r) ?? []), c.message])
    return s
  }, [schedule.conflicts])
  const needle = highlight.trim().toLowerCase()

  // Tariff period per hour for the header strip and background bands.
  const slots = schedule.kpis.slot_prices ?? []
  const periodBands = useMemo(() => {
    const out: { a: number; b: number; period: Period; price: number }[] = []
    for (const s of slots) {
      const t = new Date(s.t).getTime()
      const last = out[out.length - 1]
      if (last && last.period === s.period && last.b === t && last.price === s.price) last.b = t + slotMs
      else out.push({ a: t, b: t + slotMs, period: s.period, price: s.price })
    }
    return out.filter((b) => b.b > winStart && b.a < winEnd)
  }, [slots, slotMs, winStart, winEnd])

  // Animate blocks when the schedule or view changes.
  useEffect(() => {
    if (!body.current) return
    ganttBlocksIn(Array.from(body.current.querySelectorAll('[data-block]')))
  }, [schedule.id, view, dayStart, filterType])

  // Hour ticks
  const tickEvery = view === 'day' ? 1 : pxPerHour >= 30 ? 3 : 6
  const ticks: number[] = []
  for (let t = Math.ceil(winStart / HOUR) * HOUR; t <= winEnd; t += HOUR) {
    if (new Date(t).getHours() % tickEvery === 0) ticks.push(t)
  }
  const days: number[] = []
  for (let d = new Date(winStart); d.getTime() < winEnd; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    days.push(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime())
  }

  const visible = (a: Assignment) => {
    const s = new Date(a.start_time).getTime()
    const e = new Date(a.end_time).getTime()
    return e > winStart && s < winEnd && rowIndex.has(a.machine_id)
  }

  // ---------------------------------------------------------------- drag & drop
  const onPointerDown = (e: React.PointerEvent, a: Assignment) => {
    if (!editable || a.preserved || e.button !== 0) return
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    setDrag({ a, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, dxMs: 0, row: rowIndex.get(a.machine_id) ?? 0, moved: false })
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return
    const dx = e.clientX - drag.x0
    const dy = e.clientY - drag.y0
    if (!drag.moved && Math.hypot(dx, dy) < 4) return
    const dxMs = Math.round(((dx / pxPerHour) * HOUR) / slotMs) * slotMs
    const top = body.current?.getBoundingClientRect().top ?? 0
    const row = Math.min(rows.length - 1, Math.max(0, Math.floor((e.clientY - top) / ROW_H)))
    setDrag({ ...drag, dxMs, row, moved: true })
  }
  const onPointerUp = (e: React.PointerEvent, a: Assignment) => {
    if (drag && drag.moved && e.pointerId === drag.pointerId) {
      const target = rows[drag.row]
      const start = new Date(new Date(a.start_time).getTime() + drag.dxMs)
      setDrag(null)
      if (target && (drag.dxMs !== 0 || target.id !== a.machine_id)) onDropMove?.(a, target.id, start)
      return
    }
    setDrag(null)
    onSelect(a)
  }

  const selected = schedule.assignments.find((a) => a.id === selectedId) ?? null

  return (
    <div ref={wrap} className="w-full min-w-0">
      <div className="gantt-scroll overflow-x-auto rounded-sm border border-line bg-surface">
        <div style={{ width: LABEL_W + timelineW }} className="relative">
          {/* Header: dates, hours, tariff strip */}
          <div className="sticky top-0 z-20 flex border-b border-line bg-surface">
            <div className="sticky left-0 z-30 flex shrink-0 flex-col justify-end border-r border-line bg-surface px-3 pb-1.5" style={{ width: LABEL_W }}>
              <span className="eyebrow">Machine</span>
            </div>
            <div className="relative" style={{ width: timelineW, height: 58 }}>
              {days.map((d) => (
                <span key={d} className="absolute top-1 truncate border-l border-line-strong pl-1.5 text-xs font-semibold text-ink" style={{ left: Math.max(0, x(d)) }}>
                  {new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' })}
                </span>
              ))}
              {ticks.map((t) => (
                <span key={t} className="num absolute top-6 -translate-x-1/2 text-[10px] text-ink-2" style={{ left: x(t) }}>
                  {String(new Date(t).getHours()).padStart(2, '0')}
                </span>
              ))}
              <div className="absolute inset-x-0 bottom-0 h-3">
                {periodBands.map((b, i) => (
                  <span key={i} className="absolute inset-y-0" style={{ left: x(Math.max(b.a, winStart)), width: x(Math.min(b.b, winEnd)) - x(Math.max(b.a, winStart)), background: PERIOD_COLOR[b.period] }}
                    title={`${PERIOD_LABEL[b.period]} · ${b.price.toFixed(2)}/kWh · ${hhmm(b.a)}–${hhmm(b.b)}`} />
                ))}
              </div>
            </div>
          </div>

          {/* Rows */}
          <div ref={body} className="relative" onPointerMove={onPointerMove}>
            {/* peak shading + grid behind all rows */}
            <div className="pointer-events-none absolute inset-y-0" style={{ left: LABEL_W, width: timelineW }}>
              {periodBands.filter((b) => b.period === 'peak').map((b, i) => (
                <span key={i} className="absolute inset-y-0 bg-primary/[0.045]" style={{ left: x(Math.max(b.a, winStart)), width: x(Math.min(b.b, winEnd)) - x(Math.max(b.a, winStart)) }} />
              ))}
              {ticks.map((t) => <span key={t} className="absolute inset-y-0 border-l border-line/60" style={{ left: x(t) }} />)}
              {days.map((d) => <span key={d} className="absolute inset-y-0 border-l border-line-strong" style={{ left: x(d) }} />)}
              {now > winStart && now < winEnd && (
                <span className="absolute inset-y-0 z-10 border-l-2 border-success" style={{ left: x(now) }} title={`Now · ${new Date(now).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`} />
              )}
              {selected && showDeadlines && new Date(selected.deadline).getTime() <= winEnd && (
                <span className="absolute inset-y-0 z-10 border-l-2 border-dashed border-error" style={{ left: x(new Date(selected.deadline).getTime()) }} />
              )}
            </div>

            {rows.length === 0 && <p className="px-4 py-6 text-sm text-ink-2">No machines match the filter.</p>}

            {rows.map((m) => {
              const offShift = schedule.kpis.off_shift.filter((o) => o.machine_id === m.id)
              const maint = schedule.kpis.maintenance.filter((w) => w.machine_id === m.id)
              const blocks = schedule.assignments.filter((a) => a.machine_id === m.id && visible(a))
              return (
                <div key={m.id} className="relative flex border-b border-line/70" style={{ height: ROW_H }}>
                  <div className="sticky left-0 z-10 flex shrink-0 flex-col justify-center border-r border-line bg-surface px-3" style={{ width: LABEL_W }}>
                    <span className="num text-sm font-medium text-ink">{m.code}</span>
                    <span className="truncate text-2xs text-ink-2">{m.status !== 'active' ? m.status : `${m.machine_type} · ${m.capacity_per_hour}/h`}</span>
                  </div>
                  <div className={`relative ${m.status !== 'active' ? 'hatch' : ''}`} style={{ width: timelineW }}>
                    {offShift.map((o, i) => {
                      const a = Math.max(new Date(o.start_time).getTime(), winStart)
                      const b = Math.min(new Date(o.end_time).getTime(), winEnd)
                      return b > a ? <span key={i} className="absolute inset-y-0 bg-cream/80" style={{ left: x(a), width: x(b) - x(a) }} title="Outside operating hours" /> : null
                    })}
                    {maint.map((w, i) => {
                      const a = Math.max(new Date(w.start_time).getTime(), winStart)
                      const b = Math.min(new Date(w.end_time).getTime(), winEnd)
                      if (b <= a) return null
                      return (
                        <span key={i} className={`absolute inset-y-1 flex items-center overflow-hidden rounded-[2px] border px-1.5 text-[10px] font-medium ${w.kind === 'breakdown' ? 'hatch-error border-error/40 text-error' : 'hatch border-ink-3/40 text-ink-2'}`}
                          style={{ left: x(a), width: x(b) - x(a) }} title={`${w.kind === 'breakdown' ? 'Breakdown' : 'Maintenance'} ${dateTime(w.start_time)} – ${dateTime(w.end_time)}${w.reason ? ` · ${w.reason}` : ''}`}>
                          <span className="truncate bg-surface/80 px-0.5">{w.kind === 'breakdown' ? 'Breakdown' : 'Maintenance'}</span>
                        </span>
                      )
                    })}
                    {showDeadlines && blocks.map((a) => {
                      const d = new Date(a.deadline).getTime()
                      if (d < winStart || d > winEnd) return null
                      return <span key={`dl-${a.id}`} className="absolute bottom-0 z-[5] h-2.5 w-0 border-l-2 border-error/80" style={{ left: x(d) }} title={`${a.order_code} deadline ${dateTime(a.deadline)}`} />
                    })}
                    {blocks.map((a) => {
                      const s = new Date(a.start_time).getTime()
                      const e = new Date(a.end_time).getTime()
                      const left = x(Math.max(s, winStart))
                      const w = Math.max(6, x(Math.min(e, winEnd)) - left)
                      const conflicts = conflictRefs.get(a.id)
                      const dim = needle && !a.order_code.toLowerCase().includes(needle) && !a.product_name.toLowerCase().includes(needle)
                      const isSel = selectedId === a.id
                      const tone = a.preserved ? 'bg-[#C9BFB6] text-ink border-[#B3A89E]' : a.priority >= 4 ? 'bg-primary-deep text-ivory border-primary-deep' : 'bg-primary-2 text-ivory border-primary'
                      return (
                        <button
                          key={a.id}
                          data-block
                          type="button"
                          onPointerDown={(ev) => onPointerDown(ev, a)}
                          onPointerUp={(ev) => onPointerUp(ev, a)}
                          onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), onSelect(a))}
                          className={`absolute top-1.5 bottom-3 z-[6] flex items-center gap-1 overflow-hidden rounded-[3px] border px-1.5 text-left text-[11px] leading-tight shadow-[0_1px_0_rgb(40_35_33/0.15)] transition-[opacity,box-shadow] ${tone} ${
                            conflicts ? 'outline-2 outline-offset-1 outline-error' : ''} ${isSel ? 'ring-2 ring-ink ring-offset-1' : ''} ${dim ? 'opacity-25' : ''} ${
                            editable && !a.preserved ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'} ${drag?.a.id === a.id && drag.moved ? 'opacity-30' : ''}`}
                          style={{ left, width: w, touchAction: editable ? 'none' : undefined }}
                          aria-label={`${a.order_code} ${a.product_name} on ${a.machine_code}, ${span(a.start_time, a.end_time)}${a.locked ? ', locked' : ''}${conflicts ? `, ${conflicts.length} conflict` : ''}`}
                          title={`${a.order_code} · ${a.product_name}\n${span(a.start_time, a.end_time)}\nDeadline ${dateTime(a.deadline)}${conflicts ? `\n⚠ ${conflicts.join('\n⚠ ')}` : ''}`}
                        >
                          {conflicts && <AlertTriangle className="size-3 shrink-0 text-[#ffd9d4]" aria-hidden />}
                          {a.locked && <Lock className="size-3 shrink-0 opacity-80" aria-hidden />}
                          {w > 46 && <span className="num truncate font-semibold">{a.order_code}</span>}
                          {w > 150 && <span className="truncate opacity-80">{a.product_name}</span>}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}

            {/* drag ghost */}
            {drag?.moved && (() => {
              const s = new Date(drag.a.start_time).getTime() + drag.dxMs
              const e = new Date(drag.a.end_time).getTime() + drag.dxMs
              return (
                <div className="pointer-events-none absolute z-30 flex items-center rounded-[3px] border-2 border-dashed border-primary bg-primary-tint/80 px-1.5 text-[11px] font-semibold text-primary"
                  style={{ left: LABEL_W + x(s), width: Math.max(6, x(e) - x(s)), top: drag.row * ROW_H + 6, height: ROW_H - 18 }}>
                  <span className="truncate">{drag.a.order_code} · {new Date(s).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })} · {rows[drag.row]?.code}</span>
                </div>
              )
            })()}
          </div>
        </div>
      </div>
    </div>
  )
}
