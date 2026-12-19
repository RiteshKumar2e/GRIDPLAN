import { AlertTriangle, CheckCircle2, Copy, Plus, Power, Save, Trash2, Zap } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { TextAreaField, TextField } from '../components/common/Field'
import { ConfirmDialog } from '../components/common/Overlay'
import { Badge, Button, Callout, EmptyState, ErrorState, LoadingBlock, Panel } from '../components/common/ui'
import { TariffEditor } from '../components/energy/TariffEditor'
import { TariffTimeline } from '../components/energy/charts'
import { PageHeader } from '../components/layout/PageHeader'
import { useAsync } from '../hooks/useAsync'
import { useOpenFromQuery, usePageMeta } from '../hooks/useUi'
import { api } from '../services/api'
import { ApiError } from '../services/http'
import { usePlant } from '../store/plant'
import { useToast } from '../store/toast'
import type { TariffInput, TariffProfile, TariffRate } from '../types/api'
import { PERIOD_LABEL, dateLong, toDateInput } from '../utils/format'

const blankRates = (): TariffRate[] => Array.from({ length: 24 }, (_, h) => ({ hour: h, price_per_kwh: 7, period: 'normal' }))

function draftFrom(p?: TariffProfile | null): TariffInput {
  const today = new Date()
  return p
    ? { name: p.name, description: p.description, valid_from: p.valid_from, valid_to: p.valid_to, is_active: p.is_active, rates: p.rates.map((r) => ({ ...r })) }
    : { name: '', description: '', valid_from: toDateInput(today), valid_to: toDateInput(new Date(today.getFullYear() + 1, today.getMonth(), today.getDate())), is_active: false, rates: blankRates() }
}

