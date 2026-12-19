import {
  Activity, ArrowLeft, BarChart3, Boxes, ClipboardList, LayoutDashboard, LogOut,
  Menu, Search, Settings, ShieldCheck, Users, X,
} from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom'
import { ConfirmDialog, Overlay } from '../components/common/Overlay'
import { Logo } from '../components/common/Logo'
import { Badge, Button, EmptyState, Kpi, LoadingBlock, Panel } from '../components/common/ui'
import { usePageMeta } from '../hooks/useUi'
import { api } from '../services/api'
import { ApiError, errorMessage } from '../services/http'
import { useAuth } from '../store/auth'
import type {
  AdminActivity, AdminDashboard, AdminIdentity, AdminMachine, AdminOrder, AdminPage,
  AdminRun, AdminSettings, AdminUser,
} from '../types/admin'

const NAV_ITEMS = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/production-orders', label: 'Production orders', icon: ClipboardList },
  { to: '/admin/machines', label: 'Machines', icon: Boxes },
  { to: '/admin/optimization', label: 'Optimization', icon: BarChart3 },
  { to: '/admin/activity', label: 'Activity logs', icon: Activity },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
]

const roleLabels: Record<AdminUser['role'], string> = {
  production_manager: 'Production Manager',
  operations_manager: 'Operations Manager',
  planner: 'Planner',
  other: 'Other',
}

function dateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function cost(value: number | null): string {
  return value == null ? '—' : value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function useAdminResource<T>(key: string, load: () => Promise<T>) {
  const [result, setResult] = useState<{ key: string; data: T | null; error: string | null } | null>(null)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let active = true
    load().then((result) => {
      if (active) setResult({ key, data: result, error: null })
    }).catch((reason: unknown) => {
      if (active) setResult({ key, data: null, error: errorMessage(reason) })
    })
    return () => { active = false }
  }, [key, version, load])
  const current = result?.key === key ? result : null
  return {
    data: current?.data ?? null,
    loading: current === null,
    error: current?.error ?? null,
    refresh: () => setVersion((n) => n + 1),
  }
}

function PageTitle({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="eyebrow mb-1">GRIDPLAN · ADMINISTRATION</p>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{title}</h1>
        <p className="mt-1 text-sm text-ink-2">{description}</p>
      </div>
      {children}
    </header>
  )
}

function LoadState({ loading, error, onRetry }: { loading: boolean; error: string | null; onRetry: () => void }) {
  if (loading) return <Panel><LoadingBlock label="Loading administrator data…" rows={5} /></Panel>
  if (error) return (
    <Panel>
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 text-sm text-error">
        <span>{error}</span><Button onClick={onRetry}>Retry</Button>
      </div>
    </Panel>
  )
  return null
}

