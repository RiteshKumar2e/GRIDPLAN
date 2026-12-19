// Types mirroring the GRIDPLAN FastAPI schemas. Datetimes are plant-local ISO strings without a zone.

export type OrderStatus = 'pending' | 'scheduled' | 'in_progress' | 'completed' | 'cancelled'
export type MachineStatus = 'active' | 'maintenance' | 'offline'
export type Period = 'peak' | 'normal' | 'offpeak'
export type SolverStatus = 'optimal' | 'feasible' | 'infeasible' | 'unknown' | 'model_invalid' | 'trivial'

export interface Order {
  id: number
  code: string
  product_name: string
  quantity: number
  processing_minutes: number
  machine_type: string
  operation: string | null
  required_machine_id: number | null
  priority: number
  release_time: string
  deadline: string
  power_kw: number
  status: OrderStatus
  notes: string | null
  predecessor_ids: number[]
  created_at: string
  updated_at: string
}
export type OrderInput = Omit<Order, 'id' | 'created_at' | 'updated_at'>

export interface MaintenanceWindow {
  id: number
  machine_id: number
  start_time: string
  end_time: string
  kind: 'planned' | 'breakdown'
  reason: string | null
}

export interface Machine {
  id: number
  code: string
  name: string
  machine_type: string
  capacity_per_hour: number
  base_power_kw: number
  available_from_hour: number
  available_to_hour: number
  supported_operations: string[]
  status: MachineStatus
  notes: string | null
  maintenance_windows: MaintenanceWindow[]
  created_at: string
  updated_at: string
}
export type MachineInput = Omit<Machine, 'id' | 'created_at' | 'updated_at' | 'maintenance_windows'>

export interface TariffRate {
  hour: number
  price_per_kwh: number
  period: Period
}
export interface PeriodSummary {
  hours: number
  min: number | null
  max: number | null
  avg: number | null
}
export interface TariffProfile {
  id: number
  name: string
  description: string | null
  valid_from: string
  valid_to: string
  is_active: boolean
  rates: TariffRate[]
  warnings: string[]
  summary: Record<Period, PeriodSummary> & { daily_average: number | null }
  created_at: string
  updated_at: string
}
export interface TariffInput {
  name: string
  description: string | null
  valid_from: string
  valid_to: string
  is_active: boolean
  rates: TariffRate[]
}

export interface PlantSettings {
  plant_name: string
  currency: string
  horizon_start: string
  horizon_end: string
  horizon_days: number
  slot_minutes: 15 | 30 | 60
  max_power_kw: number | null
  solver_time_limit_s: number
  is_demo_data: boolean
}

export interface Assignment {
  id: number
  order_id: number
  order_code: string
  product_name: string
  machine_id: number
  machine_code: string
  start_time: string
  end_time: string
  deadline: string
  release_time: string
  priority: number
  power_kw: number
  energy_kwh: number
  cost: number
  locked: boolean
  preserved: boolean
  order_status: OrderStatus
}

export interface Conflict {
  type: string
  severity: 'error' | 'warning'
  message: string
  refs: number[]
}

export interface MachineUtilization {
  machine_id: number
  code: string
  busy_hours: number
  available_hours: number
  utilization_pct: number
}

export interface Kpis {
  total_cost: number
  total_energy_kwh: number
  average_price_per_kwh: number | null
  cost_by_period: Record<Period, number> | null
  energy_by_period: Record<Period, number>
  peak_period_cost_share_pct: number
  peak_load_kw: number
  max_power_kw: number | null
  makespan_hours: number
  completion_time: string | null
  jobs_considered: number
  jobs_scheduled: number
  jobs_unscheduled: number
  on_time: number
  late: number
  deadline_compliance_pct: number
  average_lateness_hours: number
  machine_utilization: MachineUtilization[]
  average_utilization_pct: number
}

export interface ScheduleKpis extends Kpis {
  tariff_note: string | null
  stored_total_cost: number
  slot_prices: { t: string; price: number; period: Period }[] | null
  maintenance: { machine_id: number; start_time: string; end_time: string; kind: string; reason: string | null }[]
  off_shift: { machine_id: number; start_time: string; end_time: string }[]
}

