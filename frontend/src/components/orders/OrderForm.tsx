import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { ApiError } from '../../services/http'
import type { Machine, Order, OrderInput } from '../../types/api'
import { addHours, inputToIso, isoToInput, toLocalInput } from '../../utils/format'
import { FormError, SelectField, TextAreaField, TextField } from '../common/Field'
import { Button } from '../common/ui'

export const orderSchema = z
  .object({
    code: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{1,31}$/, 'Use 2–32 letters, digits, - or _'),
    product_name: z.string().trim().min(2, 'Enter a product name').max(160),
    quantity: z.coerce.number().int('Whole units only').positive('Must be greater than 0'),
    processing_minutes: z.coerce.number().int('Whole minutes').positive('Must be greater than 0').max(20160, 'At most 14 days'),
    machine_type: z.string().min(1, 'Choose a machine type'),
    operation: z.string().optional(),
    required_machine_id: z.string().optional(),
    priority: z.coerce.number().int().min(1).max(4),
    release_time: z.string().min(16, 'Choose a release time'),
    deadline: z.string().min(16, 'Choose a deadline'),
    power_kw: z.coerce.number().min(0, 'Cannot be negative').max(100000),
    status: z.enum(['pending', 'scheduled', 'in_progress', 'completed', 'cancelled']),
    notes: z.string().max(2000).optional(),
    predecessor_ids: z.array(z.string()),
  })
  .refine((v) => !v.release_time || !v.deadline || v.deadline > v.release_time, {
    path: ['deadline'],
    message: 'Deadline must be after the release time',
  })

type FormValues = z.input<typeof orderSchema>

export function OrderForm({ order, orders, machines, defaultStart, onSubmit, onCancel }: {
  order?: Order | null
  orders: Order[]
  machines: Machine[]
  defaultStart?: string
  onSubmit: (body: OrderInput) => Promise<void>
  onCancel: () => void
}) {
  const [serverError, setServerError] = useState<ApiError | null>(null)
  const types = useMemo(() => [...new Set(machines.map((m) => m.machine_type))].sort(), [machines])
  const start = defaultStart ? new Date(defaultStart) : new Date()

  const { register, handleSubmit, watch, setError, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(orderSchema),
    defaultValues: order
      ? {
          ...order,
          operation: order.operation ?? '',
          required_machine_id: order.required_machine_id ? String(order.required_machine_id) : '',
          release_time: isoToInput(order.release_time),
          deadline: isoToInput(order.deadline),
          notes: order.notes ?? '',
          predecessor_ids: order.predecessor_ids.map(String),
        }
      : {
          code: '', product_name: '', quantity: 100, processing_minutes: 120, machine_type: types[0] ?? '', operation: '',
          required_machine_id: '', priority: 2, release_time: toLocalInput(start), deadline: toLocalInput(addHours(start, 48)),
          power_kw: 50, status: 'pending', notes: '', predecessor_ids: [],
        },
  })

  const machineType = watch('machine_type')
  const ops = useMemo(
    () => [...new Set(machines.filter((m) => m.machine_type === machineType).flatMap((m) => m.supported_operations))].sort(),
    [machines, machineType],
  )
  useEffect(() => {
    setServerError(null)
  }, [machineType])

  const submit = handleSubmit(async (v) => {
    setServerError(null)
    const parsed = orderSchema.parse(v)
    try {
      await onSubmit({
        ...parsed,
        operation: parsed.operation || null,
        required_machine_id: parsed.required_machine_id ? Number(parsed.required_machine_id) : null,
        release_time: inputToIso(parsed.release_time),
        deadline: inputToIso(parsed.deadline),
        notes: parsed.notes || null,
        predecessor_ids: parsed.predecessor_ids.map(Number),
      })
    } catch (e) {
      if (e instanceof ApiError) {
        for (const [field, message] of Object.entries(e.fieldErrors)) setError(field as keyof FormValues, { message })
        setServerError(e)
      } else throw e
    }
  })

  const candidates = orders.filter((o) => o.id !== order?.id && o.status !== 'cancelled')

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormError message={serverError?.message} lines={serverError?.detailLines} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Order ID" required placeholder="ORD-1013" error={errors.code?.message} {...register('code')} />
        <TextField label="Product" required error={errors.product_name?.message} {...register('product_name')} />
        <TextField label="Required quantity" required type="number" min={1} inputMode="numeric" hint="Units to produce" error={errors.quantity?.message} {...register('quantity')} />
        <TextField label="Processing duration (min)" required type="number" min={1} inputMode="numeric"
          hint="Reference time; slower machines take longer" error={errors.processing_minutes?.message} {...register('processing_minutes')} />
        <SelectField label="Machine type" required error={errors.machine_type?.message} {...register('machine_type')}>
          {types.length === 0 && <option value="">No machines defined</option>}
          {types.map((t) => <option key={t} value={t}>{t}</option>)}
        </SelectField>
        <SelectField label="Operation" hint="Must be supported by the machine" {...register('operation')}>
          <option value="">Any operation</option>
          {ops.map((o) => <option key={o} value={o}>{o}</option>)}
        </SelectField>
        <SelectField label="Specific machine" hint="Optional restriction" {...register('required_machine_id')}>
          <option value="">Any compatible machine</option>
          {machines.filter((m) => m.machine_type === machineType).map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}
        </SelectField>
        <SelectField label="Priority" {...register('priority')}>
          <option value={1}>Low</option>
          <option value={2}>Medium</option>
          <option value={3}>High</option>
          <option value={4}>Critical</option>
        </SelectField>
        <TextField label="Release time" required type="datetime-local" error={errors.release_time?.message} {...register('release_time')} />
        <TextField label="Deadline" required type="datetime-local" error={errors.deadline?.message} {...register('deadline')} />
        <TextField label="Power consumption (kW)" required type="number" step="0.1" min={0} hint="Process load while running" error={errors.power_kw?.message} {...register('power_kw')} />
        <SelectField label="Status" {...register('status')}>
          <option value="pending">Pending</option>
          <option value="scheduled">Scheduled</option>
          <option value="in_progress">In progress</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </SelectField>
      </div>
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-xs font-medium text-ink">Must start after (dependencies)</legend>
        {candidates.length === 0 ? (
          <p className="text-xs text-ink-2">No other orders.</p>
        ) : (
          <div className="grid max-h-36 gap-1 overflow-y-auto rounded-sm border border-line bg-ivory/40 p-2 sm:grid-cols-2">
            {candidates.map((o) => (
              <label key={o.id} className="flex items-center gap-2 rounded-xs px-1.5 py-1 text-sm hover:bg-cream">
                <input type="checkbox" value={String(o.id)} className="accent-[#641C32]" {...register('predecessor_ids')} />
                <span className="num font-medium">{o.code}</span>
                <span className="truncate text-xs text-ink-2">{o.product_name}</span>
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <TextAreaField label="Notes" {...register('notes')} />
      <div className="sticky bottom-0 -mx-5 -mb-4 flex justify-end gap-2 border-t border-line bg-surface px-5 py-3">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" loading={isSubmitting}>{order ? 'Save changes' : 'Create order'}</Button>
      </div>
    </form>
  )
}