export function AdminLoginPage() {
  usePageMeta('Administrator sign in', 'Sign in to the GRIDPLAN administration dashboard.')
  const navigate = useNavigate()
  const { refresh } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await api.admin.auth.login(email.trim(), password)
      await refresh()
      navigate('/admin', { replace: true })
    } catch (reason) {
      setError(reason instanceof ApiError && reason.status === 401
        ? 'Administrator email or password is incorrect.'
        : errorMessage(reason))
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="grid min-h-dvh bg-ivory lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
      <section className="flex min-w-0 flex-col px-5 py-6 sm:px-10">
        <Logo to="/" label="GRIDPLAN home" className="h-10 w-auto" />
        <div className="flex flex-1 items-center justify-center py-14">
          <div className="w-full max-w-[420px]">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-2">
              <ShieldCheck className="size-4 text-primary" aria-hidden />Secure administrator access
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-ink">Admin sign in</h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-2">Sign in with the administrator account configured for this GRIDPLAN deployment.</p>
            <form onSubmit={submit} className="mt-7 space-y-5">
              {error && <div role="alert" className="rounded-sm border border-error/30 bg-error-tint p-3 text-sm text-error">{error}</div>}
              <div>
                <label htmlFor="admin-email" className="mb-1.5 block text-sm font-medium text-ink">Administrator email</label>
                <input id="admin-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} className="h-11 w-full rounded-sm border border-line-strong bg-surface px-3.5 text-[15px] outline-none focus:border-primary-2 focus:ring-2 focus:ring-primary-2/15" />
              </div>
              <div>
                <label htmlFor="admin-password" className="mb-1.5 block text-sm font-medium text-ink">Password</label>
                <input id="admin-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className="h-11 w-full rounded-sm border border-line-strong bg-surface px-3.5 text-[15px] outline-none focus:border-primary-2 focus:ring-2 focus:ring-primary-2/15" />
              </div>
              <Button type="submit" variant="primary" loading={loading} className="w-full">Sign in to Admin</Button>
            </form>
            <Link to="/" className="mt-6 inline-flex items-center gap-2 text-sm text-ink-2 hover:text-primary"><ArrowLeft className="size-4" aria-hidden />Back to GRIDPLAN</Link>
          </div>
        </div>
        <p className="text-xs text-ink-2">© 2026 GRIDPLAN</p>
      </section>
      <aside className="relative hidden flex-col justify-end overflow-hidden bg-primary-deep p-12 text-ivory lg:flex xl:p-16">
        <div aria-hidden className="absolute inset-0 opacity-20" style={{ backgroundImage: 'linear-gradient(90deg, transparent 49%, #f7f2e9 50%, transparent 51%), linear-gradient(0deg, transparent 49%, #f7f2e9 50%, transparent 51%)', backgroundSize: '56px 56px' }} />
        <div className="relative max-w-xl">
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#D9B4BE]">Operations console</p>
          <h2 className="mt-5 text-4xl font-semibold leading-tight tracking-tight">A clear view of your production platform.</h2>
          <p className="mt-4 max-w-md leading-relaxed text-ivory/70">Review real platform activity, accounts, machine availability and optimization outcomes in one secure place.</p>
        </div>
      </aside>
    </main>
  )
}

export function AdminProtected() {
  usePageMeta('Admin dashboard', 'GRIDPLAN administration dashboard.')
  const [identity, setIdentity] = useState<AdminIdentity | null>(null)
  const [checking, setChecking] = useState(true)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    api.admin.auth.me().then((result) => {
      if (active) setIdentity(result)
    }).catch((reason: unknown) => {
      if (active) {
        if (reason instanceof ApiError && (reason.status === 401 || reason.status === 403)) setFailed(true)
        else setFailed(false)
      }
    }).finally(() => { if (active) setChecking(false) })
    return () => { active = false }
  }, [retry])

  if (checking) return <main className="min-h-dvh bg-ivory p-6"><div className="mx-auto max-w-xl"><LoadingBlock label="Verifying administrator access…" /></div></main>
  if (failed) return <Navigate to="/admin/login" replace />
  if (!identity) return (
    <main className="min-h-dvh bg-ivory p-6">
      <div className="mx-auto max-w-lg rounded-sm border border-line bg-surface p-6">
        <p role="alert" className="text-sm text-error">Could not verify administrator access. Check the connection and try again.</p>
        <Button className="mt-4" onClick={() => { setChecking(true); setRetry((n) => n + 1) }}>Retry</Button>
      </div>
    </main>
  )
  return <AdminLayout identity={identity}><Outlet /></AdminLayout>
}