export type ScheduleKind = 'baseline' | 'optimized' | 'rescheduled' | 'manual'

export interface ScheduleSummary {
  id: number
  version: number
  name: string
  kind: ScheduleKind
  status_label: string
  run_id: number | null
  parent_id: number | null
  is_active: boolean
  horizon_start: string
  horizon_end: string
  slot_minutes: number
  total_cost: number
  total_energy_kwh: number
  notes: string | null
  created_at: string
  assignment_count: number
}

export interface ScheduleDetail extends ScheduleSummary {
  assignments: Assignment[]
  conflicts: Conflict[]
  kpis: ScheduleKpis
}

export interface MoveValidation {
  valid: boolean
  conflicts: Conflict[]
  proposed: {
    assignment_id: number
    order_code: string
    machine_id: number
    machine_code: string
    start_time: string
    end_time: string
    power_kw: number
    energy_kwh: number
    cost: number | null
    previous_cost: number
  }
}

export interface Comparison {
  baseline_cost: number
  optimized_cost: number
  cost_difference: number
  cost_reduction_pct: number | null
}

export interface Unscheduled {
  order_id: number
  order_code: string
  reasons: string[]
}

export interface ScheduleChange {
  order_id: number
  order_code: string
  change: 'preserved' | 'unchanged' | 'moved' | 'reassigned' | 'new' | 'dropped'
  before: { machine_code: string; start_time: string; end_time: string; cost: number } | null
  after: { machine_code: string; start_time: string; end_time: string; cost: number } | null
  explanation: string
}

export interface RunResult {
  status_description: string
  optimality_gap_pct: number | null
  solver_ms: number
  baseline_status: SolverStatus | null
  baseline_ms: number | null
  kpis: Kpis | null
  baseline_kpis: Kpis | null
  comparison: Comparison | null
  unscheduled: Unscheduled[]
  diagnostics: string[]
  tariff_profile: string | null
  tariff_notes: string[]
  preserved: { order_id: number; reason: string }[]
  horizon_start: string
  horizon_end: string
  slot_minutes: number
  max_power_kw: number | null
  event?: string | null
  changes?: ScheduleChange[]
  summary?: string[]
  interruptions?: string[]
}

export interface OptimizationRun {
  id: number
  created_at: string
  trigger: 'manual' | 'reschedule'
  solver_status: SolverStatus
  status_description: string
  objective_cost: number | null
  baseline_cost: number | null
  cost_difference: number | null
  cost_reduction_pct: number | null
  execution_ms: number
  jobs_total: number
  jobs_scheduled: number
  tariff_profile_id: number | null
  schedule_id: number | null
  baseline_schedule_id: number | null
  parameters: Record<string, unknown>
  result: RunResult
}

export interface OptimizationRequest {
  tariff_profile_id?: number | null
  time_limit_s?: number | null
  allow_partial?: boolean
  activate?: boolean
  max_power_kw?: number | null
  respect_locked?: boolean
}

export type RescheduleReason =
  | 'tariff_change'
  | 'machine_unavailable'
  | 'urgent_order'
  | 'deadline_change'
  | 'capacity_change'
  | 'manual'

export interface UrgentOrderEvent {
  code: string
  product_name: string
  quantity: number
  processing_minutes: number
  machine_type: string
  operation: string | null
  power_kw: number
  release_time: string
  deadline: string
  priority: number
}

export interface RescheduleRequest {
  reason: RescheduleReason
  freeze_until?: string | null
  time_limit_s?: number | null
  machine_unavailable?: { machine_id: number; start_time: string; end_time: string; reason: string | null }
  urgent_order?: UrgentOrderEvent
  deadline_change?: { order_id: number; deadline: string }
  capacity_change?: { machine_id: number; capacity_per_hour: number }
  tariff_change?: { tariff_profile_id: number }
}

export interface RescheduleResult {
  run: OptimizationRun
  previous_schedule_id: number | null
  new_schedule_id: number | null
  event_applied: string | null
  freeze_until: string
  previous_plan_cost_now: number | null
  previous_plan_conflicts: number
  new_cost: number | null
  changes: ScheduleChange[]
  summary: string[]
}

