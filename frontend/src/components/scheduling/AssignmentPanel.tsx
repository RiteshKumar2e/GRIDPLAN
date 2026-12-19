import { AlertTriangle, CheckCircle2, Lock, MoveRight, Unlock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../../services/api'
import { errorMessage } from '../../services/http'
import { usePlant } from '../../store/plant'
import type { Assignment, Machine, MoveValidation, ScheduleDetail } from '../../types/api'
import { dateTime, durationBetween, inputToIso, isoToInput, num, span } from '../../utils/format'
import { SelectField, TextField } from '../common/Field'
import { Badge, Button, Callout, Meta, PriorityBadge } from '../common/ui'

/** Proposed-move summary used by both the drawer form and drag-and-drop. */
export function MoveResult({ v, currentCost }: { v: MoveValidation; currentCost: number }) {
  const { fmtMoney } = usePlant()
  const delta = v.proposed.cost !== null ? v.proposed.cost - currentCost : null
  return (
    <div className="space-y-3">
      <dl className="rounded-sm border border-line px-3 py-1">
        <Meta label="Machine">{v.proposed.machine_code}</Meta>
        <Meta label="New window">{span(v.proposed.start_time, v.proposed.end_time)}</Meta>
        <Meta label="Duration">{durationBetween(v.proposed.start_time, v.proposed.end_time)}</Meta>
        <Meta label="Energy">{num(v.proposed.energy_kwh, 1)} kWh at {num(v.proposed.power_kw, 1)} kW</Meta>
        <Meta label="Energy cost">
          {fmtMoney(v.proposed.cost, 2)}
          {delta !== null && (
            <span className={`ml-2 text-xs ${delta > 0 ? 'text-error' : 'text-success'}`}>({delta > 0 ? '+' : ''}{fmtMoney(delta, 2)})</span>
          )}
        </Meta>
      </dl>
      {v.valid ? (
        <Callout tone="success" icon={CheckCircle2} title="The move satisfies every constraint">
          Applying it saves a new manual schedule version; the current version stays in the history.
        </Callout>
      ) : (
        <Callout tone="error" icon={AlertTriangle} title="The backend rejected this move">
          <ul className="list-disc pl-4">{v.conflicts.filter((c) => c.severity === 'error').map((c, i) => <li key={i}>{c.message}</li>)}</ul>
        </Callout>
      )}
    </div>
  )
}

export function AssignmentPanel({ schedule, assignment, machines, onApplied, onLockChanged }: {
  schedule: ScheduleDetail
  assignment: Assignment
  machines: Machine[]
  onApplied: (detail: ScheduleDetail) => void
  onLockChanged: () => void
}) {
  const { fmtMoney } = usePlant()
  const machine = machines.find((m) => m.id === assignment.machine_id)
  const compatible = machines.filter((m) => m.machine_type === machine?.machine_type)
  const [target, setTarget] = useState(String(assignment.machine_id))
  const [start, setStart] = useState(isoToInput(assignment.start_time))
  const [result, setResult] = useState<MoveValidation | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState<'validate' | 'apply' | 'lock' | null>(null)
  const conflicts = schedule.conflicts.filter((c) => c.refs.includes(assignment.id))

  useEffect(() => {
    setTarget(String(assignment.machine_id))
    setStart(isoToInput(assignment.start_time))
    setResult(null)
    setErr(null)
  }, [assignment.id, assignment.machine_id, assignment.start_time])

  const validate = async () => {
    setBusy('validate')
    setErr(null)
    try {
      setResult(await api.schedules.validateMove(schedule.id, assignment.id, { machine_id: Number(target), start_time: inputToIso(start) }))
    } catch (e) {
      setResult(null)
      setErr(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }
  const apply = async () => {
    setBusy('apply')
    try {
      onApplied(await api.schedules.move(schedule.id, assignment.id, { machine_id: Number(target), start_time: inputToIso(start) }))
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }
  const toggleLock = async () => {
    setBusy('lock')
    try {
      await api.schedules.lock(schedule.id, assignment.id, !assignment.locked)
      onLockChanged()
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <PriorityBadge priority={assignment.priority} />
        {assignment.locked && <Badge tone="primary" icon={Lock}>locked</Badge>}
        {assignment.preserved && <Badge>preserved work</Badge>}
        <Badge tone="neutral">{assignment.order_status.replace('_', ' ')}</Badge>
      </div>
      <dl className="rounded-sm border border-line px-3 py-1">
        <Meta label="Machine">{assignment.machine_code}</Meta>
        <Meta label="Window">{span(assignment.start_time, assignment.end_time)}</Meta>
        <Meta label="Duration">{durationBetween(assignment.start_time, assignment.end_time)}</Meta>
        <Meta label="Release">{dateTime(assignment.release_time)}</Meta>
        <Meta label="Deadline">{dateTime(assignment.deadline)}</Meta>
        <Meta label="Load">{num(assignment.power_kw, 1)} kW</Meta>
        <Meta label="Energy">{num(assignment.energy_kwh, 1)} kWh</Meta>
        <Meta label="Energy cost">{fmtMoney(assignment.cost, 2)}</Meta>
      </dl>
      {conflicts.length > 0 && (
        <Callout tone="error" icon={AlertTriangle} title="Conflicts under current plant data">
          <ul className="list-disc pl-4">{conflicts.map((c, i) => <li key={i}>{c.message}</li>)}</ul>
        </Callout>
      )}

      <div className="flex items-center justify-between gap-3 rounded-sm border border-line bg-ivory/50 px-3 py-2.5">
        <p className="text-sm text-ink-2">Locked blocks are kept unchanged by optimization and rescheduling.</p>
        <Button size="sm" icon={assignment.locked ? Unlock : Lock} loading={busy === 'lock'} onClick={toggleLock}>
          {assignment.locked ? 'Unlock' : 'Lock'}
        </Button>
      </div>

      {!assignment.preserved && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-ink">Adjust manually</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField label="Machine" value={target} onChange={(e) => { setTarget(e.target.value); setResult(null) }}>
              {compatible.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.capacity_per_hour}/h{m.status !== 'active' ? ` (${m.status})` : ''}</option>)}
            </SelectField>
            <TextField label="Start" type="datetime-local" step={schedule.slot_minutes * 60} value={start} onChange={(e) => { setStart(e.target.value); setResult(null) }} />
          </div>
          <div className="flex gap-2">
            <Button icon={CheckCircle2} loading={busy === 'validate'} onClick={validate}>Validate</Button>
            <Button variant="primary" icon={MoveRight} disabled={!result?.valid} loading={busy === 'apply'} onClick={apply}>Apply as new version</Button>
          </div>
          {err && <Callout tone="error" icon={AlertTriangle}>{err}</Callout>}
          {result && <MoveResult v={result} currentCost={assignment.cost} />}
        </section>
      )}
    </div>
  )
}
