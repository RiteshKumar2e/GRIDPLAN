import { http } from './http'
import type {
  Health,
  Machine,
  MachineInput,
  MaintenanceWindow,
  MoveValidation,
  OptimizationRequest,
  OptimizationRun,
  Order,
  OrderInput,
  OrderStatus,
  Overview,
  PlantSettings,
  Report,
  RescheduleRequest,
  RescheduleResult,
  Scenario,
  ScenarioModifications,
  ScenarioPreset,
  ScheduleDetail,
  ScheduleSummary,
  TariffInput,
  TariffProfile,
  Assignment,
  RegisterInput,
  User,
} from '../types/api'
import type {
  AdminActivity,
  AdminDashboard,
  AdminIdentity,
  AdminMachine,
  AdminOrder,
  AdminPage,
  AdminRun,
  AdminSettings,
  AdminUser,
} from '../types/admin'

const data = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data)

export interface OrderQuery {
  q?: string
  status?: string
  machine_type?: string
  priority?: number
  sort?: string
  order?: 'asc' | 'desc'
}

export const api = {
  auth: {
    me: () => data(http.get<User>('/auth/me')),
    /** Always 200: { user } when signed in, { user: null } otherwise (keeps the console clean). */
    session: () => data(http.get<{ user: User | null }>('/auth/session')),
    login: (body: { email: string; password: string; remember: boolean }) => data(http.post<User>('/auth/login', body)),
    register: (body: RegisterInput) => data(http.post<User>('/auth/register', body)),
    /** Temporary workspace preloaded with the sample plant; no sign-up. */
    demo: () => data(http.post<User>('/auth/demo')),
    logout: () => http.post('/auth/logout'),
    forgotPassword: (email: string) => data(http.post<{ message: string }>('/auth/forgot-password', { email })),
    checkResetToken: (token: string) => data(http.get<{ valid: boolean; email_hint: string | null }>('/auth/reset-password', { params: { token } })),
    resetPassword: (token: string, password: string) => data(http.post<{ message: string }>('/auth/reset-password', { token, password })),
  },

  admin: {
    auth: {
      me: () => data(http.get<AdminIdentity>('/admin/auth/me')),
      login: (email: string, password: string) => data(http.post<AdminIdentity>('/admin/auth/login', { email, password })),
      logout: () => http.post('/admin/auth/logout'),
    },
    dashboard: () => data(http.get<AdminDashboard>('/admin/dashboard')),
    users: (params: { q?: string; role?: string; status?: string; page?: number; page_size?: number } = {}) =>
      data(http.get<AdminPage<AdminUser>>('/admin/users', { params })),
    user: (id: number) => data(http.get<AdminUser>(`/admin/users/${id}`)),
    userActivity: (id: number, params: { page?: number; page_size?: number } = {}) =>
      data(http.get<AdminPage<AdminActivity>>(`/admin/users/${id}/activity`, { params })),
    updateUser: (id: number, body: { role?: AdminUser['role']; is_active?: boolean }) =>
      data(http.patch<AdminUser>(`/admin/users/${id}`, body)),
    productionOrders: (params: { q?: string; status?: string; page?: number; page_size?: number } = {}) =>
      data(http.get<AdminPage<AdminOrder>>('/admin/production-orders', { params })),
    machines: (params: { q?: string; status?: string } = {}) =>
      data(http.get<AdminMachine[]>('/admin/machines', { params })),
    optimization: (params: { page?: number; page_size?: number; status?: string } = {}) =>
      data(http.get<AdminPage<AdminRun>>('/admin/optimization', { params })),
    activity: (params: { q?: string; page?: number; page_size?: number } = {}) =>
      data(http.get<AdminPage<AdminActivity>>('/admin/activity', { params })),
    settings: () => data(http.get<AdminSettings>('/admin/settings')),
  },

  health: () => data(http.get<Health>('/health')),
  overview: () => data(http.get<Overview>('/dashboard/overview')),

  orders: {
    list: (params: OrderQuery = {}) => data(http.get<Order[]>('/orders', { params })),
    get: (id: number) => data(http.get<Order>(`/orders/${id}`)),
    create: (body: OrderInput) => data(http.post<Order>('/orders', body)),
    update: (id: number, body: OrderInput) => data(http.put<Order>(`/orders/${id}`, body)),
    setStatus: (id: number, status: OrderStatus) => data(http.patch<Order>(`/orders/${id}/status`, { status })),
    remove: (id: number) => http.delete(`/orders/${id}`),
    exportCsv: () => data(http.get<string>('/orders/export', { responseType: 'text' })),
    importCsv: (file: File) => {
      const fd = new FormData()
      fd.append('file', file)
      return data(http.post<{ created: number; updated: number; errors: { line: number; code: string | null; error: string }[] }>(
        '/orders/import', fd))
    },
  },

  machines: {
    list: () => data(http.get<Machine[]>('/machines')),
    create: (body: MachineInput) => data(http.post<Machine>('/machines', body)),
    update: (id: number, body: MachineInput) => data(http.put<Machine>(`/machines/${id}`, body)),
    remove: (id: number) => http.delete(`/machines/${id}`),
    addWindow: (id: number, body: Omit<MaintenanceWindow, 'id' | 'machine_id'>) =>
      data(http.post<MaintenanceWindow>(`/machines/${id}/maintenance`, body)),
    removeWindow: (id: number, windowId: number) => http.delete(`/machines/${id}/maintenance/${windowId}`),
  },

  tariffs: {
    list: () => data(http.get<TariffProfile[]>('/tariffs')),
    create: (body: TariffInput) => data(http.post<TariffProfile>('/tariffs', body)),
    update: (id: number, body: TariffInput) => data(http.put<TariffProfile>(`/tariffs/${id}`, body)),
    activate: (id: number) => data(http.post<TariffProfile>(`/tariffs/${id}/activate`)),
    remove: (id: number) => http.delete(`/tariffs/${id}`),
    validate: (body: TariffInput) =>
      data(http.post<{ valid: boolean; errors: string[]; warnings: string[] }>('/tariffs/validate', body)),
  },

  settings: {
    get: () => data(http.get<PlantSettings>('/settings')),
    update: (body: Omit<PlantSettings, 'horizon_end' | 'is_demo_data'>) => data(http.put<PlantSettings>('/settings', body)),
  },

  schedules: {
    list: () => data(http.get<ScheduleSummary[]>('/schedules')),
    active: () => data(http.get<ScheduleDetail | null>('/schedules/active')),
    get: (id: number) => data(http.get<ScheduleDetail>(`/schedules/${id}`)),
    activate: (id: number) => data(http.post<ScheduleSummary>(`/schedules/${id}/activate`)),
    validateMove: (id: number, assignmentId: number, body: { machine_id: number; start_time: string }) =>
      data(http.post<MoveValidation>(`/schedules/${id}/assignments/${assignmentId}/validate`, body)),
    move: (id: number, assignmentId: number, body: { machine_id: number; start_time: string; locked?: boolean }) =>
      data(http.put<ScheduleDetail>(`/schedules/${id}/assignments/${assignmentId}`, body)),
    lock: (id: number, assignmentId: number, locked: boolean) =>
      data(http.patch<Assignment>(`/schedules/${id}/assignments/${assignmentId}/lock`, { locked })),
  },

  optimization: {
    run: (body: OptimizationRequest) => data(http.post<OptimizationRun>('/optimization/run', body)),
    list: (limit = 20) => data(http.get<OptimizationRun[]>('/optimization', { params: { limit } })),
    get: (id: number) => data(http.get<OptimizationRun>(`/optimization/${id}`)),
  },

  rescheduling: {
    run: (body: RescheduleRequest) => data(http.post<RescheduleResult>('/rescheduling/run', body)),
  },

  scenarios: {
    presets: () => data(http.get<ScenarioPreset[]>('/scenarios/presets')),
    list: () => data(http.get<Scenario[]>('/scenarios')),
    get: (id: number) => data(http.get<Scenario>(`/scenarios/${id}`)),
    create: (body: { name: string; description?: string | null; preset: string; modifications: Partial<ScenarioModifications> }) =>
      data(http.post<Scenario>('/scenarios', body)),
    remove: (id: number) => http.delete(`/scenarios/${id}`),
  },

  reports: {
    get: (type: string, scheduleId?: number | null) =>
      data(http.get<Report>(`/reports/${type}`, { params: scheduleId ? { schedule_id: scheduleId } : {} })),
    csv: (type: string, scheduleId?: number | null) =>
      data(http.get<string>(`/reports/${type}`, {
        params: { format: 'csv', ...(scheduleId ? { schedule_id: scheduleId } : {}) },
        responseType: 'text',
      })),
  },
}
