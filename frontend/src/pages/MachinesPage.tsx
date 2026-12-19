import { CalendarX2, Drill, Pencil, Plus, Trash2, Wrench } from 'lucide-react'
import { useMemo, useState } from 'react'
import { AvailabilityTimeline } from '../components/machines/AvailabilityTimeline'
import { MachineForm, MaintenanceForm } from '../components/machines/MachineForm'
import { ConfirmDialog, Overlay } from '../components/common/Overlay'
import { Badge, Button, EmptyState, ErrorState, IconButton, LoadingBlock, Panel } from '../components/common/ui'
import { UtilizationChart } from '../components/energy/charts'
import { PageHeader } from '../components/layout/PageHeader'
import { useAsync } from '../hooks/useAsync'
import { useOpenFromQuery, usePageMeta } from '../hooks/useUi'
import { api } from '../services/api'
import { usePlant } from '../store/plant'
import { useToast } from '../store/toast'
import type { Machine, MachineInput } from '../types/api'
import { dateTime, isoToInput, num } from '../utils/format'

export default function MachinesPage() {
  usePageMeta('Machines', 'Machine capacity, energy consumption, operating hours, maintenance windows and utilization.')
  const toast = useToast()
  const { settings } = usePlant()
  const machines = useAsync(() => api.machines.list(), [])
  const active = useAsync(() => api.schedules.active(), [])
  const [editing, setEditing] = useState<Machine | null | undefined>(undefined)
  const [maint, setMaint] = useState<Machine | null>(null)
  const [deleting, setDeleting] = useState<Machine | null>(null)
  const [busy, setBusy] = useState(false)
  useOpenFromQuery(() => setEditing(null))

  const list = useMemo(() => machines.data ?? [], [machines.data])
  const types = useMemo(() => [...new Set(list.map((m) => m.machine_type))].sort(), [list])
  const util = active.data?.kpis.machine_utilization ?? []
  const maintMachine = maint ? list.find((m) => m.id === maint.id) ?? maint : null

  const save = async (body: MachineInput) => {
    if (editing) {
      await api.machines.update(editing.id, body)
      toast.success(`${body.code} updated`)
    } else {
      await api.machines.create(body)
      toast.success(`${body.code} added`)
    }
    setEditing(undefined)
    await machines.reload()
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      await api.machines.remove(deleting.id)
      toast.success(`${deleting.code} deleted`)
      setDeleting(null)
      await Promise.all([machines.reload(), active.reload()])
    } catch (e) {
      toast.error('Could not delete the machine', e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Plant data"
        title="Machines"
        description="Capacity, energy draw, operating hours and maintenance windows constrain where and when orders can run."
        actions={<Button variant="primary" icon={Plus} onClick={() => setEditing(null)}>Add machine</Button>}
      />
      {machines.error ? <ErrorState error={machines.error} onRetry={machines.reload} /> : null}
      {machines.loading && !machines.data ? <div className="panel p-6"><LoadingBlock rows={6} /></div> : null}

      {machines.data && list.length === 0 && (
        <Panel><EmptyState icon={Drill} title="No machines yet" action={<Button variant="primary" icon={Plus} onClick={() => setEditing(null)}>Add machine</Button>}>
          Machines define where production orders can run.
        </EmptyState></Panel>
      )}

      {list.length > 0 && (
        <div className="flex flex-col gap-5">
          <Panel bodyClass="overflow-x-auto p-0">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Machine</th><th>Type &amp; operations</th><th className="text-right">Capacity</th><th className="text-right">Energy</th>
                  <th className="hidden md:table-cell">Operating hours</th><th className="hidden lg:table-cell">Maintenance</th>
                  <th className="hidden text-right sm:table-cell">Utilization</th><th>Status</th><th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {list.map((m) => {
                  const u = util.find((x) => x.machine_id === m.id)
                  const upcoming = m.maintenance_windows.filter((w) => new Date(w.end_time) > new Date())
                  return (
                    <tr key={m.id}>
                      <td className="min-w-44"><p className="num font-medium text-ink">{m.code}</p><p className="text-xs text-ink-2">{m.name}</p></td>
                      <td><p>{m.machine_type}</p><p className="text-xs text-ink-2">{m.supported_operations.join(', ') || '—'}</p></td>
                      <td className="num whitespace-nowrap text-right">{num(m.capacity_per_hour, 1)}/h</td>
                      <td className="num whitespace-nowrap text-right">{num(m.base_power_kw, 1)} kW</td>
                      <td className="num hidden whitespace-nowrap md:table-cell">
                        {m.available_from_hour === 0 && m.available_to_hour === 24 ? '24 h' : `${String(m.available_from_hour).padStart(2, '0')}:00–${String(m.available_to_hour).padStart(2, '0')}:00`}
                      </td>
                      <td className="hidden lg:table-cell">
                        <button onClick={() => setMaint(m)} className="text-left text-xs text-primary-2 hover:underline">
                          {upcoming.length ? `${upcoming.length} window${upcoming.length > 1 ? 's' : ''} · next ${dateTime(upcoming[0].start_time)}` : 'None scheduled'}
                        </button>
                      </td>
                      <td className="num hidden text-right sm:table-cell">{u ? `${u.utilization_pct.toFixed(1)}%` : '—'}</td>
                      <td><Badge tone={m.status === 'active' ? 'success' : m.status === 'maintenance' ? 'warning' : 'error'}>{m.status}</Badge></td>
                      <td className="whitespace-nowrap text-right">
                        <IconButton icon={Wrench} label={`Maintenance windows of ${m.code}`} onClick={() => setMaint(m)} />
                        <IconButton icon={Pencil} label={`Edit ${m.code}`} onClick={() => setEditing(m)} />
                        <IconButton icon={Trash2} label={`Delete ${m.code}`} onClick={() => setDeleting(m)} className="hover:text-error" />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </Panel>

          <div className="grid gap-5 xl:grid-cols-3">
            <Panel className="xl:col-span-2" title="Availability timeline" id="availability"
              subtitle={settings ? `Planning horizon ${dateTime(settings.horizon_start)} – ${dateTime(settings.horizon_end)}` : undefined}>
              {settings ? (
                <AvailabilityTimeline machines={list} start={settings.horizon_start} end={settings.horizon_end} assignments={active.data?.assignments ?? []} />
              ) : <LoadingBlock />}
            </Panel>
            <Panel title="Utilization" id="util" subtitle={active.data ? `Active schedule v${active.data.version}` : 'No active schedule'}>
              {util.length ? <UtilizationChart data={util} /> : <EmptyState icon={Drill} title="No active schedule">Run the optimizer to see utilization.</EmptyState>}
            </Panel>
          </div>
        </div>
      )}

      <Overlay kind="drawer" size="md" open={editing !== undefined} onClose={() => setEditing(undefined)}
        title={editing ? `Edit ${editing.code}` : 'Add machine'}>
        {editing !== undefined && <MachineForm machine={editing} types={types} onSubmit={save} onCancel={() => setEditing(undefined)} />}
      </Overlay>

      <Overlay kind="drawer" size="md" open={!!maint} onClose={() => setMaint(null)}
        title={`Maintenance · ${maintMachine?.code ?? ''}`} description="The optimizer never schedules work inside these windows.">
        {maintMachine && (
          <div className="space-y-5">
            {maintMachine.maintenance_windows.length === 0 ? (
              <EmptyState icon={CalendarX2} title="No maintenance windows" />
            ) : (
              <ul className="divide-y divide-line rounded-sm border border-line">
                {maintMachine.maintenance_windows.map((w) => (
                  <li key={w.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="num text-sm text-ink">{dateTime(w.start_time)} – {dateTime(w.end_time)}</p>
                      <p className="text-xs text-ink-2"><Badge tone={w.kind === 'breakdown' ? 'error' : 'neutral'}>{w.kind}</Badge> {w.reason}</p>
                    </div>
                    <IconButton icon={Trash2} label="Remove window" className="hover:text-error" onClick={async () => {
                      try {
                        await api.machines.removeWindow(maintMachine.id, w.id)
                        toast.success('Maintenance window removed')
                        await machines.reload()
                      } catch (e) { toast.error('Could not remove the window', e) }
                    }} />
                  </li>
                ))}
              </ul>
            )}
            <div>
              <h3 className="mb-2 text-sm font-semibold text-ink">Add a window</h3>
              <MaintenanceForm
                defaultStart={isoToInput(settings?.horizon_start ?? new Date().toISOString())}
                onSubmit={async (b) => {
                  await api.machines.addWindow(maintMachine.id, b)
                  toast.success('Maintenance window added', 'Re-run the optimizer or reschedule to apply it.')
                  await machines.reload()
                }}
              />
            </div>
          </div>
        )}
      </Overlay>

      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} danger loading={busy}
        title={`Delete ${deleting?.code}?`} confirmLabel="Delete machine">
        The machine, its maintenance windows and its blocks in stored schedules are removed.
      </ConfirmDialog>
    </>
  )
}