function AdminLayout({ identity, children }: { identity: AdminIdentity; children: ReactNode }) {
  const navigate = useNavigate()
  const { refresh } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)
  const logout = async () => {
    setLogoutError(null)
    setLoggingOut(true)
    try {
      await api.admin.auth.logout()
      await refresh()
      navigate('/admin/login', { replace: true })
    } catch (reason) {
      setLogoutError(errorMessage(reason))
    } finally { setLoggingOut(false) }
  }
  const sidebar = (
    <nav aria-label="Admin navigation" className="space-y-1">
      {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} onClick={() => setMenuOpen(false)} className={({ isActive }) =>
          `flex min-h-11 items-center gap-3 rounded-sm px-3 text-sm font-medium transition-colors ${isActive ? 'bg-primary text-ivory' : 'text-ink-2 hover:bg-cream hover:text-ink'}`
        }>
          <Icon className="size-4 shrink-0" aria-hidden />{label}
        </NavLink>
      ))}
    </nav>
  )
  return (
    <div className="min-h-dvh bg-ivory text-ink">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line bg-surface px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" aria-label={menuOpen ? 'Close admin menu' : 'Open admin menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)} className="inline-flex size-11 items-center justify-center rounded-sm hover:bg-cream lg:hidden">
            {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
          <Logo to="/admin" label="GRIDPLAN Admin overview" className="h-9 w-auto" />
          <span className="hidden border-l border-line pl-3 text-xs font-semibold uppercase tracking-wider text-ink-2 sm:inline">Admin</span>
        </div>
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <div className="hidden text-right sm:block">
            <p className="max-w-56 truncate text-sm font-medium">{identity.full_name}</p>
            <p className="max-w-56 truncate text-xs text-ink-2">{identity.email}</p>
          </div>
          <Button size="sm" icon={LogOut} onClick={() => void logout()} loading={loggingOut}>Sign out</Button>
        </div>
      </header>
      {logoutError && <div role="alert" className="border-b border-error/25 bg-error-tint px-4 py-2 text-sm text-error sm:px-6">{logoutError}</div>}
      <div className="mx-auto flex max-w-[1600px]">
        <aside className="hidden w-64 shrink-0 border-r border-line bg-surface p-4 lg:block">{sidebar}</aside>
        {menuOpen && <div className="fixed inset-0 z-40 lg:hidden" role="presentation">
          <button type="button" className="absolute inset-0 bg-black/30" aria-label="Close admin menu" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[min(84vw,320px)] overflow-y-auto border-r border-line bg-surface p-4 pt-20 shadow-xl">{sidebar}</aside>
        </div>}
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  )
}

export function AdminOverviewPage() {
  const load = useCallback(() => api.admin.dashboard(), [])
  const { data, loading, error, refresh } = useAdminResource<AdminDashboard>('dashboard', load)
  return (
    <>
      <PageTitle title="Overview" description="Live operational metrics and the latest recorded platform activity." />
      {loading || error ? <LoadState loading={loading} error={error} onRetry={refresh} /> : data && <>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Kpi label="Registered users" value={data.total_users} display={(n) => n.toLocaleString()} icon={Users} />
          <Kpi label="Active accounts" value={data.active_users} display={(n) => n.toLocaleString()} icon={ShieldCheck} />
          <Kpi label="Production orders" value={data.total_orders} display={(n) => n.toLocaleString()} icon={ClipboardList} />
          <Kpi label="Machines" value={data.total_machines} display={(n) => n.toLocaleString()} icon={Boxes} />
          <Kpi label="Optimization runs" value={data.optimization_runs} display={(n) => n.toLocaleString()} icon={BarChart3} />
          <Kpi label="Successful runs" value={data.successful_runs} display={(n) => n.toLocaleString()} tone="good" />
          <Kpi label="Failed / infeasible" value={data.failed_runs} display={(n) => n.toLocaleString()} tone={data.failed_runs ? 'warn' : 'default'} />
        </div>
        <div className="mt-5 grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
          <Panel title="Recent optimization runs" subtitle="Recorded solver outcomes, newest first">
            {data.recent_runs.length ? <div className="space-y-3">
              {data.recent_runs.map((run) => <RunRow key={run.id} run={run} maxMs={Math.max(...data.recent_runs.map((item) => item.execution_ms), 1)} />)}
            </div> : <EmptyState icon={BarChart3} title="No optimization activity yet">Runs will appear here when the platform records them.</EmptyState>}
          </Panel>
          <Panel title="Recent activity" subtitle="Account and administrator events">
            {data.recent_activity.length ? <ActivityList items={data.recent_activity} /> : <EmptyState icon={Activity} title="No activity recorded">Activity appears as users and administrators use the platform.</EmptyState>}
          </Panel>
        </div>
      </>}
    </>
  )
}

