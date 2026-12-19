// Data behind the landing-page visuals.
// The tariff is the "Industrial ToD Standard" profile shipped with the demo seed.
// The schedule example is small and illustrative. Its baseline is produced by a stated
// dispatch rule (BASELINE_RULE), its costs are computed here from the same tariff,
// so every figure shown is internally consistent and reproducible.
// Scenario figures come from GRIDPLAN's scenario simulator run on the fictional
// demo plant; they are simulations, never customer results.

export type Period = 'offpeak' | 'normal' | 'peak'

export const PRICE_BY_PERIOD: Record<Period, number> = { offpeak: 5.2, normal: 7.4, peak: 10.8 }

/** Hourly prices (INR/kWh) for one day of the demo time-of-day tariff. */
export const TARIFF: { hour: number; price: number; period: Period }[] = Array.from({ length: 24 }, (_, h) => {
  if (h < 6 || h >= 22) return { hour: h, price: 5.2, period: 'offpeak' as const }
  if (h >= 9 && h < 12) return { hour: h, price: 10.8, period: 'peak' as const }
  if (h >= 18 && h < 22) return { hour: h, price: 11.6, period: 'peak' as const }
  return { hour: h, price: 7.4, period: 'normal' as const }
})

export const PEAK_RATIO = Math.max(...TARIFF.map((t) => t.price)) / Math.min(...TARIFF.map((t) => t.price))

export interface Machine { id: string; label: string; kind: string }
export const MACHINES: Machine[] = [
  { id: 'P1', label: 'Press 01', kind: 'Hydraulic press' },
  { id: 'P2', label: 'Press 02', kind: 'Hydraulic press' },
  { id: 'C3', label: 'CNC 03', kind: 'Machining centre' },
  { id: 'F4', label: 'Furnace 04', kind: 'Heat treatment' },
]

export interface Job {
  id: string
  machine: string
  kw: number
  hours: number
  /** Units produced by the order (identical in both plans). */
  units: number
  /** Earliest hour the order may start (material ready). */
  release: number
  /** Hour by which the order must be finished. */
  deadline: number
  /** Start hour in the baseline plan, computed by BASELINE_RULE below. */
  base: number
  /** Start hour in the energy-optimized plan. */
  opt: number
}

/** Planned maintenance blocks (machine, start hour, hours). */
export const MAINTENANCE = [{ machine: 'C3', start: 2, hours: 3 }]

export const BASELINE_RULE = 'Earliest due date first; each order starts as soon as it is released and its machine is free.'

type JobInput = Omit<Job, 'base'>

// Optimized starts are the minimum-cost schedule found by exhaustive search over every
// whole-hour start on each machine, under the same release, deadline, maintenance and
// no-overlap rules as the baseline; ties go to the earliest completion.
const INPUT: JobInput[] = [
  { id: 'ORD-1001', machine: 'P1', kw: 110, hours: 3, units: 240, release: 6, deadline: 14, opt: 6 },
  { id: 'ORD-1002', machine: 'P1', kw: 90, hours: 4, units: 180, release: 8, deadline: 20, opt: 12 },
  { id: 'ORD-1003', machine: 'P2', kw: 95, hours: 3, units: 200, release: 6, deadline: 16, opt: 6 },
  { id: 'ORD-1004', machine: 'P2', kw: 70, hours: 2, units: 120, release: 12, deadline: 24, opt: 22 },
  { id: 'ORD-1005', machine: 'C3', kw: 45, hours: 4, units: 60, release: 7, deadline: 18, opt: 12 },
  { id: 'ORD-1006', machine: 'C3', kw: 50, hours: 3, units: 80, release: 0, deadline: 22, opt: 5 },
  { id: 'ORD-1007', machine: 'F4', kw: 160, hours: 5, units: 40, release: 0, deadline: 16, opt: 0 },
  { id: 'ORD-1008', machine: 'F4', kw: 140, hours: 4, units: 36, release: 8, deadline: 20, opt: 12 },
]

const blocked = (machine: string, start: number, hours: number) =>
  MAINTENANCE.some((m) => m.machine === machine && start < m.start + m.hours && start + hours > m.start)

