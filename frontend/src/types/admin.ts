export interface AdminIdentity {
  id: number
  email: string
  full_name: string
}

export interface AdminUser {
  id: number
  email: string
  full_name: string
  company: string
  role: 'production_manager' | 'operations_manager' | 'planner' | 'other'
  is_active: boolean
  is_admin: boolean
  created_at: string
  last_login_at: string | null
}

export interface AdminPage<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}

export interface AdminRun {
  id: number
  created_at: string
  trigger: string
  solver_status: string
  feasibility_status: 'successful' | 'failed'
  execution_ms: number
  jobs_total: number
  jobs_scheduled: number
  objective_cost: number | null
  baseline_cost: number | null
  cost_reduction_pct: number | null
  schedule_id: number | null
  failure_reasons: string[]
}

export interface AdminActivity {
  created_at: string
  category: string
  action: string
  message: string
  actor_user_id: number | null
  entity_id: number | null
  source: string
}

export interface AdminDashboard {
  total_users: number
  active_users: number
  total_orders: number
  total_machines: number
  optimization_runs: number
  successful_runs: number
  failed_runs: number
  recent_runs: AdminRun[]
  recent_activity: AdminActivity[]
}

export interface AdminOrder {
  id: number
  code: string
  product_name: string
  quantity: number
  machine_type: string
  status: string
  deadline: string
  required_machine_id: number | null
  required_machine_code: string | null
  assigned_machine_code: string | null
  scheduled_start: string | null
  scheduled_end: string | null
}

export interface AdminMaintenance {
  id: number
  start_time: string
  end_time: string
  kind: string
  reason: string | null
}

export interface AdminMachine {
  id: number
  code: string
  name: string
  machine_type: string
  capacity_per_hour: number
  status: string
  available_from_hour: number
  available_to_hour: number
  maintenance_windows: AdminMaintenance[]
}

export interface AdminSettings {
  admin_email: string
  environment: string
  auth_rate_limit_per_minute: number
  session_hours: number
  remember_days: number
  plant_name: string | null
  currency: string | null
  is_demo_data: boolean | null
}