export default function TariffsPage() {
  usePageMeta('Energy tariffs', 'Configure hourly electricity prices, peak / normal / off-peak periods, validity periods and tariff scenarios.')
  const toast = useToast()
  const { currency } = usePlant()
  const tariffs = useAsync(() => api.tariffs.list(), [])
  const [selectedId, setSelectedId] = useState<number | 'new' | null>(null)
  const [draft, setDraft] = useState<TariffInput>(draftFrom())
  const [check, setCheck] = useState<{ valid: boolean; errors: string[]; warnings: string[] } | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  useOpenFromQuery(() => setSelectedId('new'), !!tariffs.data)

  const list = useMemo(() => tariffs.data ?? [], [tariffs.data])
  const selected = typeof selectedId === 'number' ? list.find((t) => t.id === selectedId) ?? null : null

  useEffect(() => {
    if (selectedId === null && list.length) setSelectedId((list.find((t) => t.is_active) ?? list[0]).id)
  }, [list, selectedId])
  useEffect(() => {
    if (selectedId === 'new') setDraft(draftFrom())
    else if (selected) setDraft(draftFrom(selected))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, selected?.updated_at])

  // Live validation against the backend rules (debounced).
  useEffect(() => {
    if (!draft.name.trim() || !draft.valid_from || !draft.valid_to) {
      setCheck(null)
      return
    }
    const t = setTimeout(async () => {
      try {
        setCheck(await api.tariffs.validate(draft))
      } catch (e) {
        setCheck({ valid: false, errors: e instanceof ApiError ? [e.message, ...e.detailLines] : ['Validation failed'], warnings: [] })
      }
    }, 350)
    return () => clearTimeout(t)
  }, [draft])

  const dirty = selected ? JSON.stringify(draftFrom(selected)) !== JSON.stringify(draft) : selectedId === 'new'

  const save = async () => {
    setSaving(true)
    try {
      const body = { ...draft, description: draft.description || null }
      const saved = selectedId === 'new' ? await api.tariffs.create(body) : await api.tariffs.update(selected!.id, body)
      toast.success(`Tariff '${saved.name}' saved`, saved.is_active ? 'It is the active tariff used by the optimizer.' : undefined)
      await tariffs.reload()
      setSelectedId(saved.id)
    } catch (e) {
      toast.error('Could not save the tariff', e)
    } finally {
      setSaving(false)
    }
  }

  const activate = async () => {
    if (!selected) return
    try {
      await api.tariffs.activate(selected.id)
      toast.success(`'${selected.name}' is now the active tariff`, 'Re-run the optimizer or reschedule to apply the new prices.')
      await tariffs.reload()
    } catch (e) {
      toast.error('Activation failed', e)
    }
  }

  const remove = async () => {
    if (!selected) return
    setDeleting(true)
    try {
      await api.tariffs.remove(selected.id)
      toast.success(`Tariff '${selected.name}' deleted`)
      setConfirmDelete(false)
      setSelectedId(null)
      await tariffs.reload()
    } catch (e) {
      toast.error('Could not delete the tariff', e)
    } finally {
      setDeleting(false)
    }
  }

  const duplicate = () => {
    if (!selected) return
    setSelectedId('new')
    setTimeout(() => setDraft({ ...draftFrom(selected), name: `${selected.name} (copy)`, is_active: false }), 0)
  }

  return (
    <>
      <PageHeader
        eyebrow="Plant data"
        title="Energy tariffs"
        description="Hourly electricity prices by tariff period. The optimizer uses the active profile for every day it is valid."
        actions={<Button variant="primary" icon={Plus} onClick={() => setSelectedId('new')}>New tariff profile</Button>}
      />
      {tariffs.error ? <ErrorState error={tariffs.error} onRetry={tariffs.reload} /> : null}
      {tariffs.loading && !tariffs.data ? <div className="panel p-6"><LoadingBlock rows={6} /></div> : null}

      {tariffs.data && list.length === 0 && selectedId !== 'new' && (
        <Panel><EmptyState icon={Zap} title="No tariff profiles" action={<Button variant="primary" icon={Plus} onClick={() => setSelectedId('new')}>Create a tariff</Button>}>
          The optimizer needs an active hourly tariff to price electricity.
        </EmptyState></Panel>
      )}

      {(list.length > 0 || selectedId === 'new') && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
          <Panel title="Profiles" id="profiles" bodyClass="p-2">
            <ul className="flex flex-col gap-1" role="listbox" aria-label="Tariff profiles">
              {list.map((t) => (
                <li key={t.id}>
                  <button role="option" aria-selected={selectedId === t.id} onClick={() => setSelectedId(t.id)}
                    className={`w-full rounded-sm border px-3 py-2.5 text-left transition-colors ${selectedId === t.id ? 'border-primary-2/40 bg-primary-wash' : 'border-transparent hover:bg-ivory'}`}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-ink">{t.name}</span>
                      {t.is_active && <Badge tone="success">active</Badge>}
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-2">
                      {dateLong(t.valid_from)} – {dateLong(t.valid_to)} · avg {t.summary.daily_average?.toFixed(2)} {currency}/kWh
                    </span>
                    <span className="mt-1.5 flex h-1.5 overflow-hidden rounded-[1px]" aria-hidden>
                      {t.rates.map((r) => <span key={r.hour} className="flex-1" style={{ background: { peak: '#641C32', normal: '#B0687C', offpeak: '#D9B4BE' }[r.period] }} />)}
                    </span>
                  </button>
                </li>
              ))}
              {selectedId === 'new' && (
                <li className="rounded-sm border border-primary-2/40 bg-primary-wash px-3 py-2.5 text-sm font-medium text-ink">New profile (unsaved)</li>
              )}
            </ul>
          </Panel>

          <div className="flex min-w-0 flex-col gap-5">
            <Panel
              title={selectedId === 'new' ? 'New tariff profile' : draft.name || 'Tariff profile'}
              subtitle={selected?.is_active ? 'Active: used by optimization, rescheduling and simulations' : 'Inactive profile'}
              id="editor"
              actions={
                <>
                  {selected && !selected.is_active && <Button size="sm" icon={Power} onClick={activate} disabled={dirty}>Activate</Button>}
                  {selected && <Button size="sm" variant="ghost" icon={Copy} onClick={duplicate}>Duplicate</Button>}
                  {selected && !selected.is_active && <Button size="sm" variant="danger" icon={Trash2} onClick={() => setConfirmDelete(true)}>Delete</Button>}
                </>
              }
            >
              <div className="flex flex-col gap-5">
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <TextField wrapClass="sm:col-span-2" label="Name" required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    error={draft.name.trim().length === 1 ? 'At least 2 characters' : undefined} />
                  <TextField label="Valid from" type="date" required value={draft.valid_from} onChange={(e) => setDraft({ ...draft, valid_from: e.target.value })} />
                  <TextField label="Valid to" type="date" required value={draft.valid_to} onChange={(e) => setDraft({ ...draft, valid_to: e.target.value })}
                    error={draft.valid_to && draft.valid_from && draft.valid_to < draft.valid_from ? 'Must be on or after the start' : undefined} />
                </div>
                <TextAreaField label="Description" value={draft.description ?? ''} onChange={(e) => setDraft({ ...draft, description: e.target.value })} rows={2} />
                <TariffEditor rates={draft.rates} currency={currency} onChange={(rates) => setDraft({ ...draft, rates })} />

                {check && check.errors.length > 0 && (
                  <Callout tone="error" icon={AlertTriangle} title="Fix before saving"><ul className="list-disc pl-4">{check.errors.map((e) => <li key={e}>{e}</li>)}</ul></Callout>
                )}
                {check && check.errors.length === 0 && check.warnings.length > 0 && (
                  <Callout tone="warning" icon={AlertTriangle} title="Check these points"><ul className="list-disc pl-4">{check.warnings.map((e) => <li key={e}>{e}</li>)}</ul></Callout>
                )}
                {check?.valid && check.warnings.length === 0 && <Callout tone="success" icon={CheckCircle2}>The tariff passes validation.</Callout>}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                  <label className="flex items-center gap-2 text-sm text-ink">
                    <input type="checkbox" className="size-4 accent-[#641C32]" checked={draft.is_active} disabled={selected?.is_active}
                      onChange={(e) => setDraft({ ...draft, is_active: e.target.checked })} />
                    Make this the active tariff when saved
                  </label>
                  <div className="flex gap-2">
                    {dirty && selected && <Button variant="ghost" onClick={() => setDraft(draftFrom(selected))}>Discard changes</Button>}
                    <Button variant="primary" icon={Save} loading={saving} disabled={!dirty || !check?.valid} onClick={save}>
                      {selectedId === 'new' ? 'Create profile' : 'Save changes'}
                    </Button>
                  </div>
                </div>
              </div>
            </Panel>

            {selected && (
              <Panel title="Period summary" id="summary">
                <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,260px)]">
                  <TariffTimeline rates={selected.rates} currency={currency} height={170} />
                  <table className="data-table self-start">
                    <thead><tr><th>Period</th><th className="text-right">Hours</th><th className="text-right">Avg {currency}/kWh</th></tr></thead>
                    <tbody>
                      {(['peak', 'normal', 'offpeak'] as const).map((p) => (
                        <tr key={p}>
                          <td>{PERIOD_LABEL[p]}</td>
                          <td className="num text-right">{selected.summary[p].hours}</td>
                          <td className="num text-right">{selected.summary[p].avg?.toFixed(2) ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} onConfirm={remove} danger loading={deleting}
        title={`Delete '${selected?.name}'?`} confirmLabel="Delete tariff">
        The profile and its 24 hourly rates are removed. Past optimization runs keep their stored results.
      </ConfirmDialog>
    </>
  )
}
