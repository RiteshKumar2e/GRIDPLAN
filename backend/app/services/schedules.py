"""Schedule persistence, inspection, conflict detection and manual adjustment."""
from __future__ import annotations

import math
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.algorithms.conflicts import Conflict, Item, find_conflicts
from app.core.exceptions import NotFoundError, ValidationFailed
from app.models import Order, Schedule, ScheduleAssignment
from app.optimization.evaluation import evaluate
from app.optimization.problem import duration_slots, effective_power_kw
from app.optimization.solver import Placement
from app.repositories.repos import ActivityRepository, OrderRepository, ScheduleRepository
from app.services.planning_context import PlanningContext, build_context


def persist_schedule(
    db: Session,
    ctx: PlanningContext,
    placements: list[Placement],
    *,
    kind: str,
    name: str,
    run_id: int | None = None,
    parent_id: int | None = None,
    status_label: str = "feasible",
    notes: str | None = None,
    activate: bool = False,
    locked_job_ids: set[int] | None = None,
) -> Schedule:
    repo = ScheduleRepository(db)
    p = ctx.problem
    if activate:
        repo.deactivate_all()
    sched = Schedule(
        version=repo.next_version(), name=name, kind=kind, status_label=status_label, run_id=run_id,
        parent_id=parent_id, is_active=activate, horizon_start=p.horizon_start,
        horizon_end=p.slot_to_dt(p.horizon_slots), slot_minutes=p.slot_minutes,
        total_cost=round(sum(pl.cost for pl in placements), 2),
        total_energy_kwh=round(sum(pl.energy_kwh for pl in placements), 2), notes=notes,
    )
    db.add(sched)
    db.flush()
    locked = locked_job_ids or set()
    for pl in placements:
        sched.assignments.append(ScheduleAssignment(
            order_id=pl.job_id, machine_id=pl.machine_id, start_time=p.slot_to_dt(pl.start_slot),
            end_time=p.slot_to_dt(pl.end_slot), power_kw=round(pl.power_kw, 3), energy_kwh=pl.energy_kwh,
            cost=pl.cost, locked=pl.job_id in locked, preserved=pl.fixed,
        ))
    db.flush()
    return sched


def assignment_out(a: ScheduleAssignment) -> dict:
    o: Order = a.order
    return {
        "id": a.id, "order_id": a.order_id, "order_code": o.code, "product_name": o.product_name,
        "machine_id": a.machine_id, "machine_code": a.machine.code, "start_time": a.start_time,
        "end_time": a.end_time, "deadline": o.deadline, "release_time": o.release_time, "priority": o.priority,
        "power_kw": a.power_kw, "energy_kwh": a.energy_kwh, "cost": a.cost, "locked": a.locked,
        "preserved": a.preserved, "order_status": o.status,
    }


def summary_out(s: Schedule, count: int | None = None) -> dict:
    return {
        "id": s.id, "version": s.version, "name": s.name, "kind": s.kind, "status_label": s.status_label,
        "run_id": s.run_id, "parent_id": s.parent_id, "is_active": s.is_active, "horizon_start": s.horizon_start,
        "horizon_end": s.horizon_end, "slot_minutes": s.slot_minutes, "total_cost": s.total_cost,
        "total_energy_kwh": s.total_energy_kwh, "notes": s.notes, "created_at": s.created_at,
        "assignment_count": count if count is not None else len(s.assignments),
    }