function RunRow({ run, maxMs }: { run: AdminRun; maxMs: number }) {
  const solverLabel: Record<string, string> = {
    optimal: 'Optimal',
    feasible: 'Feasible · not proven optimal',
    infeasible: 'Infeasible',
    unknown: 'Timeout · no solution',
    model_invalid: 'Model invalid',
    trivial: 'Nothing to schedule',
  }
  const label = solverLabel[run.solver_status] ?? run.solver_status
  return (
    <div className="rounded-sm border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><span className="text-sm font-semibold">Run #{run.id}</span><SolverBadge status={run.solver_status} label={label} /></div>
        <span className="text-xs text-ink-2">{dateTime(run.created_at)}</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2">
        <span>{run.jobs_scheduled}/{run.jobs_total} jobs scheduled</span><span>{run.execution_ms} ms</span>
        <span>Cost {cost(run.objective_cost)}</span>
        {run.cost_reduction_pct != null && <span>{run.cost_reduction_pct.toFixed(1)}% vs baseline</span>}
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-cream" aria-label={`Execution time ${run.execution_ms} milliseconds`}>
        <div className="h-full rounded-full bg-primary-2" style={{ width: `${Math.min(100, Math.max(8, (run.execution_ms / maxMs) * 100))}%` }} />
      </div>
    </div>
  )
}

function SolverBadge({ status, label }: { status: string; label?: string }) {
  const good = ['optimal', 'feasible', 'trivial'].includes(status)
  const caution = status === 'unknown'
  const tone = good ? 'success' : caution ? 'warning' : 'error'
  return <Badge tone={tone}>{label ?? (status === 'unknown' ? 'Timeout' : status.replace('_', ' '))}</Badge>
}

function ActivityList({ items }: { items: AdminActivity[] }) {
  return <ul className="divide-y divide-line">
    {items.map((item, index) => <li key={`${item.source}-${item.action}-${item.created_at}-${index}`} className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-sm font-medium">{item.message}</p>
          <p className="mt-1 text-xs text-ink-2">{item.category} · {item.action}{item.actor_user_id ? ` · User #${item.actor_user_id}` : ''}</p>
        </div>
        <time className="shrink-0 text-right text-xs text-ink-2">{dateTime(item.created_at)}</time>
      </div>
    </li>)}
  </ul>
}

