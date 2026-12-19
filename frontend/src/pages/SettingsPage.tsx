import { zodResolver } from '@hookform/resolvers/zod'
import { Save } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { FormError, SelectField, TextField } from '../components/common/Field'
import { Button, Callout, ErrorState, LoadingBlock, Meta, Panel } from '../components/common/ui'
import { PageHeader } from '../components/layout/PageHeader'
import { useAsync } from '../hooks/useAsync'
import { usePageMeta } from '../hooks/useUi'
import { api } from '../services/api'
import { ApiError, errorMessage } from '../services/http'
import { usePlant } from '../store/plant'
import { useToast } from '../store/toast'
import { dateTime, inputToIso, isoToInput } from '../utils/format'

const schema = z.object({
  plant_name: z.string().trim().min(2, 'At least 2 characters').max(120),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Use a 3-letter ISO code such as INR or EUR'),
  horizon_start: z.string().min(16, 'Choose a start'),
  horizon_days: z.coerce.number().int('Whole days').min(1, 'At least 1 day').max(14, 'At most 14 days'),
  slot_minutes: z.enum(['15', '30', '60']),
  max_power_kw: z.string().refine((v) => v.trim() === '' || Number(v) > 0, 'Must be above 0, or leave empty for no limit'),
  solver_time_limit_s: z.coerce.number().min(1, 'At least 1 s').max(120, 'At most 120 s'),
})
type Values = z.input<typeof schema>

export default function SettingsPage() {
  usePageMeta('Settings', 'Plant planning horizon, time-slot size, site power limit, currency and solver time limit.')
  const toast = useToast()
  const { refresh } = usePlant()
  const health = useAsync(() => api.health(), [])
  const current = useAsync(() => api.settings.get(), [])
  const [serverErr, setServerErr] = useState<{ message: string; lines?: string[] } | null>(null)
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting, isDirty } } = useForm<Values>({ resolver: zodResolver(schema) })

  useEffect(() => {
    const s = current.data
    if (s) reset({
      plant_name: s.plant_name, currency: s.currency, horizon_start: isoToInput(s.horizon_start), horizon_days: s.horizon_days,
      slot_minutes: String(s.slot_minutes) as Values['slot_minutes'], max_power_kw: s.max_power_kw ? String(s.max_power_kw) : '',
      solver_time_limit_s: s.solver_time_limit_s,
    })
  }, [current.data, reset])

  const onSubmit = handleSubmit(async (raw) => {
    const v = schema.parse(raw)
    setServerErr(null)
    try {
      const saved = await api.settings.update({
        plant_name: v.plant_name, currency: v.currency, horizon_start: inputToIso(v.horizon_start), horizon_days: v.horizon_days,
        slot_minutes: Number(v.slot_minutes) as 15 | 30 | 60, max_power_kw: v.max_power_kw.trim() ? Number(v.max_power_kw) : null,
        solver_time_limit_s: v.solver_time_limit_s,
      })
      current.setData(saved)
      await refresh()
      toast.success('Settings saved', 'New optimizer runs will use these values.')
    } catch (e) {
      if (e instanceof ApiError) {
        Object.entries(e.fieldErrors).forEach(([k, m]) => setError(k as keyof Values, { message: m }))
        setServerErr({ message: e.message, lines: e.detailLines })
      } else setServerErr({ message: errorMessage(e) })
    }
  })

  return (
    <div>
      <PageHeader eyebrow="Configure" title="Settings" description="Planning parameters shared by the optimizer, rescheduler and simulator." />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
        <Panel title="Planning parameters">
          {current.error ? <ErrorState error={current.error} onRetry={current.reload} />
            : !current.data ? <LoadingBlock rows={6} />
            : (
              <form onSubmit={onSubmit} className="space-y-5" noValidate>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField label="Plant name" {...register('plant_name')} error={errors.plant_name?.message} required />
                  <TextField label="Currency" {...register('currency')} error={errors.currency?.message} maxLength={3} required hint="Used for every cost figure" />
                  <TextField label="Horizon start" type="datetime-local" {...register('horizon_start')} error={errors.horizon_start?.message} required />
                  <TextField label="Horizon length (days)" type="number" min={1} max={14} {...register('horizon_days')} error={errors.horizon_days?.message} required />
                  <SelectField label="Time slot" {...register('slot_minutes')} error={errors.slot_minutes?.message} hint="Smaller slots are more precise but slower to solve">
                    <option value="15">15 minutes</option><option value="30">30 minutes</option><option value="60">60 minutes</option>
                  </SelectField>
                  <TextField label="Site power limit (kW)" type="number" min={1} step="any" placeholder="No limit" {...register('max_power_kw')} error={errors.max_power_kw?.message} />
                  <TextField label="Solver time limit (s)" type="number" min={1} max={120} step="any" {...register('solver_time_limit_s')} error={errors.solver_time_limit_s?.message} required
                    hint="If the limit is reached the best schedule found is returned as feasible, not optimal" />
                </div>
                <FormError message={serverErr?.message} lines={serverErr?.lines} />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" disabled={!isDirty || isSubmitting} onClick={() => current.data && reset()}>Discard changes</Button>
                  <Button type="submit" variant="primary" icon={Save} loading={isSubmitting} disabled={!isDirty}>Save settings</Button>
                </div>
              </form>
            )}
        </Panel>

        <div className="space-y-5">
          <Panel title="System status">
            {health.data ? (
              <dl>
                <Meta label="API">{health.data.status === 'ok' ? 'Healthy' : 'Degraded'}</Meta>
                <Meta label="Database">{health.data.database.status === 'ok' ? `Turso · ${health.data.database.latency_ms ?? '—'} ms` : 'Unreachable'}</Meta>
                <Meta label="Schema">{health.data.database.schema ?? '—'}</Meta>
                <Meta label="Environment">{health.data.environment}</Meta>
                <Meta label="Checked">{dateTime(health.data.time)}</Meta>
              </dl>
            ) : health.error ? <ErrorState error={health.error} onRetry={health.reload} title="API unreachable" /> : <LoadingBlock rows={3} />}
          </Panel>
          {current.data?.is_demo_data && (
            <Callout tone="warning" title="Demo data loaded">
              The plant was filled by the seed command. Replace the machines, orders and tariffs with your own, or reset the database with <code>python -m scripts.init_db --drop</code>.
            </Callout>
          )}
          <Callout tone="info" title="Where are the credentials?">
            Database credentials live only in the backend environment (<code>backend/.env</code>). The browser never sees them.
          </Callout>
        </div>
      </div>
    </div>
  )
}