export interface ScenarioModifications {
  peak_price_change_pct: number
  offpeak_price_change_pct: number
  unavailable_machine_ids: number[]
  deadline_shift_hours: number
  deadline_shift_order_ids: number[]
  capacity_change_pct: number
  capacity_machine_ids: number[]
  urgent_order: UrgentOrderEvent | null
  max_power_kw: number | null
}

export interface ScenarioCase {
  solver_status: SolverStatus
  status_description: string
  feasible: boolean
  optimality_gap_pct: number | null
  solver_ms: number
  kpis: Kpis | null
  baseline_kpis: Kpis | null
  comparison: Comparison | null
  unscheduled: Unscheduled[]
  diagnostics: string[]
  placements: { order_id: number; machine_id: number; start_time: string; end_time: string; cost: number; fixed: boolean }[]
}

export interface Scenario {
  id: number
  name: string
  description: string | null
  modifications: ScenarioModifications
  status: SolverStatus
  execution_ms: number
  created_at: string
  is_simulation: boolean
  result: {
    is_simulation: true
    disclaimer: string
    preset: string
    applied: string[]
    reference: ScenarioCase
    simulated: ScenarioCase
    deltas: Record<string, number | null>
    orders: Record<string, { code: string; product: string }>
    machines: Record<string, string>
    tariff_profile: string | null
  }
}

export interface ScenarioPreset {
  key: string
  name: string
  description: string
  modifications: Partial<ScenarioModifications>
  needs?: string
}

export interface ActivityEntry {
  id: number
  created_at: string
  category: string
  action: string
  message: string
}

export interface Overview {
  generated_at: string
  is_demo_data: boolean
  plant_name: string | null
  currency: string | null
  horizon: { start: string; end: string } | null
  orders: { total: number; by_status: Partial<Record<OrderStatus, number>>; completed: number; pending: number }
  machines: { total: number; active: number; by_status: Record<MachineStatus, number> }
  tariff: {
    profile_id: number
    profile_name: string
    valid_today: boolean
    current_hour: number
    current_price: number
    current_period: Period
    next_change: { at: string; period: Period; price_per_kwh: number } | null
    rates: TariffRate[]
  } | null
  active_schedule: {
    id: number
    version: number
    name: string
    kind: ScheduleKind
    status_label: string
    created_at: string
    total_cost: number
    total_energy_kwh: number
    cost_by_period: Record<Period, number> | null
    peak_load_kw: number
    average_utilization_pct: number
    machine_utilization: MachineUtilization[]
    deadline_compliance_pct: number
    assignments: number
    conflicts: Conflict[]
    tariff_note: string | null
    daily: { date: string; planned_units: number; due_units: number; energy_cost: number }[]
  } | null
  upcoming_deadlines: {
    order_id: number
    code: string
    product_name: string
    deadline: string
    priority: number
    status: OrderStatus
    planned_end: string | null
    risk: 'on_track' | 'late' | 'unscheduled'
    slack_hours: number | null
  }[]
  recent_runs: OptimizationRun[]
  activity: ActivityEntry[]
}

export interface ReportColumn {
  key: string
  label: string
}
export interface Report {
  type: string
  title: string
  generated_at: string
  currency: string
  is_demo_data: boolean
  summary: Record<string, unknown>
  columns: ReportColumn[]
  rows: Record<string, string | number | null>[]
  schedule?: { id: number; version: number; name: string; kind: string; status_label: string; horizon_start: string; horizon_end: string }
}

export interface Health {
  status: 'ok' | 'degraded'
  app: string
  environment: string
  time: string
  database: { status: 'ok' | 'error'; latency_ms: number | null; schema: string | null; error: string | null }
}

export interface ApiErrorBody {
  error: { code: string; message: string; details: unknown; request_id: string | null }
}

export type AccountRole = 'production_manager' | 'operations_manager' | 'planner' | 'other'

export interface User {
  id: number
  email: string
  full_name: string
  company: string
  role: AccountRole
  /** True only for the configured administrator account. */
  is_admin?: boolean
  created_at: string
  last_login_at: string | null
}

export interface RegisterInput {
  full_name: string
  email: string
  company: string
  role: AccountRole
  password: string
  accept_terms: boolean
}