function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (value: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  return <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-sm text-ink-2">
    <span>{total ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}` : '0 results'}</span>
    <div className="flex gap-2">
      <Button size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
      <Button size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
    </div>
  </div>
}

function FilterBar({ children }: { children: ReactNode }) {
  return <div className="mb-4 flex flex-wrap items-center gap-2">{children}</div>
}

function SearchBox({ value, onChange, placeholder = 'Search…' }: { value: string; onChange: (value: string) => void; placeholder?: string }) {
  return <label className="flex h-11 min-w-[min(100%,240px)] flex-1 items-center gap-2 rounded-sm border border-line-strong bg-surface px-3 text-ink-2">
    <Search className="size-4 shrink-0" aria-hidden />
    <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3" />
  </label>
}

function SelectFilter({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  return <label className="flex min-h-11 items-center gap-2 rounded-sm border border-line-strong bg-surface px-3 text-xs text-ink-2">
    <span className="sr-only">{label}</span>
    <select value={value} onChange={(event) => onChange(event.target.value)} className="min-w-28 bg-transparent text-sm text-ink outline-none">{children}</select>
  </label>
}

export function AdminUsersPage() {
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const key = `${query}|${role}|${status}|${page}`
  const load = useCallback(() => api.admin.users({
    q: query || undefined, role: role || undefined, status: status || undefined, page, page_size: 20,
  }), [query, role, status, page])
  const { data, loading, error, refresh } = useAdminResource<AdminPage<AdminUser>>(key, load)
  const [selected, setSelected] = useState<AdminUser | null>(null)
  const [pending, setPending] = useState<{ user: AdminUser; body: { role?: AdminUser['role']; is_active?: boolean }; message: string } | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const confirmUpdate = async () => {
    if (!pending) return
    setSaving(true)
    setActionError(null)
    try {
      const updated = await api.admin.updateUser(pending.user.id, pending.body)
      setSelected(updated)
      setPending(null)
      refresh()
    } catch (reason) { setActionError(errorMessage(reason)) }
    finally { setSaving(false) }
  }
  return <>
    <PageTitle title="Users" description="Search accounts, review account activity and apply confirmed role or status changes." />
    <FilterBar>
      <SearchBox value={query} onChange={(value) => { setQuery(value); setPage(1) }} placeholder="Search name, email or company" />
      <SelectFilter label="Role" value={role} onChange={(value) => { setRole(value); setPage(1) }}>
        <option value="">All roles</option>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </SelectFilter>
      <SelectFilter label="Account status" value={status} onChange={(value) => { setStatus(value); setPage(1) }}>
        <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
      </SelectFilter>
    </FilterBar>
    {loading || error ? <LoadState loading={loading} error={error} onRetry={refresh} /> : data && <Panel bodyClass="p-0">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-cream/60 text-xs uppercase tracking-wide text-ink-2"><tr>
            <th className="px-4 py-3 font-medium">User</th><th className="px-4 py-3 font-medium">Company</th><th className="px-4 py-3 font-medium">Role</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Created</th>
          </tr></thead>
          <tbody className="divide-y divide-line">{data.items.map((user) => <tr key={user.id} className="cursor-pointer hover:bg-cream/40" onClick={() => setSelected(user)}>
            <td className="px-4 py-3"><p className="font-medium">{user.full_name}</p><p className="text-xs text-ink-2">{user.email}</p></td>
            <td className="px-4 py-3">{user.company}</td><td className="px-4 py-3">{roleLabels[user.role]}</td>
            <td className="px-4 py-3"><Badge tone={user.is_active ? 'success' : 'neutral'}>{user.is_active ? 'Active' : 'Inactive'}</Badge></td>
            <td className="px-4 py-3 text-xs text-ink-2">{dateTime(user.created_at)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {!data.items.length && <div className="p-6"><EmptyState icon={Users} title="No matching users">Try another search or filter.</EmptyState></div>}
      <div className="p-4"><Pagination page={page} pageSize={20} total={data.total} onPage={setPage} /></div>
    </Panel>}
    <UserDetails user={selected} onClose={() => setSelected(null)} onChange={(user, body, message) => setPending({ user, body, message })} />
    <ConfirmDialog open={!!pending} onClose={() => setPending(null)} onConfirm={() => void confirmUpdate()} loading={saving} danger={pending?.body.is_active === false} confirmLabel="Confirm change" title="Confirm account change">
      {pending?.message}
    </ConfirmDialog>
    {actionError && <div role="alert" className="mt-4 text-sm text-error">{actionError}</div>}
  </>
}

function UserDetails({ user, onClose, onChange }: {
  user: AdminUser | null
  onClose: () => void
  onChange: (user: AdminUser, body: { role?: AdminUser['role']; is_active?: boolean }, message: string) => void
}) {
  const userId = user?.id
  const { data, loading, error } = useAdminResource<AdminPage<AdminActivity>>(
    userId ? `user-activity-${userId}` : 'no-user',
    useCallback(() => userId ? api.admin.userActivity(userId, { page_size: 8 }) : Promise.resolve({ items: [], total: 0, page: 1, page_size: 8 }), [userId]),
  )
  if (!user) return <Overlay open={false} onClose={onClose} title="User details"><span /></Overlay>
  return <Overlay open onClose={onClose} title={user.full_name} description={user.email} size="lg">
      <p className="eyebrow">ACCOUNT DETAILS</p>
      <dl className="mt-5 grid gap-3 border-y border-line py-4 sm:grid-cols-2">
        <Detail label="Company" value={user.company} /><Detail label="Role" value={roleLabels[user.role]} />
        <Detail label="Created" value={dateTime(user.created_at)} /><Detail label="Last sign in" value={dateTime(user.last_login_at)} />
        <Detail label="Account status" value={user.is_active ? 'Active' : 'Inactive'} />
      </dl>
      {user.is_admin ? <p className="mt-4 rounded-sm bg-warning-tint p-3 text-sm text-warning-ink">Administrator accounts are protected from user management changes.</p> : <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 items-center gap-2 text-sm">Role
          <select aria-label={`Change role for ${user.full_name}`} defaultValue={user.role} onChange={(event) => {
            const role = event.target.value as AdminUser['role']
            if (role !== user.role) onChange(user, { role }, `Change ${user.full_name}'s role to ${roleLabels[role]}?`)
            event.target.value = user.role
          }} className="h-10 rounded-sm border border-line-strong bg-surface px-2">
            {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <Button variant={user.is_active ? 'danger' : 'secondary'} onClick={() => onChange(user, { is_active: !user.is_active }, `${user.is_active ? 'Deactivate' : 'Activate'} ${user.full_name}'s account? ${user.is_active ? 'Their active sessions will be revoked.' : ''}`)}>
          {user.is_active ? 'Deactivate account' : 'Activate account'}
        </Button>
      </div>}
      <div className="mt-6">
        <h3 className="mb-3 text-sm font-semibold">Recent account activity</h3>
        {loading ? <LoadingBlock rows={3} /> : error ? <p role="alert" className="text-sm text-error">{error}</p> : data && <ActivityList items={data.items} />}
        {data && !data.items.length && <p className="text-sm text-ink-2">No activity recorded for this account.</p>}
      </div>
  </Overlay>
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs text-ink-2">{label}</dt><dd className="mt-0.5 break-words text-sm font-medium">{value}</dd></div>
}