/** The baseline is not hand-placed: it applies BASELINE_RULE to the same orders. */
function dispatch(input: JobInput[]): Job[] {
  const starts: Record<string, number> = {}
  for (const machine of new Set(input.map((j) => j.machine))) {
    let free = 0
    for (const j of input.filter((x) => x.machine === machine).sort((x, y) => x.deadline - y.deadline)) {
      let s = Math.max(free, j.release)
      while (blocked(machine, s, j.hours)) s++
      starts[j.id] = s
      free = s + j.hours
    }
  }
  return input.map((j) => ({ ...j, base: starts[j.id] }))
}

export const JOBS: Job[] = dispatch(INPUT)

export const hourPrice = (h: number) => TARIFF[((h % 24) + 24) % 24].price
export const hourPeriod = (h: number) => TARIFF[((h % 24) + 24) % 24].period

export function jobCost(kw: number, start: number, hours: number): number {
  let c = 0
  for (let h = start; h < start + hours; h++) c += kw * hourPrice(h)
  return c
}

export function planCost(mode: 'base' | 'opt') {
  return JOBS.reduce((s, j) => s + jobCost(j.kw, j[mode], j.hours), 0)
}

export function peakShare(mode: 'base' | 'opt') {
  const total = planCost(mode)
  const peak = JOBS.reduce((s, j) => {
    let c = 0
    for (let h = j[mode]; h < j[mode] + j.hours; h++) if (hourPeriod(h) === 'peak') c += j.kw * hourPrice(h)
    return s + c
  }, 0)
  return (peak / total) * 100
}

/** Highest total site load in any hour (kW): what a maximum-demand charge is billed on. */
export function peakDemand(mode: 'base' | 'opt') {
  let max = 0
  for (let h = 0; h < 24; h++) max = Math.max(max, JOBS.reduce((s, j) => s + (h >= j[mode] && h < j[mode] + j.hours ? j.kw : 0), 0))
  return max
}

export const TOTAL_UNITS = JOBS.reduce((s, j) => s + j.units, 0)
export const ordersOnTime = (mode: 'base' | 'opt') => JOBS.filter((j) => j[mode] >= j.release && j[mode] + j.hours <= j.deadline).length

export const BASE_COST = planCost('base')
export const OPT_COST = planCost('opt')
export const SAVING_PCT = ((BASE_COST - OPT_COST) / BASE_COST) * 100

export const inr = (v: number) => `₹${Math.round(v).toLocaleString('en-IN')}`

// ------------------------------------------------------------------ rescheduling (illustrative)
export interface Block { id: string; machine: string; start: number; hours: number; tone?: 'new' | 'moved' | 'reassigned' | 'longer' }
export interface RescheduleEvent {
  key: string
  label: string
  detail: string
  before: Block[]
  after: Block[]
  /** Hatched area on the "after" row, e.g. a breakdown. */
  blocked?: { machine: string; start: number; hours: number; label: string }
  /** Highlighted price change on the "after" row. */
  repriced?: { start: number; hours: number; label: string }
  changes: string[]
}

const BEFORE: Block[] = [
  { id: 'A', machine: 'P1', start: 1, hours: 4 },
  { id: 'B', machine: 'P1', start: 13, hours: 3 },
  { id: 'C', machine: 'P2', start: 6, hours: 3 },
  { id: 'D', machine: 'P2', start: 14, hours: 3 },
  { id: 'E', machine: 'C3', start: 3, hours: 5 },
  { id: 'F', machine: 'C3', start: 12, hours: 2 },
]

