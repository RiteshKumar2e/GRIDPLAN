"""Dynamic rescheduling: apply a plant event, keep committed work, re-optimise the rest."""
from __future__ import annotations

import math
from datetime import datetime

from sqlalchemy.orm import Session

from app.algorithms.conflicts import Item, find_conflicts
from app.core.exceptions import AppError, NotFoundError, ValidationFailed
from app.models import MaintenanceWindow, Order, Schedule
from app.optimization.evaluation import evaluate
from app.optimization.problem import FixedAssignment
from app.optimization.solver import Placement
from app.repositories.repos import ActivityRepository, OrderRepository, ScheduleRepository
from app.schemas.planning import RescheduleRequest
from app.schemas.resources import OrderCreate
from app.services.catalog import MachineService, OrderService, TariffService, now_in_horizon
from app.services.optimization import OptimizationService, optimize_and_compare, release_connection, run_out
from app.services.planning_context import build_context, require_settings
from app.services.schedules import fmt_slot_window


class ReschedulingService:
    def __init__(self, db: Session):
        self.db = db

    # ---------------------------------------------------------------- events
    def apply_event(self, req: RescheduleRequest) -> str | None:
        """Persist the triggering change (it is real plant data, not a simulation)."""
        if req.reason == "machine_unavailable":
            ev = req.machine_unavailable
            m = MachineService(self.db).get(ev.machine_id)
            if ev.end_time <= ev.start_time:
                raise ValidationFailed("end_time must be after start_time")
            self.db.add(MaintenanceWindow(machine_id=m.id, start_time=ev.start_time, end_time=ev.end_time,
                                          kind="breakdown", reason=ev.reason))
            msg = f"{m.code} unavailable {fmt_slot_window(ev.start_time, ev.end_time)}"
        elif req.reason == "urgent_order":
            ev = req.urgent_order
            order = OrderService(self.db).create(OrderCreate(**ev.model_dump(), status="pending"))
            msg = f"Urgent order {order.code} added ({order.quantity} × {order.product_name}, due {order.deadline:%a %H:%M})"
        elif req.reason == "deadline_change":
            ev = req.deadline_change
            o = OrderService(self.db).get(ev.order_id)
            if ev.deadline <= o.release_time:
                raise ValidationFailed("The new deadline must be after the order's release time")
            msg = f"{o.code} deadline {o.deadline:%a %H:%M} → {ev.deadline:%a %H:%M}"
            o.deadline = ev.deadline
        elif req.reason == "capacity_change":
            ev = req.capacity_change
            m = MachineService(self.db).get(ev.machine_id)
            msg = f"{m.code} capacity {m.capacity_per_hour:g} → {ev.capacity_per_hour:g} units/h"
            m.capacity_per_hour = ev.capacity_per_hour
        elif req.reason == "tariff_change":
            p = TariffService(self.db).activate(req.tariff_change.tariff_profile_id)
            msg = f"Tariff profile '{p.name}' activated"
        else:
            return None
        ActivityRepository(self.db).log("rescheduling", req.reason, msg)
        # Commit before solving: a remote write transaction must not stay open for the solve.
        self.db.commit()
        return msg

    # ---------------------------------------------------------------- run
    def run(self, req: RescheduleRequest) -> dict:
        settings = require_settings(self.db)
        previous = ScheduleRepository(self.db).active()
        if previous is None:
            raise AppError("There is no active schedule to revise. Run an optimization first.", code="no_active_schedule")
        prev_rows = [(a.id, a.order_id, a.machine_id, a.start_time, a.end_time, a.power_kw, a.cost, a.locked)
                     for a in previous.assignments]
        prev_id = previous.id

        event = self.apply_event(req)
        self.db.expire_all()
        previous = ScheduleRepository(self.db).with_assignments(prev_id)

        freeze = req.freeze_until or now_in_horizon(settings)
        if freeze < settings.horizon_start:
            freeze = settings.horizon_start
        start, slot = settings.horizon_start, settings.slot_minutes
        to_slot_f = lambda dt: math.floor((dt - start).total_seconds() / 60 / slot)  # noqa: E731
        to_slot_c = lambda dt: math.ceil((dt - start).total_seconds() / 60 / slot)  # noqa: E731

        # Machine availability after the event (breakdowns may interrupt running work).
        machines = {m.id: m for m in MachineService(self.db).repo.all()}

        def interrupted(machine_id: int, a_start: datetime, a_end: datetime) -> bool:
            m = machines.get(machine_id)
            if m is None or m.status != "active":
                return True
            return any(w.start_time < a_end and a_start < w.end_time for w in m.maintenance_windows)

        fixed: list[FixedAssignment] = []
        preserved_reason: dict[int, str] = {}
        notes: list[str] = []
        for a in previous.assignments:
            o: Order = a.order
            if o.status == "cancelled":
                continue
            if o.status == "completed" or a.end_time <= freeze:
                reason = "completed"
            elif a.start_time < freeze:
                reason = "in_progress"
            elif a.locked:
                reason = "locked"
            else:
                continue
            if reason in ("in_progress", "locked") and interrupted(a.machine_id, a.start_time, a.end_time):
                notes.append(f"{o.code} on {a.machine.code} is interrupted by the event and will be re-planned in full.")
                continue
            fixed.append(FixedAssignment(o.id, a.machine_id, to_slot_f(a.start_time), to_slot_c(a.end_time),
                                         a.power_kw, reason))
            preserved_reason[o.id] = reason

        orders = [o for o in OrderRepository(self.db).plannable() if o.id not in preserved_reason]
        ctx = build_context(self.db, orders=orders, fixed=fixed, earliest_start=freeze)
        limit = req.time_limit_s or settings.solver_time_limit_s
        release_connection(self.db)
        out = optimize_and_compare(ctx.problem, time_limit_s=limit, allow_partial=True)

        # What would the previous plan cost and break under the new conditions?
        prev_ctx = build_context(self.db, orders=list({a.order_id: a.order for a in previous.assignments}.values()),
                                 require_tariff=False)
        prev_items = [Item(rid, oid, mid, prev_ctx.problem.dt_to_slot_floor(s), prev_ctx.problem.dt_to_slot_ceil(e),
                           pw, fixed=preserved_reason.get(oid) == "completed")
                      for rid, oid, mid, s, e, pw, _c, _l in prev_rows if oid in prev_ctx.orders]
        prev_conflicts = [c for c in find_conflicts(prev_ctx.problem, prev_items) if c.severity == "error"]
        prev_cost_now = None
        if not prev_ctx.tariff_error:
            prev_cost_now = evaluate(prev_ctx.problem, [Placement(i.job_id, i.machine_id, i.start_slot, i.end_slot,
                                                                  i.power_kw) for i in prev_items])["total_cost"]

        opt_service = OptimizationService(self.db)
        params = req.model_dump(mode="json")
        params["freeze_until"] = freeze.isoformat()
        run = opt_service._record(ctx, out, params, trigger="reschedule")
        run.result = {**run.result, "event": event, "interruptions": notes, "previous_schedule_id": prev_id}
        new_sched = None
        if out.optimized.has_solution:
            new_sched = opt_service._persist_schedules(
                ctx, out, run, activate=True, parent_id=prev_id, kind="rescheduled",
                locked_ids={f.job_id for f in fixed if f.reason == "locked"},
                name=f"Rescheduled after {req.reason.replace('_', ' ')} (run #{run.id})",
                notes=event,
            )
        changes = self._diff(ctx, previous, out, preserved_reason, freeze, machines)
        summary = self._summary(changes, out, prev_cost_now, len(prev_conflicts), event, notes)
        run.result = {**run.result, "changes": changes, "summary": summary}
        ActivityRepository(self.db).log("rescheduling", "run",
                                        f"Reschedule run #{run.id} ({req.reason}): {summary[0] if summary else run.solver_status}",
                                        run.id)
        self.db.commit()
        return {
            "run": run_out(run), "previous_schedule_id": prev_id, "new_schedule_id": new_sched.id if new_sched else None,
            "event_applied": event, "freeze_until": freeze, "previous_plan_cost_now": prev_cost_now,
            "previous_plan_conflicts": len(prev_conflicts),
            "new_cost": out.kpis["total_cost"] if out.kpis else None, "changes": changes, "summary": summary,
        }

    # ---------------------------------------------------------------- diff
    def _diff(self, ctx, previous: Schedule, out, preserved: dict[int, str], freeze: datetime, machines) -> list[dict]:
        p = ctx.problem
        before = {a.order_id: a for a in previous.assignments}
        after = {pl.job_id: pl for pl in out.optimized.placements} if out.optimized.has_solution else {}
        unsched = {u.job_id: u for u in out.optimized.unscheduled}
        orders = {o.id: o for o in OrderRepository(self.db).list()}
        changes = []

        def snap(machine_id, s, e, cost):
            return {"machine_id": machine_id, "machine_code": machines[machine_id].code if machine_id in machines else "?",
                    "start_time": s.isoformat(), "end_time": e.isoformat(), "cost": round(cost, 2)}

        for oid in sorted(set(before) | set(after) | set(unsched), key=lambda i: orders[i].code if i in orders else ""):
            o = orders.get(oid)
            if o is None:
                continue
            b = before.get(oid)
            a = after.get(oid)
            bsnap = snap(b.machine_id, b.start_time, b.end_time, b.cost) if b else None
            asnap = snap(a.machine_id, p.slot_to_dt(a.start_slot), p.slot_to_dt(a.end_slot), a.cost) if a else None
            if oid in preserved:
                label = {"completed": "already finished before the freeze time", "in_progress": "already running",
                         "locked": "locked by the planner"}[preserved[oid]]
                changes.append({"order_id": oid, "order_code": o.code, "change": "preserved", "before": bsnap,
                                "after": asnap or bsnap, "explanation": f"Kept unchanged: {label}."})
                continue
            if a is None:
                reasons = "; ".join(unsched[oid].reasons) if oid in unsched else "not part of the new plan"
                changes.append({"order_id": oid, "order_code": o.code, "change": "dropped", "before": bsnap,
                                "after": None, "explanation": f"Could not be scheduled: {reasons}."})
                continue
            if b is None:
                changes.append({"order_id": oid, "order_code": o.code, "change": "new", "before": None, "after": asnap,
                                "explanation": f"Scheduled on {asnap['machine_code']} "
                                               f"{fmt_slot_window(p.slot_to_dt(a.start_slot), p.slot_to_dt(a.end_slot))}."})
                continue
            same_machine = b.machine_id == a.machine_id
            same_time = b.start_time == p.slot_to_dt(a.start_slot)
            if same_machine and same_time:
                changes.append({"order_id": oid, "order_code": o.code, "change": "unchanged", "before": bsnap,
                                "after": asnap, "explanation": "Same machine and time as before."})
                continue
            why = []
            bm = machines.get(b.machine_id)
            if bm is not None and (bm.status != "active" or any(
                    w.start_time < b.end_time and b.start_time < w.end_time for w in bm.maintenance_windows)):
                why.append(f"{bm.code} is no longer available in the original slot")
            if b.start_time < freeze:
                why.append("its original start is before the freeze time")
            if b.end_time > o.deadline:
                why.append("the original slot now misses the deadline")
            delta = a.cost - b.cost
            why.append(f"energy cost {b.cost:,.2f} → {a.cost:,.2f} ({'+' if delta >= 0 else ''}{delta:,.2f})")
            kind = "moved" if same_machine else "reassigned"
            verb = (f"Moved on {asnap['machine_code']}" if same_machine
                    else f"Reassigned {bsnap['machine_code']} → {asnap['machine_code']}")
            changes.append({"order_id": oid, "order_code": o.code, "change": kind, "before": bsnap, "after": asnap,
                            "explanation": f"{verb}: {fmt_slot_window(b.start_time, b.end_time)} → "
                                           f"{fmt_slot_window(p.slot_to_dt(a.start_slot), p.slot_to_dt(a.end_slot))}; "
                                           + "; ".join(why) + "."})
        return changes

    @staticmethod
    def _summary(changes, out, prev_cost_now, prev_conflicts, event, notes) -> list[str]:
        counts: dict[str, int] = {}
        for c in changes:
            counts[c["change"]] = counts.get(c["change"], 0) + 1
        lines = []
        if not out.optimized.has_solution:
            lines.append(f"Solver status {out.optimized.status}: no revised schedule was produced.")
            lines.extend(out.optimized.diagnostics)
            return lines
        parts = [f"{n} {k}" for k, n in sorted(counts.items())]
        lines.append(f"Solver status {out.optimized.status}; " + ", ".join(parts) + ".")
        if event:
            lines.append(f"Event applied: {event}.")
        if prev_conflicts:
            lines.append(f"The previous plan had {prev_conflicts} constraint violation(s) under the new conditions.")
        if prev_cost_now is not None and out.kpis:
            d = out.kpis["total_cost"] - prev_cost_now
            lines.append(f"Previous plan priced at current tariffs: {prev_cost_now:,.2f}; revised plan: "
                         f"{out.kpis['total_cost']:,.2f} ({'+' if d >= 0 else ''}{d:,.2f}).")
        lines.extend(notes)
        return lines