export function AdminOrdersPage() {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const key = `${query}|${status}|${page}`
  const load = useCallback(() => api.admin.productionOrders({
    q: query || undefined, status: status || undefined, page, page_size: 20,
  }), [query, status, page])
  const { data, loading, error, refresh } = useAdminResource<AdminPage<AdminOrder>>(key, load)
  return <>
    <PageTitle title="Production orders" description="Read-only view of order status, deadlines and currently assigned schedules." />
    <FilterBar>
      <SearchBox value={query} onChange={(value) => { setQuery(value); setPage(1) }} placeholder="Search code, product or machine type" />
      <SelectFilter label="Order status" value={status} onChange={(value) => { setStatus(value); setPage(1) }}>
        <option value="">All statuses</option>{['pending', 'scheduled', 'in_progress', 'completed', 'cancelled'].map((value) => <option key={value} value={value}>{value.replace('_', ' ')}</option>)}
      </SelectFilter>
    </FilterBar>
    {loading || error ? <LoadState loading={loading} error={error} onRetry={refresh} /> : data && <Panel bodyClass="p-0">
      <div className="overflow-x-auto"><table className="w-full min-w-[920px] text-left text-sm">
        <thead className="bg-cream/60 text-xs uppercase tracking-wide text-ink-2"><tr>
          <th className="px-4 py-3 font-medium">Order</th><th className="px-4 py-3 font-medium">Qty / type</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Deadline</th><th className="px-4 py-3 font-medium">Machine</th><th className="px-4 py-3 font-medium">Scheduled window</th>
        </tr></thead>
        <tbody className="divide-y divide-line">{data.items.map((order) => <tr key={order.id}>
          <td className="px-4 py-3"><p className="font-medium">{order.code}</p><p className="text-xs text-ink-2">{order.product_name}</p></td>
          <td className="px-4 py-3">{order.quantity.toLocaleString()} <span className="text-xs text-ink-2">· {order.machine_type}</span></td>
          <td className="px-4 py-3"><Badge>{order.status.replace('_', ' ')}</Badge></td><td className="px-4 py-3 text-xs">{dateTime(order.deadline)}</td>
          <td className="px-4 py-3">{order.assigned_machine_code ?? order.required_machine_code ?? 'Unassigned'}</td>
          <td className="px-4 py-3 text-xs">{order.scheduled_start ? `${dateTime(order.scheduled_start)} – ${dateTime(order.scheduled_end)}` : 'Not scheduled'}</td>
        </tr>)}</tbody>
      </table></div>
      {!data.items.length && <div className="p-6"><EmptyState icon={ClipboardList} title="No matching orders">No production records matched the current filters.</EmptyState></div>}
      <div className="p-4"><Pagination page={page} pageSize={20} total={data.total} onPage={setPage} /></div>
    </Panel>}
  </>
}

