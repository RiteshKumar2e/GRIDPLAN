import { gsap } from 'gsap'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { reducedMotion } from '../../animations/motion'
import {
  BASE_COST, JOBS, MACHINES, MAINTENANCE, OPT_COST, SAVING_PCT, TARIFF, TOTAL_UNITS, inr, ordersOnTime, peakDemand, peakShare,
  type Block, type Period, type RescheduleEvent,
} from './data'
import { useInView } from './primitives'

export const PERIOD_FILL: Record<Period, string> = { offpeak: '#D9B4BE', normal: '#B0687C', peak: '#641C32' }
export const PERIOD_NAME: Record<Period, string> = { offpeak: 'Off-peak', normal: 'Normal', peak: 'Peak' }
const BLOCK = '#87364B'
const GRID = '#E6DDD2'
const INK2 = '#6B645F'
const FONT = "'IBM Plex Sans','Segoe UI',sans-serif"
const MONO = "'IBM Plex Mono',ui-monospace,monospace"

/** Container width in px, kept in sync with layout. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setW(el.clientWidth)
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

/** Contiguous peak windows within one day, as [start, end) hours. */
const PEAKS = TARIFF.reduce<{ s: number; e: number }[]>((acc, t) => {
  if (t.period !== 'peak') return acc
  const last = acc[acc.length - 1]
  if (last && last.e === t.hour) last.e = t.hour + 1
  else acc.push({ s: t.hour, e: t.hour + 1 })
  return acc
}, [])

const hh = (h: number) => `${String(h % 24).padStart(2, '0')}:00`

function Hatch({ id, color = '#87364B' }: { id: string; color?: string }) {
  return (
    <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="6" height="6" fill="#FFFCF7" />
      <line x1="0" y1="0" x2="0" y2="6" stroke={color} strokeOpacity="0.45" strokeWidth="1.5" />
    </pattern>
  )
}

// ================================================================== hero
/**
 * Hero visual: one day on four machines under the demo time-of-day tariff.
 * Plays the shift from an energy-agnostic plan to the optimized plan once on view;
 * the toggle lets the visitor compare both.
 */