class ScheduleService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = ScheduleRepository(db)

    def list(self) -> list[dict]:
        return [summary_out(s, n) for s, n in self.repo.summaries()]

    def get(self, schedule_id: int) -> Schedule:
        s = self.repo.with_assignments(schedule_id)
        if s is None:
            raise NotFoundError(f"Schedule {schedule_id} not found")
        return s

    # ------------------------------------------------------------ analysis
    def context_for(self, s: Schedule) -> PlanningContext:
        orders = list({a.order_id: a.order for a in s.assignments}.values())
        slots = max(1, math.ceil((s.horizon_end - s.horizon_start).total_seconds() / 60 / s.slot_minutes))
        return build_context(self.db, orders=orders, horizon_start=s.horizon_start, horizon_slots=slots,
                             slot_minutes=s.slot_minutes, require_tariff=False)

    @staticmethod
    def _slot_floor(ctx: PlanningContext, dt: datetime) -> int:
        return ctx.problem.dt_to_slot_floor(dt)

    def items(self, ctx: PlanningContext, s: Schedule) -> list[Item]:
        p = ctx.problem
        return [Item(a.id, a.order_id, a.machine_id, p.dt_to_slot_floor(a.start_time), p.dt_to_slot_ceil(a.end_time),
                     a.power_kw, fixed=a.order.status == "completed") for a in s.assignments]

    def analyse(self, s: Schedule) -> tuple[list[Conflict], dict]:
        ctx = self.context_for(s)
        items = self.items(ctx, s)
        conflicts = find_conflicts(ctx.problem, items, check_duration=True)
        placements = [Placement(i.job_id, i.machine_id, i.start_slot, i.end_slot, i.power_kw) for i in items]
        if ctx.tariff_error:
            kpis = evaluate(ctx.problem, placements)
            kpis.update({"total_cost": s.total_cost, "cost_by_period": None, "tariff_note": ctx.tariff_error,
                         "average_price_per_kwh": None})
        else:
            kpis = evaluate(ctx.problem, placements)
            kpis["tariff_note"] = None
        kpis["stored_total_cost"] = s.total_cost
        kpis["slot_prices"] = None if ctx.tariff_error else [
            {"t": ctx.problem.slot_to_dt(t).isoformat(), "price": ctx.problem.slot_prices[t],
             "period": ctx.problem.slot_periods[t]}
            for t in range(ctx.problem.horizon_slots)
        ]
        kpis["maintenance"] = [
            {"machine_id": m.id, "start_time": w.start_time, "end_time": w.end_time, "kind": w.kind, "reason": w.reason}
            for m in ctx.machines.values() for w in m.maintenance_windows
            if w.end_time > s.horizon_start and w.start_time < s.horizon_end
        ]
        kpis["off_shift"] = [
            {"machine_id": m.id, "start_time": ctx.problem.slot_to_dt(a), "end_time": ctx.problem.slot_to_dt(b)}
            for m in ctx.problem.machines for a, b in m.off_shift
        ]
        return conflicts, kpis

    def detail(self, schedule_id: int) -> dict:
        s = self.get(schedule_id)
        conflicts, kpis = self.analyse(s)
        out = summary_out(s)
        out["assignments"] = [assignment_out(a) for a in s.assignments]
        out["conflicts"] = [c.to_dict() for c in conflicts]
        out["kpis"] = kpis
        return out

    def active_detail(self) -> dict | None:
        s = self.repo.active()
        return self.detail(s.id) if s else None

    # ------------------------------------------------------------ manual moves
    def _proposal(self, s: Schedule, assignment_id: int, machine_id: int, start: datetime):
        a = self.repo.assignment(s.id, assignment_id)
        if a is None:
            raise NotFoundError(f"Assignment {assignment_id} not found in schedule {s.id}")
        ctx = self.context_for(s)
        p = ctx.problem
        job, machine = p.job(a.order_id), p.machine(machine_id)
        if machine is None:
            raise ValidationFailed(f"Machine {machine_id} not found")
        if machine.machine_type != job.machine_type:
            raise ValidationFailed(f"{machine.code} is type '{machine.machine_type}'; "
                                   f"{job.code} needs '{job.machine_type}'.")
        start_slot = p.dt_to_slot_floor(start)
        d = duration_slots(job, machine, p.slot_minutes)
        power = effective_power_kw(job, machine)
        items = [i for i in self.items(ctx, s) if i.ref != a.id]
        moved = Item(a.id, a.order_id, machine_id, start_slot, start_slot + d, power)
        conflicts = find_conflicts(p, items + [moved])
        relevant = [c for c in conflicts if a.id in c.refs]
        cost = None
        if not ctx.tariff_error and 0 <= start_slot and start_slot + d <= p.horizon_slots:
            cost = round(power * p.slot_hours * sum(p.slot_prices[start_slot:start_slot + d]), 2)
        proposed = {
            "assignment_id": a.id, "order_code": job.code, "machine_id": machine_id, "machine_code": machine.code,
            "start_time": p.slot_to_dt(start_slot), "end_time": p.slot_to_dt(start_slot + d), "power_kw": power,
            "energy_kwh": round(power * p.slot_hours * d, 2), "cost": cost, "previous_cost": a.cost,
        }
        return a, ctx, relevant, proposed

    def validate_move(self, schedule_id: int, assignment_id: int, machine_id: int, start: datetime) -> dict:
        s = self.get(schedule_id)
        _, _, conflicts, proposed = self._proposal(s, assignment_id, machine_id, start)
        errors = [c for c in conflicts if c.severity == "error"]
        return {"valid": not errors, "conflicts": [c.to_dict() for c in conflicts], "proposed": proposed}

    def apply_move(self, schedule_id: int, assignment_id: int, machine_id: int, start: datetime,
                   locked: bool | None) -> dict:
        s = self.get(schedule_id)
        a, ctx, conflicts, proposed = self._proposal(s, assignment_id, machine_id, start)
        errors = [c for c in conflicts if c.severity == "error"]
        if errors:
            raise ValidationFailed("The move violates scheduling constraints", [c.to_dict() for c in errors],
                                   code="move_rejected")
        if proposed["cost"] is None:
            raise ValidationFailed("Cannot price the move: " + (ctx.tariff_error or "outside the horizon"))
        p = ctx.problem
        placements = []
        locked_ids = set()
        for x in s.assignments:
            if x.id == a.id:
                st = p.dt_to_slot_floor(proposed["start_time"])
                en = p.dt_to_slot_floor(proposed["end_time"])
                placements.append(Placement(x.order_id, machine_id, st, en, proposed["power_kw"],
                                            proposed["energy_kwh"], proposed["cost"]))
                if locked if locked is not None else x.locked:
                    locked_ids.add(x.order_id)
            else:
                placements.append(Placement(x.order_id, x.machine_id, p.dt_to_slot_floor(x.start_time),
                                            p.dt_to_slot_ceil(x.end_time), x.power_kw, x.energy_kwh, x.cost,
                                            fixed=x.preserved))
                if x.locked:
                    locked_ids.add(x.order_id)
        old = f"{a.machine.code} {a.start_time:%a %H:%M}"
        new = f"{proposed['machine_code']} {proposed['start_time']:%a %H:%M}"
        sched = persist_schedule(
            self.db, ctx, placements, kind="manual", name=f"Manual adjustment of v{s.version}", parent_id=s.id,
            status_label="manual", activate=s.is_active, locked_job_ids=locked_ids,
            notes=f"{proposed['order_code']} moved from {old} to {new} "
                  f"(cost {a.cost:.2f} → {proposed['cost']:.2f}).",
        )
        ActivityRepository(self.db).log("schedules", "manual_move",
                                        f"v{sched.version}: {proposed['order_code']} moved {old} → {new}", sched.id)
        self.db.commit()
        return self.detail(sched.id)

    def set_lock(self, schedule_id: int, assignment_id: int, locked: bool) -> dict:
        a = self.repo.assignment(schedule_id, assignment_id)
        if a is None:
            raise NotFoundError("Assignment not found")
        a.locked = locked
        ActivityRepository(self.db).log("schedules", "lock",
                                        f"{a.order.code} {'locked' if locked else 'unlocked'} in schedule #{schedule_id}",
                                        schedule_id)
        self.db.commit()
        return assignment_out(a)

    def activate(self, schedule_id: int) -> dict:
        s = self.get(schedule_id)
        self.repo.deactivate_all()
        self.db.flush()
        s.is_active = True
        sync_order_statuses(self.db, s)
        ActivityRepository(self.db).log("schedules", "activated", f"Schedule v{s.version} ({s.kind}) activated", s.id)
        self.db.commit()
        return summary_out(s)


def sync_order_statuses(db: Session, schedule: Schedule) -> None:
    """Pending orders in the active schedule become 'scheduled'; scheduled orders left out return to 'pending'."""
    in_plan = {a.order_id for a in schedule.assignments}
    for o in OrderRepository(db).plannable():
        if o.id in in_plan and o.status == "pending":
            o.status = "scheduled"
        elif o.id not in in_plan and o.status == "scheduled":
            o.status = "pending"


def fmt_slot_window(start: datetime, end: datetime) -> str:
    same_day = start.date() == (end - timedelta(seconds=1)).date()
    return f"{start:%a %d %b %H:%M}–{end:%H:%M}" if same_day else f"{start:%a %d %b %H:%M} – {end:%a %d %b %H:%M}"