export function AdminMachinesPage() {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const key = `${query}|${status}`
  const load = useCallback(() => api.admin.machines({ q: query || undefined, status: status || undefined }), [query, status])
  const { data, loading, error, refresh } = useAdminResource<AdminMachine[]>(key, load)
  return <>
    <PageTitle title="Machines" description="Machine availability, capacity and maintenance windows from the production database." />
    <FilterBar>
      <SearchBox value={query} onChange={setQuery} placeholder="Search machine name, code or type" />
      <SelectFilter label="Machine status" value={status} onChange={setStatus}><option value="">All statuses</option><option value="active">Active</option><option value="maintenance">Maintenance</option><option value="offline">Offline</option></SelectFilter>
    </FilterBar>
    {loading || error ? <LoadState loading={loading} error={error} onRetry={refresh} /> : data && (data.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {data.map((machine) => <Panel key={machine.id} title={`${machine.code} · ${machine.name}`} subtitle={machine.machine_type} actions={<Badge tone={machine.status === 'active' ? 'success' : 'warning'}>{machine.status}</Badge>}>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <Detail label="Capacity / hour" value={machine.capacity_per_hour.toLocaleString()} />
          <Detail label="Daily availability" value={`${machine.available_from_hour}:00 – ${machine.available_to_hour}:00`} />
        </dl>
        <div className="mt-4 border-t border-line pt-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-2">Maintenance windows ({machine.maintenance_windows.length})</h3>
          {machine.maintenance_windows.length ? <ul className="space-y-2">{machine.maintenance_windows.map((window) => <li key={window.id} className="text-xs">
            <p className="font-medium">{window.kind} · {dateTime(window.start_time)}</p><p className="text-ink-2">to {dateTime(window.end_time)}{window.reason ? ` · ${window.reason}` : ''}</p>
          </li>)}</ul> : <p className="text-xs text-ink-2">No maintenance windows recorded.</p>}
        </div>
      </Panel>)}
    </div> : <Panel><EmptyState icon={Boxes} title="No machines found">No machine records matched the current filters.</EmptyState></Panel>)}
  </>
}