export function HeroSchedule() {
  const [box, width] = useWidth<HTMLDivElement>()
  const [mode, setMode] = useState<'base' | 'opt'>('base')
  const svg = useRef<SVGSVGElement>(null)
  const prevX = useRef<Record<string, number>>({})
  const played = useRef(false)

  const narrow = width < 520
  const left = narrow ? 64 : 92
  const right = 10
  const pw = Math.max(0, (width - left - right) / 24)
  const X = (h: number) => left + h * pw
  const curveTop = 30
  const curveH = narrow ? 54 : 70
  const axisY = curveTop + curveH + 18
  const laneTop = axisY + 12
  const laneH = narrow ? 38 : 44
  const height = laneTop + laneH * MACHINES.length + 8
  const maxPrice = 12

  // Animate blocks from their previous x to the new one whenever the mode changes.
  useLayoutEffect(() => {
    const el = svg.current
    if (!el || !width) return
    const blocks = el.querySelectorAll<SVGGElement>('[data-job]')
    blocks.forEach((g) => {
      const id = g.dataset.job!
      const job = JOBS.find((j) => j.id === id)!
      const nx = X(job[mode])
      const ox = prevX.current[id]
      if (ox !== undefined && ox !== nx && !reducedMotion()) {
        gsap.fromTo(g, { x: ox - nx }, { x: 0, duration: 0.9, ease: 'power3.inOut', delay: 0.04 * Number(g.dataset.order) })
      }
      prevX.current[id] = nx
    })
  }, [mode, width]) // eslint-disable-line react-hooks/exhaustive-deps

  // Entrance once visible: draw the tariff curve, grow the blocks, then optimize.
  useInView(box, () => {
    if (played.current) return
    played.current = true
    const el = svg.current
    if (!el || reducedMotion()) {
      setMode('opt')
      return
    }
    const path = el.querySelector<SVGPathElement>('[data-curve]')
    if (path) {
      const len = path.getTotalLength()
      gsap.fromTo(path, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1.2, ease: 'power2.inOut' })
    }
    gsap.fromTo(el.querySelectorAll('[data-job] rect'), { scaleX: 0, transformOrigin: 'left center' },
      { scaleX: 1, duration: 0.6, ease: 'power3.out', stagger: 0.06, delay: 0.3 })
    gsap.delayedCall(1.9, () => setMode('opt'))
  })

  const curve = TARIFF.map((t, i) => `${i === 0 ? 'M' : 'L'}${X(t.hour)},${curveTop + curveH - (t.price / maxPrice) * curveH} H${X(t.hour + 1)}`).join(' ')
  const cost = mode === 'base' ? BASE_COST : OPT_COST

  return (
    <figure className="min-w-0 max-w-full overflow-hidden rounded-[6px] border border-line bg-surface shadow-[0_1px_0_rgb(40_35_33/0.04),0_24px_48px_-28px_rgb(69_19_35/0.28)]">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5 font-mono text-2xs uppercase tracking-[0.12em] text-ink-2 sm:px-5">
        <span>Schedule · 24 h · 4 machines</span>
        <span className="rounded-[3px] border border-line px-1.5 py-0.5 text-[10px]">Illustrative</span>
      </figcaption>
      <div ref={box} className="px-2 pt-3 sm:px-3">
        {width > 0 && (
          <svg ref={svg} className="block max-w-full" width={width} height={height} role="img"
            aria-label={`Illustrative production schedule of eight orders on four machines over 24 hours under a time-of-day tariff. ${mode === 'opt' ? 'Optimized plan' : 'Baseline plan'}: energy cost ${inr(cost)}.`}>
            <defs><Hatch id="hero-hatch" /></defs>
            {/* peak bands across the whole chart */}
            {PEAKS.map((p) => (
              <g key={p.s}>
                <rect x={X(p.s)} y={curveTop - 14} width={X(p.e) - X(p.s)} height={height - curveTop + 6} fill="#641C32" fillOpacity="0.055" />
                <text x={X(p.s) + 4} y={curveTop - 4} fontFamily={MONO} fontSize="9.5" fill="#641C32" letterSpacing="0.08em">PEAK</text>
              </g>
            ))}
            {/* tariff curve */}
            <text x={0} y={curveTop + 8} fontFamily={FONT} fontSize="11" fill={INK2}>Tariff</text>
            <text x={0} y={curveTop + 22} fontFamily={MONO} fontSize="9.5" fill={INK2}>₹/kWh</text>
            {[0, 6, 12].map((p) => (
              <line key={p} x1={left} x2={width - right} y1={curveTop + curveH - (p / maxPrice) * curveH} y2={curveTop + curveH - (p / maxPrice) * curveH} stroke={GRID} strokeDasharray={p ? '2 3' : undefined} />
            ))}
            <path d={`${curve} V${curveTop + curveH} H${left} Z`} fill="#641C32" fillOpacity="0.06" />
            <path data-curve d={curve} fill="none" stroke="#641C32" strokeWidth="1.75" />
            {/* hour axis */}
            {[0, 6, 12, 18, 24].map((h) => (
              <g key={h}>
                <line x1={X(h)} x2={X(h)} y1={laneTop - 4} y2={height - 6} stroke={GRID} />
                <text x={X(h)} y={axisY} textAnchor={h === 0 ? 'start' : h === 24 ? 'end' : 'middle'} fontFamily={MONO} fontSize="10" fill={INK2}>{hh(h)}</text>
              </g>
            ))}
            {/* lanes */}
            {MACHINES.map((m, i) => {
              const y = laneTop + i * laneH
              return (
                <g key={m.id}>
                  <line x1={0} x2={width - right} y1={y + laneH} y2={y + laneH} stroke={GRID} />
                  <text x={0} y={y + laneH / 2 + 4} fontFamily={FONT} fontSize={narrow ? 11 : 12} fontWeight={500} fill="#282321">{m.label}</text>
                  {MAINTENANCE.filter((w) => w.machine === m.id).map((w) => (
                    <rect key={w.start} x={X(w.start)} y={y + 8} width={w.hours * pw} height={laneH - 16} fill="url(#hero-hatch)" stroke="#D6CABB">
                      <title>Planned maintenance {hh(w.start)}–{hh(w.start + w.hours)}</title>
                    </rect>
                  ))}
                </g>
              )
            })}
            {JOBS.map((j, k) => {
              const lane = MACHINES.findIndex((m) => m.id === j.machine)
              const y = laneTop + lane * laneH + 8
              const x = X(j[mode])
              const w = j.hours * pw - 2
              return (
                <g key={j.id} data-job={j.id} data-order={k}>
                  <rect x={x + 1} y={y} width={w} height={laneH - 16} rx="2" fill={BLOCK} />
                  {/* Every block is labelled: full number when it fits, last two digits on short blocks. */}
                  {w > 18 && (
                    <text x={x + (w > 44 ? 7 : 4)} y={y + (laneH - 16) / 2 + 3.5} fontFamily={MONO} fontSize={w > 44 ? 9.5 : 8.5} fill="#F7F2E9" pointerEvents="none">
                      {w > 44 ? j.id.replace('ORD-', '#') : j.id.slice(-2)}
                    </text>
                  )}
                  <title>{j.id}: {j.units} units, {j.kw} kW for {j.hours} h, {hh(j[mode])}–{hh(j[mode] + j.hours)} (released {hh(j.release)}, due {hh(j.deadline)})</title>
                </g>
              )
            })}
          </svg>
        )}
      </div>
      <div className="border-t border-line px-4 py-3 sm:px-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div role="radiogroup" aria-label="Plan shown" className="inline-flex self-start rounded-[4px] border border-line-strong p-0.5">
            {(['base', 'opt'] as const).map((k) => (
              <button key={k} role="radio" aria-checked={mode === k} onClick={() => { played.current = true; setMode(k) }}
                className={`rounded-[3px] px-3 py-1.5 text-xs font-medium transition-colors ${mode === k ? 'bg-[#171717] text-white' : 'text-ink-2 hover:text-ink'}`}>
                {k === 'base' ? 'Baseline plan' : 'Optimized plan'}
              </button>
            ))}
          </div>
          <p className="text-[11px] leading-snug text-ink-2 sm:max-w-[16rem] sm:text-right">
            <span className="font-medium text-ink">Baseline rule:</span> earliest due date first, each order starts as soon as it is released.
          </p>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4" aria-live="polite">
          {[
            { k: 'Energy cost', v: inr(cost) },
            { k: 'Cost per unit', v: `₹${(cost / TOTAL_UNITS).toFixed(2)}` },
            { k: 'Peak demand', v: `${peakDemand(mode)} kW` },
            { k: 'vs. baseline', v: mode === 'opt' ? `−${SAVING_PCT.toFixed(1)} %` : '—', good: mode === 'opt' },
          ].map(({ k, v, good }) => (
            <div key={k}>
              <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-2">{k}</dt>
              <dd className={`num text-base font-semibold ${good ? 'text-success' : 'text-ink'}`}>{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 border-t border-dashed border-line pt-2 text-[11px] text-ink-2">
          Same output in both plans: <span className="num font-medium text-ink">{ordersOnTime(mode)}/{JOBS.length}</span> orders on time,{' '}
          <span className="num font-medium text-ink">{TOTAL_UNITS.toLocaleString('en-IN')}</span> units. Peak-hour share of cost: <span className="num font-medium text-ink">{peakShare(mode).toFixed(0)} %</span>.
        </p>
      </div>
    </figure>
  )
}

// ================================================================== tariff bars
/** One day of the demo tariff as 24 hourly bars, coloured by period. */
export function TariffDay() {
  const [box, width] = useWidth<HTMLDivElement>()
  const svg = useRef<SVGSVGElement>(null)
  const top = 22
  const h = 150
  const pw = width / 24
  const max = 12
  useInView(box, () => {
    if (!svg.current || reducedMotion()) return
    gsap.fromTo(svg.current.querySelectorAll('[data-bar]'), { scaleY: 0, transformOrigin: '50% 100%' },
      { scaleY: 1, duration: 0.6, ease: 'power3.out', stagger: 0.02 })
  })
  return (
    <div ref={box}>
      {width > 0 && (
        <svg ref={svg} className="block max-w-full" width={width} height={top + h + 24} role="img" aria-label="Hourly electricity price for one day: off-peak 5.20 rupees per kWh from 22:00 to 06:00, normal 7.40, peak 10.80 from 09:00 to 12:00 and 11.60 from 18:00 to 22:00.">
          {[4, 8, 12].map((p) => (
            <g key={p}>
              <line x1={0} x2={width} y1={top + h - (p / max) * h} y2={top + h - (p / max) * h} stroke={GRID} strokeDasharray="2 3" />
              <text x={width} y={top + h - (p / max) * h - 4} textAnchor="end" fontFamily={MONO} fontSize="9.5" fill={INK2}>₹{p}</text>
            </g>
          ))}
          {TARIFF.map((t) => (
            <rect key={t.hour} data-bar x={t.hour * pw + 1} y={top + h - (t.price / max) * h} width={Math.max(1, pw - 2)} height={(t.price / max) * h} rx="1.5" fill={PERIOD_FILL[t.period]}>
              <title>{hh(t.hour)} · {PERIOD_NAME[t.period]} · ₹{t.price.toFixed(2)}/kWh</title>
            </rect>
          ))}
          <line x1={0} x2={width} y1={top + h} y2={top + h} stroke="#D6CABB" />
          {[0, 6, 12, 18].map((x) => (
            <text key={x} x={x * pw + 1} y={top + h + 16} fontFamily={MONO} fontSize="10" fill={INK2}>{hh(x)}</text>
          ))}
        </svg>
      )}
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2">
        {(['offpeak', 'normal', 'peak'] as Period[]).map((p) => (
          <li key={p} className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-[2px]" style={{ background: PERIOD_FILL[p] }} />{PERIOD_NAME[p]}</li>
        ))}
      </ul>
    </div>
  )
}

// ================================================================== baseline vs optimized
function MiniGantt({ mode, width, title, cost, share, emphasis }: { mode: 'base' | 'opt'; width: number; title: string; cost: number; share: number; emphasis?: boolean }) {
  const left = width < 480 ? 62 : 84
  const pw = (width - left - 4) / 24
  const X = (h: number) => left + h * pw
  const laneH = 26
  const top = 10
  const height = top + laneH * MACHINES.length + 4
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <p className={`text-sm font-semibold ${emphasis ? 'text-ivory' : 'text-[#E6D5D9]'}`}>{title}</p>
        <p className="num text-sm text-[#E6D5D9]"><span className={`font-semibold ${emphasis ? 'text-ivory' : ''}`}>{inr(cost)}</span> · peak {share.toFixed(0)} %</p>
      </div>
      <svg width={width} height={height} role="img" aria-label={`${title}: energy cost ${inr(cost)}, ${share.toFixed(0)} percent of it in peak hours.`}>
        {PEAKS.map((p) => <rect key={p.s} x={X(p.s)} y={0} width={X(p.e) - X(p.s)} height={height} fill="#FFFCF7" fillOpacity="0.07" />)}
        {MACHINES.map((m, i) => (
          <g key={m.id}>
            <line x1={0} x2={width} y1={top + (i + 1) * laneH} y2={top + (i + 1) * laneH} stroke="#FFFCF7" strokeOpacity="0.12" />
            <text x={0} y={top + i * laneH + laneH / 2 + 4} fontFamily={FONT} fontSize="11" fill="#E6D5D9">{m.label}</text>
          </g>
        ))}
        {JOBS.map((j) => {
          const lane = MACHINES.findIndex((m) => m.id === j.machine)
          const inPeak = TARIFF.slice(j[mode], j[mode] + j.hours).some((t) => t.period === 'peak')
          return (
            <rect key={j.id} data-mini x={X(j[mode]) + 1} y={top + lane * laneH + 5} width={j.hours * pw - 2} height={laneH - 10} rx="2"
              fill={inPeak ? '#F2A65A' : '#F7F2E9'} fillOpacity={inPeak ? 1 : 0.9}>
              <title>{j.id}: {hh(j[mode])}–{hh(j[mode] + j.hours)}{inPeak ? ' (runs in peak hours)' : ''}</title>
            </rect>
          )
        })}
      </svg>
    </div>
  )
}

/** Baseline vs optimized comparison for the dark optimization section. */
export function CompareSchedules() {
  const [box, width] = useWidth<HTMLDivElement>()
  const wrap = useRef<HTMLDivElement>(null)
  useInView(box, () => {
    if (!wrap.current || reducedMotion()) return
    gsap.fromTo(wrap.current.querySelectorAll('[data-mini]'), { scaleX: 0, transformOrigin: 'left center' },
      { scaleX: 1, duration: 0.55, ease: 'power3.out', stagger: 0.03 })
  })
  const left = width < 480 ? 62 : 84
  const pw = (width - left - 4) / 24
  return (
    <div ref={wrap}>
      <div ref={box} className="space-y-6">
        {width > 0 && (
          <>
            <div>
              <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#E6D5D9]">Tariff period</p>
              <svg width={width} height={22} aria-hidden>
                {TARIFF.map((t) => <rect key={t.hour} x={left + t.hour * pw} y={4} width={pw - 1} height={8} fill={PERIOD_FILL[t.period]} />)}
                {[0, 6, 12, 18].map((h) => <text key={h} x={left + h * pw} y={22} fontFamily={MONO} fontSize="9.5" fill="#E6D5D9">{hh(h)}</text>)}
              </svg>
            </div>
            <MiniGantt mode="base" width={width} title="Baseline plan" cost={BASE_COST} share={peakShare('base')} />
            <MiniGantt mode="opt" width={width} title="Optimized plan" cost={OPT_COST} share={peakShare('opt')} emphasis />
          </>
        )}
      </div>
      <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-[#E6D5D9]">
        <li className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-4 rounded-[2px] bg-[#F7F2E9]" />Order outside peak hours</li>
        <li className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-4 rounded-[2px] bg-[#F2A65A]" />Order running in peak hours</li>
        <li className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-4 rounded-[2px] bg-[#FFFCF7]/20" />Peak window</li>
      </ul>
    </div>
  )
}

// ================================================================== rescheduling
const RS_MACHINES = MACHINES.slice(0, 3)
const TONE_FILL: Record<NonNullable<Block['tone']>, string> = { new: '#47765E', moved: '#641C32', reassigned: '#1F6FA8', longer: '#B77B35' }
export const TONE_LABEL: Record<NonNullable<Block['tone']>, string> = { new: 'New order', moved: 'Moved', reassigned: 'Reassigned', longer: 'Longer duration' }

function RescheduleRow({ blocks, width, label, event, after }: { blocks: Block[]; width: number; label: string; event: RescheduleEvent; after?: boolean }) {
  const left = width < 480 ? 62 : 84
  const pw = (width - left - 4) / 24
  const X = (h: number) => left + h * pw
  const laneH = 30
  const height = laneH * RS_MACHINES.length + 20
  return (
    <div>
      <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-2">{label}</p>
      <svg width={width} height={height} role="img" aria-label={`${label} schedule${after ? ` after: ${event.detail}` : ''}`}>
        <defs><Hatch id={`rs-hatch-${after ? 'a' : 'b'}`} color="#A54141" /></defs>
        {PEAKS.map((p) => <rect key={p.s} x={X(p.s)} y={0} width={X(p.e) - X(p.s)} height={laneH * RS_MACHINES.length} fill="#641C32" fillOpacity="0.05" />)}
        {after && event.repriced && (
          <g>
            <rect x={X(event.repriced.start)} y={0} width={event.repriced.hours * pw} height={laneH * RS_MACHINES.length} fill="#641C32" fillOpacity="0.12" />
          </g>
        )}
        {RS_MACHINES.map((m, i) => (
          <g key={m.id}>
            <line x1={0} x2={width} y1={(i + 1) * laneH} y2={(i + 1) * laneH} stroke={GRID} />
            <text x={0} y={i * laneH + laneH / 2 + 4} fontFamily={FONT} fontSize="11" fontWeight={500} fill="#282321">{m.label}</text>
          </g>
        ))}
        {after && event.blocked && (() => {
          const lane = RS_MACHINES.findIndex((m) => m.id === event.blocked!.machine)
          return <rect x={X(event.blocked.start)} y={lane * laneH + 4} width={event.blocked.hours * pw} height={laneH - 8} fill="url(#rs-hatch-a)" stroke="#A54141" strokeOpacity="0.5" />
        })()}
        {blocks.map((b) => {
          const lane = RS_MACHINES.findIndex((m) => m.id === b.machine)
          const fill = after && b.tone ? TONE_FILL[b.tone] : '#B0A79E'
          return (
            <g key={b.id} data-rs={after && b.tone ? 'changed' : undefined}>
              <rect x={X(b.start) + 1} y={lane * laneH + 6} width={b.hours * pw - 2} height={laneH - 12} rx="2" fill={fill} />
              {b.hours * pw > 22 && (
                <text x={X(b.start) + 6} y={lane * laneH + laneH / 2 + 3.5} fontFamily={MONO} fontSize="10" fill="#FFFCF7" pointerEvents="none">{b.id}</text>
              )}
            </g>
          )
        })}
        {[0, 6, 12, 18, 24].map((h) => (
          <text key={h} x={X(h)} y={height - 4} textAnchor={h === 24 ? 'end' : 'start'} fontFamily={MONO} fontSize="9.5" fill={INK2}>{hh(h)}</text>
        ))}
      </svg>
    </div>
  )
}

export function RescheduleCompare({ event }: { event: RescheduleEvent }) {
  const [box, width] = useWidth<HTMLDivElement>()
  const after = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!after.current || reducedMotion()) return
    gsap.fromTo(after.current.querySelectorAll('[data-rs="changed"]'), { autoAlpha: 0, y: -6 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: 'power3.out', stagger: 0.08, delay: 0.05 })
  }, [event.key])
  const tones = [...new Set(event.after.map((b) => b.tone).filter(Boolean))] as NonNullable<Block['tone']>[]
  return (
    <div ref={box} className="space-y-5">
      {width > 0 && (
        <>
          <RescheduleRow blocks={event.before} width={width} label="Previous schedule" event={event} />
          <div ref={after}>
            <RescheduleRow blocks={event.after} width={width} label="Updated schedule" event={event} after />
          </div>
        </>
      )}
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ink-2">
        <li className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-4 rounded-[2px] bg-[#B0A79E]" />Unchanged</li>
        {tones.map((t) => (
          <li key={t} className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-4 rounded-[2px]" style={{ background: TONE_FILL[t] }} />{TONE_LABEL[t]}</li>
        ))}
        {event.blocked && <li className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-4 rounded-[2px] border border-error/50 bg-error-tint" />{event.blocked.label}</li>}
        {event.repriced && <li className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-4 rounded-[2px] bg-primary/20" />{event.repriced.label}</li>}
      </ul>
    </div>
  )
}
