import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { ApiError } from '../../services/http'
import type { Machine, MachineInput } from '../../types/api'
import { inputToIso } from '../../utils/format'
import { FormError, SelectField, TextAreaField, TextField } from '../common/Field'
import { Button } from '../common/ui'

const machineSchema = z
  .object({
    code: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{1,31}$/, 'Use 2–32 letters, digits, - or _'),
    name: z.string().trim().min(2, 'Enter a name').max(120),
    machine_type: z.string().trim().min(2, 'Enter a machine type').max(64),
    capacity_per_hour: z.coerce.number().positive('Must be greater than 0'),
    base_power_kw: z.coerce.number().min(0, 'Cannot be negative'),
    available_from_hour: z.coerce.number().int().min(0).max(23),
    available_to_hour: z.coerce.number().int().min(1).max(24),
    supported_operations: z.string(),
    status: z.enum(['active', 'maintenance', 'offline']),
    notes: z.string().max(2000).optional(),
  })
  .refine((v) => Number(v.available_to_hour) > Number(v.available_from_hour), {
    path: ['available_to_hour'],
    message: 'Must be after the start hour',
  })
type Values = z.input<typeof machineSchema>

export function MachineForm({ machine, types, onSubmit, onCancel }: {
  machine?: Machine | null
  types: string[]
  onSubmit: (b: MachineInput) => Promise<void>
  onCancel: () => void
}) {
  const [serverError, setServerError] = useState<ApiError | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Values>({
    resolver: zodResolver(machineSchema),
    defaultValues: machine
      ? { ...machine, supported_operations: machine.supported_operations.join(', '), notes: machine.notes ?? '' }
      : { code: '', name: '', machine_type: types[0] ?? '', capacity_per_hour: 60, base_power_kw: 10, available_from_hour: 0, available_to_hour: 24, supported_operations: '', status: 'active', notes: '' },
  })

  const submit = handleSubmit(async (v) => {
    const p = machineSchema.parse(v)
    setServerError(null)
    try {
      await onSubmit({
        ...p,
        supported_operations: p.supported_operations.split(',').map((s) => s.trim()).filter(Boolean),
        notes: p.notes || null,
      })
    } catch (e) {
      if (e instanceof ApiError) setServerError(e)
      else throw e
    }
  })

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormError message={serverError?.message} lines={serverError?.detailLines} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Machine ID" required placeholder="MCH-06" error={errors.code?.message} {...register('code')} />
        <TextField label="Name" required error={errors.name?.message} {...register('name')} />
        <TextField label="Machine type" required list="machine-types" hint="Orders are matched on this type" error={errors.machine_type?.message} {...register('machine_type')} />
        <datalist id="machine-types">{types.map((t) => <option key={t} value={t} />)}</datalist>
        <SelectField label="Status" hint="Only active machines are scheduled" {...register('status')}>
          <option value="active">Active</option>
          <option value="maintenance">Maintenance</option>
          <option value="offline">Offline</option>
        </SelectField>
        <TextField label="Production capacity (units/h)" required type="number" step="0.1" min={0} error={errors.capacity_per_hour?.message} {...register('capacity_per_hour')} />
        <TextField label="Energy consumption (kW)" required type="number" step="0.1" min={0} hint="Base draw while running, added to the order's load" error={errors.base_power_kw?.message} {...register('base_power_kw')} />
        <TextField label="Available from (hour)" type="number" min={0} max={23} error={errors.available_from_hour?.message} {...register('available_from_hour')} />
        <TextField label="Available until (hour)" type="number" min={1} max={24} hint="0–24 means round the clock" error={errors.available_to_hour?.message} {...register('available_to_hour')} />
      </div>
      <TextField label="Supported operations" placeholder="stamping, forming" hint="Comma-separated" {...register('supported_operations')} />
      <TextAreaField label="Notes" {...register('notes')} />
      <div className="sticky bottom-0 -mx-5 -mb-4 flex justify-end gap-2 border-t border-line bg-surface px-5 py-3">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" loading={isSubmitting}>{machine ? 'Save changes' : 'Add machine'}</Button>
      </div>
    </form>
  )
}

const windowSchema = z
  .object({
    start_time: z.string().min(16, 'Choose a start'),
    end_time: z.string().min(16, 'Choose an end'),
    kind: z.enum(['planned', 'breakdown']),
    reason: z.string().max(255).optional(),
  })
  .refine((v) => v.end_time > v.start_time, { path: ['end_time'], message: 'End must be after start' })

export function MaintenanceForm({ defaultStart, onSubmit }: {
  defaultStart: string
  onSubmit: (b: { start_time: string; end_time: string; kind: 'planned' | 'breakdown'; reason: string | null }) => Promise<void>
}) {
  const [serverError, setServerError] = useState<ApiError | null>(null)
  const end = new Date(new Date(defaultStart).getTime() + 4 * 3600_000)
  const pad = (n: number) => String(n).padStart(2, '0')
  const endStr = `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}T${pad(end.getHours())}:${pad(end.getMinutes())}`
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<z.input<typeof windowSchema>>({
    resolver: zodResolver(windowSchema),
    defaultValues: { start_time: defaultStart, end_time: endStr, kind: 'planned', reason: '' },
  })
  const submit = handleSubmit(async (v) => {
    setServerError(null)
    try {
      await onSubmit({ start_time: inputToIso(v.start_time), end_time: inputToIso(v.end_time), kind: v.kind, reason: v.reason || null })
      reset({ ...v, reason: '' })
    } catch (e) {
      if (e instanceof ApiError) setServerError(e)
      else throw e
    }
  })
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <FormError message={serverError?.message} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Start" type="datetime-local" error={errors.start_time?.message} {...register('start_time')} />
        <TextField label="End" type="datetime-local" error={errors.end_time?.message} {...register('end_time')} />
        <SelectField label="Kind" {...register('kind')}>
          <option value="planned">Planned maintenance</option>
          <option value="breakdown">Breakdown / unavailable</option>
        </SelectField>
        <TextField label="Reason" placeholder="Bearing inspection" {...register('reason')} />
      </div>
      <div className="flex justify-end"><Button type="submit" size="sm" variant="primary" loading={isSubmitting}>Add window</Button></div>
    </form>
  )
}