export function AdminOptimizationPage() {
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const key = `${status}|${page}`
  const load = useCallback(() => api.admin.optimization({
    status: status || undefined, page, page_size: 20,
  }), [status, page])
  const { data, loading, error, refresh } = useAdminResource<AdminPage<AdminRun>>(key, load)
  return <>
    <PageTitle title="Optimization" description="Solver execution history, feasibility, cost comparisons and recorded failures." />
    <FilterBar><SelectFilter label="Solver status" value={status} onChange={(value) => { setStatus(value); setPage(1) }}>
      <option value="">All outcomes</option>{['optimal', 'feasible', 'infeasible', 'unknown', 'model_invalid', 'trivial'].map((value) => <option key={value} value={value}>{value.replace('_', ' ')}</option>)}
    </SelectFilter></FilterBar>
    {loading || error ? <LoadState loading={loading} error={error} onRetry={refresh} /> : data && <Panel bodyClass="p-0">
      <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm">
        <thead className="bg-cream/60 text-xs uppercase tracking-wide text-ink-2"><tr>
          <th className="px-4 py-3 font-medium">Run</th><th className="px-4 py-3 font-medium">Solver / feasibility</th><th className="px-4 py-3 font-medium">Jobs</th><th className="px-4 py-3 font-medium">Execution</th><th className="px-4 py-3 font-medium">Cost / baseline</th><th className="px-4 py-3 font-medium">Change</th>
        </tr></thead>
        <tbody className="divide-y divide-line">{data.items.map((run) => <tr key={run.id}>
          <td className="px-4 py-3"><p className="font-medium">#{run.id}</p><p className="text-xs text-ink-2">{dateTime(run.created_at)}</p></td>
          <td className="px-4 py-3"><SolverBadge status={run.solver_status} /></td>
          <td className="px-4 py-3">{run.jobs_scheduled}/{run.jobs_total}</td><td className="px-4 py-3">{run.execution_ms} ms</td>
          <td className="px-4 py-3">{cost(run.objective_cost)} / {cost(run.baseline_cost)}</td>
          <td className="px-4 py-3">{run.cost_reduction_pct == null ? '—' : `${run.cost_reduction_pct.toFixed(1)}%`}</td>
        </tr>)}</tbody>
      </table></div>
      {!data.items.length && <div className="p-6"><EmptyState icon={BarChart3} title="No optimization runs">Optimization history will be listed once recorded.</EmptyState></div>}
      {data.items.some((run) => run.failure_reasons.length > 0) && <div className="space-y-2 border-t border-line p-4">
        <h3 className="text-sm font-semibold">Recorded diagnostics</h3>{data.items.filter((run) => run.failure_reasons.length > 0).map((run) => <div key={run.id} className="text-xs text-ink-2"><strong className="text-ink">Run #{run.id}:</strong> {run.failure_reasons.join(' · ')}</div>)}
      </div>}
      <div className="p-4"><Pagination page={page} pageSize={20} total={data.total} onPage={setPage} /></div>
    </Panel>}
  </>
}

export function AdminActivityPage() {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const key = `${query}|${page}`
  const load = useCallback(() => api.admin.activity({ q: query || undefined, page, page_size: 25 }), [query, page])
  const { data, loading, error, refresh } = useAdminResource<AdminPage<AdminActivity>>(key, load)
  return <>
    <PageTitle title="Activity logs" description="Platform events and administrator audit records, ordered by time." />
    <FilterBar><SearchBox value={query} onChange={(value) => { setQuery(value); setPage(1) }} placeholder="Search event, action or message" /></FilterBar>
    {loading || error ? <LoadState loading={loading} error={error} onRetry={refresh} /> : data && <Panel bodyClass="p-4 sm:p-5">
      {data.items.length ? <ActivityList items={data.items} /> : <EmptyState icon={Activity} title="No activity found">Try a different query, or check back after platform activity is recorded.</EmptyState>}
      <div className="mt-4"><Pagination page={page} pageSize={25} total={data.total} onPage={setPage} /></div>
    </Panel>}
  </>
}

export function AdminSettingsPage() {
  const load = useCallback(() => api.admin.settings(), [])
  const { data, loading, error, refresh } = useAdminResource<AdminSettings>('settings', load)
  return <>
    <PageTitle title="Settings" description="Read-only deployment and plant configuration. Secrets are never shown here." />
    {loading || error ? <LoadState loading={loading} error={error} onRetry={refresh} /> : data && <div className="grid gap-5 lg:grid-cols-2">
      <Panel title="Administrator & security" subtitle="Backend-controlled configuration">
        <dl className="space-y-4">
          <Detail label="Administrator email" value={data.admin_email} /><Detail label="Environment" value={data.environment} />
          <Detail label="Authentication rate limit" value={`${data.auth_rate_limit_per_minute} requests per minute`} />
          <Detail label="Standard session duration" value={`${data.session_hours} hours`} /><Detail label="Remembered session duration" value={`${data.remember_days} days`} />
          <p className="border-t border-line pt-3 text-xs leading-relaxed text-ink-2">Password hashes and session credentials are intentionally not exposed through the administration API.</p>
        </dl>
      </Panel>
      <Panel title="Plant configuration" subtitle="Current Turso-backed production settings">
        <dl className="space-y-4">
          <Detail label="Plant" value={data.plant_name ?? 'Not configured'} /><Detail label="Currency" value={data.currency ?? 'Not configured'} />
          <Detail label="Data mode" value={data.is_demo_data == null ? 'Not configured' : data.is_demo_data ? 'Demonstration data' : 'Production data'} />
        </dl>
      </Panel>
    </div>}
  </>
}