export const RESCHEDULE_EVENTS: RescheduleEvent[] = [
  {
    key: 'tariff', label: 'Tariff changes', detail: 'The utility adds a peak window from 13:00 to 17:00.',
    before: BEFORE,
    after: BEFORE.map((b) => (b.id === 'B' ? { ...b, start: 5, tone: 'moved' as const } : b.id === 'D' ? { ...b, start: 2, tone: 'moved' as const } : b)),
    repriced: { start: 13, hours: 4, label: 'New peak' },
    changes: ['B moved to 05:00, ahead of the new peak', 'D moved to 02:00 off-peak', 'Other orders unchanged'],
  },
  {
    key: 'machine', label: 'Machine unavailable', detail: 'Press 02 breaks down from 05:00 to 12:00.',
    before: BEFORE,
    after: BEFORE.map((b) => (b.id === 'C' ? { ...b, machine: 'P1', start: 5, tone: 'reassigned' as const } : b)),
    blocked: { machine: 'P2', start: 5, hours: 7, label: 'Breakdown' },
    changes: ['C reassigned to Press 01', 'Finished and running work stays fixed', 'Deadlines still met'],
  },
  {
    key: 'urgent', label: 'Urgent order arrives', detail: 'A critical order must ship by 12:00.',
    before: BEFORE,
    after: [...BEFORE, { id: 'U', machine: 'P1', start: 5, hours: 4, tone: 'new' as const }],
    changes: ['Urgent order U inserted on Press 01 at 05:00', 'Finishes before the 09:00 peak', 'Existing orders keep their slots'],
  },
  {
    key: 'deadline', label: 'Deadline changes', detail: 'The customer for order D now needs it by 12:00.',
    before: BEFORE,
    after: BEFORE.map((b) => (b.id === 'D' ? { ...b, start: 0, tone: 'moved' as const } : b)),
    changes: ['D moved to 00:00 to meet the new deadline', 'Runs in off-peak hours', 'Other orders unchanged'],
  },
  {
    key: 'capacity', label: 'Capacity changes', detail: 'CNC 03 runs at 70 % speed after a tooling change.',
    before: BEFORE,
    after: BEFORE.map((b) => (b.id === 'E' ? { ...b, start: 0, hours: 7, tone: 'longer' as const } : b)),
    changes: ['E takes 7 h instead of 5 h', 'E starts at 00:00 to stay mostly off-peak', 'Other orders unchanged'],
  },
]

// ------------------------------------------------------------------ scenarios (simulated on the demo plant)
export interface ScenarioMetric { label: string; unit: 'inr' | 'h' | 'pct'; current: number; scenario: number; better: 'lower' | 'higher' }
export interface ScenarioResult { key: string; name: string; change: string; insight: string; metrics: ScenarioMetric[] }

/** The current plan is solved once and shared by every scenario, so its figures never drift. */
export const CURRENT_PLAN = { cost: 34573.8, hours: 53.5, util: 20.28, onTime: 100 }

const m = (cost: number, hours: number, util: number, onTime: number): ScenarioMetric[] => [
  { label: 'Total energy cost', unit: 'inr', current: CURRENT_PLAN.cost, scenario: cost, better: 'lower' },
  { label: 'Completion time', unit: 'h', current: CURRENT_PLAN.hours, scenario: hours, better: 'lower' },
  { label: 'Machine utilization', unit: 'pct', current: CURRENT_PLAN.util, scenario: util, better: 'higher' },
  { label: 'Deadline compliance', unit: 'pct', current: CURRENT_PLAN.onTime, scenario: onTime, better: 'higher' },
]

export const SCENARIOS: ScenarioResult[] = [
  {
    key: 'peak', name: 'Peak prices +20 %', change: 'Every peak-period price rises by 20 %.',
    insight: 'Cost rises only 0.7 %: the optimized plan already keeps almost all work out of peak hours, so there is little left to reprice.',
    metrics: m(34815.72, 53.5, 20.28, 100),
  },
  {
    key: 'machine', name: 'Press 02 unavailable', change: 'One of two presses is out for the whole horizon.',
    insight: 'Cost falls only because one order can no longer be produced: deadline compliance drops to 92.3 %. A cheaper plan is not a better one here.',
    metrics: m(32914.2, 54, 23.11, 92.31),
  },
  {
    key: 'urgent', name: 'Urgent order added', change: 'A 300-unit critical press order due the same evening.',
    insight: 'Absorbing the order costs 10.2 % more energy, and all 14 orders still finish on time.',
    metrics: m(38106.6, 53.5, 21.85, 100),
  },
  {
    key: 'offpeak', name: 'Off-peak tariff −25 %', change: 'Night-time electricity becomes 25 % cheaper.',
    insight: 'Cost falls 18.0 %: work the optimizer already moved to off-peak hours benefits directly.',
    metrics: m(28356.55, 53.5, 20.28, 100),
  },
]
