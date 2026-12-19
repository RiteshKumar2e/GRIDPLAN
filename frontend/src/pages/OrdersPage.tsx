import { ArrowDown, ArrowUp, ClipboardList, Download, FileUp, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Overlay, ConfirmDialog } from '../components/common/Overlay'
import { Button, EmptyState, ErrorState, IconButton, LoadingBlock, OrderStatusBadge, Panel, PriorityBadge } from '../components/common/ui'
import { PageHeader } from '../components/layout/PageHeader'
import { CsvImportDialog } from '../components/orders/CsvImportDialog'
import { OrderForm } from '../components/orders/OrderForm'
import { useAsync } from '../hooks/useAsync'
import { useOpenFromQuery, usePageMeta } from '../hooks/useUi'
import { api } from '../services/api'
import { usePlant } from '../store/plant'
import { useToast } from '../store/toast'
import type { Order, OrderInput } from '../types/api'
import { dateTime, downloadText, hours, num } from '../utils/format'

type SortKey = 'code' | 'product_name' | 'quantity' | 'priority' | 'release_time' | 'deadline' | 'power_kw' | 'status'

export default function OrdersPage() {
  usePageMeta('Production orders', 'Create, edit, import and export production orders with quantities, deadlines, priorities and power consumption.')
  const toast = useToast()
  const { settings } = usePlant()
  const orders = useAsync(() => api.orders.list({ sort: 'deadline' }), [])
  const machines = useAsync(() => api.machines.list(), [])

  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [type, setType] = useState('')
  const [priority, setPriority] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'deadline', dir: 'asc' })
  const [editing, setEditing] = useState<Order | null | undefined>(undefined) // undefined = closed, null = new
  const [deleting, setDeleting] = useState<Order | null>(null)
  const [busyDelete, setBusyDelete] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  useOpenFromQuery(() => setEditing(null), !!machines.data?.length)

  const all = useMemo(() => orders.data ?? [], [orders.data])
  const types = useMemo(() => [...new Set(all.map((o) => o.machine_type))].sort(), [all])
  const codeById = useMemo(() => new Map(all.map((o) => [o.id, o.code])), [all])

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const filtered = all.filter((o) =>
      (!needle || o.code.toLowerCase().includes(needle) || o.product_name.toLowerCase().includes(needle)) &&
      (!status || o.status === status) && (!type || o.machine_type === type) && (!priority || o.priority === Number(priority)))
    const dir = sort.dir === 'asc' ? 1 : -1
    return [...filtered].sort((a, b) => {
      const x = a[sort.key]
      const y = b[sort.key]
      return (x < y ? -1 : x > y ? 1 : 0) * dir || a.id - b.id
    })
  }, [all, q, status, type, priority, sort])

  const save = async (body: OrderInput) => {
    if (editing) {
      await api.orders.update(editing.id, body)
      toast.success(`Order ${body.code} updated`)
    } else {
      await api.orders.create(body)
      toast.success(`Order ${body.code} created`, 'Run the optimizer to include it in the schedule.')
    }
    setEditing(undefined)
    await orders.reload()
  }

  const remove = async () => {
    if (!deleting) return
    setBusyDelete(true)
    try {
      await api.orders.remove(deleting.id)
      toast.success(`Order ${deleting.code} deleted`)
      setDeleting(null)
      await orders.reload()
    } catch (e) {
      toast.error('Could not delete the order', e)
    } finally {
      setBusyDelete(false)
    }
  }

  const exportCsv = async () => {
    try {
      downloadText('gridplan-orders.csv', await api.orders.exportCsv())
      toast.success('Orders exported', `${all.length} orders written to gridplan-orders.csv`)
    } catch (e) {
      toast.error('Export failed', e)
    }
  }

  const header = (key: SortKey, label: string, cls = '') => (
    <th className={cls} aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        className="inline-flex items-center gap-1 uppercase hover:text-ink"
        onClick={() => setSort((s) => ({ key, dir: s.key === key && s.dir === 'asc' ? 'desc' : 'asc' }))}
      >
        {label}
        {sort.key === key && (sort.dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
      </button>
    </th>
  )

  return (
    <>
      <PageHeader
        eyebrow="Plant data"
        title="Production orders"
        description="Orders to schedule: quantity, compatible machines, release time, deadline, priority and power draw."
        actions={
          <>
            <Button icon={FileUp} onClick={() => setImportOpen(true)}>Import CSV</Button>
            <Button icon={Download} onClick={exportCsv} disabled={!all.length}>Export CSV</Button>
            <Button variant="primary" icon={Plus} onClick={() => setEditing(null)} disabled={!machines.data?.length}>New order</Button>
          </>
        }
      />

      <Panel bodyClass="p-0">
        <div className="flex flex-col gap-3 border-b border-line p-3 sm:p-4 lg:flex-row lg:items-center">
          <label className="relative flex-1">
            <span className="sr-only">Search orders</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search order ID or product" className="field-input pl-9" />
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex">
            <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className="field-input lg:w-36">
              <option value="">All statuses</option>
              {['pending', 'scheduled', 'in_progress', 'completed', 'cancelled'].map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
            </select>
            <select aria-label="Filter by machine type" value={type} onChange={(e) => setType(e.target.value)} className="field-input lg:w-36">
              <option value="">All types</option>
              {types.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <select aria-label="Filter by priority" value={priority} onChange={(e) => setPriority(e.target.value)} className="field-input lg:w-36">
              <option value="">All priorities</option>
              <option value="4">Critical</option><option value="3">High</option><option value="2">Medium</option><option value="1">Low</option>
            </select>
          </div>
        </div>

        {orders.error ? <div className="p-4"><ErrorState error={orders.error} onRetry={orders.reload} /></div> : null}
        {orders.loading && !orders.data ? <div className="p-4"><LoadingBlock rows={8} /></div> : null}

        {orders.data && (all.length === 0 ? (
          <EmptyState icon={ClipboardList} title="No production orders yet"
            action={<Button variant="primary" icon={Plus} onClick={() => setEditing(null)} disabled={!machines.data?.length}>Create the first order</Button>}>
            {machines.data?.length ? 'Add orders manually or import them from a CSV file.' : 'Add machines first: every order needs a compatible machine type.'}
          </EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState icon={Search} title="No orders match these filters"
            action={<Button size="sm" onClick={() => { setQ(''); setStatus(''); setType(''); setPriority('') }}>Clear filters</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  {header('code', 'Order')}
                  <th className="hidden md:table-cell">Machine</th>
                  {header('quantity', 'Qty', 'text-right')}
                  <th className="hidden text-right lg:table-cell">Duration</th>
                  {header('priority', 'Priority')}
                  {header('release_time', 'Release', 'hidden xl:table-cell')}
                  {header('deadline', 'Deadline')}
                  {header('power_kw', 'Power', 'hidden text-right sm:table-cell')}
                  {header('status', 'Status')}
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id}>
                    <td className="min-w-40">
                      <button onClick={() => setEditing(o)} className="num font-medium text-ink hover:text-primary-2 hover:underline">{o.code}</button>
                      <p className="text-xs text-ink-2">{o.product_name}</p>
                      {o.predecessor_ids.length > 0 && (
                        <p className="text-2xs text-ink-2">after {o.predecessor_ids.map((p) => codeById.get(p) ?? p).join(', ')}</p>
                      )}
                    </td>
                    <td className="hidden md:table-cell">
                      <span className="text-ink">{o.machine_type}</span>
                      {o.operation && <span className="block text-xs text-ink-2">{o.operation}</span>}
                    </td>
                    <td className="num text-right">{num(o.quantity)}</td>
                    <td className="num hidden text-right lg:table-cell">{hours(o.processing_minutes)}</td>
                    <td><PriorityBadge priority={o.priority} /></td>
                    <td className="num hidden whitespace-nowrap xl:table-cell">{dateTime(o.release_time)}</td>
                    <td className="num whitespace-nowrap">{dateTime(o.deadline)}</td>
                    <td className="num hidden text-right sm:table-cell">{num(o.power_kw, 1)} kW</td>
                    <td><OrderStatusBadge status={o.status} /></td>
                    <td className="whitespace-nowrap text-right">
                      <IconButton icon={Pencil} label={`Edit ${o.code}`} onClick={() => setEditing(o)} />
                      <IconButton icon={Trash2} label={`Delete ${o.code}`} onClick={() => setDeleting(o)} className="hover:text-error" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="px-4 py-2.5 text-xs text-ink-2">{rows.length} of {all.length} orders</p>
          </div>
        ))}
      </Panel>

      <Overlay kind="drawer" size="lg" open={editing !== undefined} onClose={() => setEditing(undefined)}
        title={editing ? `Edit ${editing.code}` : 'New production order'}
        description="Changes take effect in the next optimization or rescheduling run.">
        {editing !== undefined && (
          <OrderForm order={editing} orders={all} machines={machines.data ?? []} defaultStart={settings?.horizon_start}
            onSubmit={save} onCancel={() => setEditing(undefined)} />
        )}
      </Overlay>

      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} danger loading={busyDelete}
        title={`Delete ${deleting?.code}?`} confirmLabel="Delete order">
        The order, its dependencies and its assignments in stored schedules are removed permanently.
      </ConfirmDialog>

      <CsvImportDialog open={importOpen} onClose={() => setImportOpen(false)} onImported={() => { void orders.reload(); toast.success('CSV imported') }} />
    </>
  )
}
