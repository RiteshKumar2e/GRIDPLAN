"""Run the optimizer against live plant data and persist the results."""
from __future__ import annotations

import math
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError
from app.core.logging import get_logger
from app.models import OptimizationRun, Schedule
from app.optimization.evaluation import compare, evaluate
from app.optimization.problem import FixedAssignment, Problem
from app.optimization.solver import STATUS_DESCRIPTIONS, SolveResult, solve
from app.repositories.repos import ActivityRepository, OrderRepository, RunRepository, ScheduleRepository
from app.schemas.planning import OptimizationRequest
from app.services.catalog import now_in_horizon
from app.services.planning_context import UNSET, PlanningContext, build_context, require_settings
from app.services.schedules import persist_schedule, sync_order_statuses

log = get_logger("gridplan.optimization")


@dataclass
class Outcome:
    optimized: SolveResult
    baseline: SolveResult | None
    kpis: dict | None
    baseline_kpis: dict | None
    comparison: dict | None


def optimize_and_compare(problem: Problem, *, time_limit_s: float, allow_partial: bool = True) -> Outcome:
    """Solve for minimum energy cost, then build the energy-agnostic baseline for the same orders.

    The baseline schedules exactly the orders the optimizer scheduled, under the
    same constraints, but minimises total completion time and ignores prices: it
    is what an as-soon-as-possible dispatcher would produce.  The reported saving
    is therefore attributable to tariff-aware timing only.
    """
    opt = solve(problem, objective="energy", allow_partial=allow_partial, time_limit_s=time_limit_s)
    if not opt.has_solution:
        return Outcome(opt, None, None, None, None)
    all_ids = [j.id for j in problem.jobs]
    unscheduled = [u.job_id for u in opt.unscheduled]
    kpis = evaluate(problem, opt.placements, unscheduled, all_ids)
    scheduled = {p.job_id for p in opt.placements if not p.fixed}
    if not scheduled:
        return Outcome(opt, None, kpis, None, None)
    base = solve(problem, objective="completion", allow_partial=False, only_job_ids=scheduled,
                 mandatory_job_ids=scheduled, time_limit_s=min(time_limit_s, 10.0), explain_infeasibility=False)
    if not base.has_solution:
        return Outcome(opt, base, kpis, None, None)
    base_kpis = evaluate(problem, base.placements, unscheduled, all_ids)
    return Outcome(opt, base, kpis, base_kpis, compare(base_kpis, kpis))


def release_connection(db: Session) -> None:
    """Return the session's connection to the pool before a long solve.

    Remote libSQL streams expire when idle; the next statement then checks out
    a fresh (pre-pinged) connection.  Nothing is pending at this point, and
    loaded objects stay usable because sessions use expire_on_commit=False.
    """
    db.commit()


def run_out(run: OptimizationRun) -> dict:
    return {
        **{c.name: getattr(run, c.name) for c in OptimizationRun.__table__.columns if c.name != "best_bound"},
        "status_description": STATUS_DESCRIPTIONS.get(run.solver_status, run.solver_status),
    }


def unscheduled_out(ctx: PlanningContext, res: SolveResult) -> list[dict]:
    return [{"order_id": u.job_id, "order_code": u.code, "reasons": u.reasons} for u in res.unscheduled]


class OptimizationService:
    def __init__(self, db: Session):
        self.db = db
        self.runs = RunRepository(db)

    def get(self, run_id: int) -> OptimizationRun:
        r = self.runs.get(run_id)
        if r is None:
            raise NotFoundError(f"Optimization run {run_id} not found")
        return r

    def preserved_work(self, active: Schedule | None, respect_locked: bool) -> tuple[list[FixedAssignment], set[int]]:
        """Assignments that must not change: in-progress work and (optionally) locked blocks."""
        fixed: list[FixedAssignment] = []
        ids: set[int] = set()
        if active is None:
            return fixed, ids
        settings = require_settings(self.db)
        slot = settings.slot_minutes
        start = settings.horizon_start
        for a in active.assignments:
            o = a.order
            if o.status in ("completed", "cancelled"):
                continue
            reason = "in_progress" if o.status == "in_progress" else "locked" if (respect_locked and a.locked) else None
            if reason:
                s = math.floor((a.start_time - start).total_seconds() / 60 / slot)
                e = math.ceil((a.end_time - start).total_seconds() / 60 / slot)
                fixed.append(FixedAssignment(o.id, a.machine_id, s, e, a.power_kw, reason))
                ids.add(o.id)
        return fixed, ids

    def run(self, req: OptimizationRequest, trigger: str = "manual") -> OptimizationRun:
        settings = require_settings(self.db)
        active = ScheduleRepository(self.db).active()
        fixed, fixed_ids = self.preserved_work(active, req.respect_locked)
        orders = [o for o in OrderRepository(self.db).plannable()
                  if o.id not in fixed_ids and o.status != "in_progress"]
        # New work never starts in the past: the earliest start is "now" clamped into the horizon.
        ctx = build_context(self.db, orders=orders, tariff_profile_id=req.tariff_profile_id,
                            max_power_kw=req.max_power_kw if req.max_power_kw is not None else UNSET, fixed=fixed,
                            earliest_start=now_in_horizon(settings))
        limit = req.time_limit_s or settings.solver_time_limit_s
        release_connection(self.db)
        log.info("optimization started", extra={"jobs": len(ctx.problem.jobs), "fixed": len(fixed), "limit_s": limit})
        out = optimize_and_compare(ctx.problem, time_limit_s=limit, allow_partial=req.allow_partial)
        run = self._record(ctx, out, req.model_dump(), trigger)
        if out.optimized.has_solution:
            self._persist_schedules(ctx, out, run, activate=req.activate, parent_id=active.id if active else None,
                                    locked_ids={f.job_id for f in fixed if f.reason == "locked"})
        ActivityRepository(self.db).log(
            "optimization", "run",
            f"Run #{run.id}: {run.solver_status}, {run.jobs_scheduled}/{run.jobs_total} orders scheduled"
            + (f", cost {run.objective_cost:,.2f} vs baseline {run.baseline_cost:,.2f}" if run.baseline_cost else ""),
            run.id)
        self.db.commit()
        log.info("optimization finished", extra={"run_id": run.id, "status": run.solver_status,
                                                 "ms": run.execution_ms, "saving_pct": run.cost_reduction_pct})
        return run

    def _record(self, ctx: PlanningContext, out: Outcome, params: dict, trigger: str) -> OptimizationRun:
        opt = out.optimized
        cmp = out.comparison or {}
        wall = opt.wall_ms + (out.baseline.wall_ms if out.baseline else 0)
        run = OptimizationRun(
            trigger=trigger, solver_status=opt.status,
            objective_cost=out.kpis["total_cost"] if out.kpis else None,
            baseline_cost=cmp.get("baseline_cost"), cost_difference=cmp.get("cost_difference"),
            cost_reduction_pct=cmp.get("cost_reduction_pct"), execution_ms=wall,
            jobs_total=len(ctx.problem.jobs),
            jobs_scheduled=len(ctx.problem.jobs) - len(opt.unscheduled) if opt.has_solution else 0,
            tariff_profile_id=ctx.tariff.id if ctx.tariff else None,
            parameters={k: (v.isoformat() if hasattr(v, "isoformat") else v) for k, v in params.items()},
            result={
                "status_description": opt.status_description,
                "optimality_gap_pct": opt.optimality_gap_pct,
                "solver_ms": opt.wall_ms,
                "baseline_status": out.baseline.status if out.baseline else None,
                "baseline_ms": out.baseline.wall_ms if out.baseline else None,
                "kpis": out.kpis,
                "baseline_kpis": out.baseline_kpis,
                "comparison": out.comparison,
                "unscheduled": unscheduled_out(ctx, opt),
                "diagnostics": opt.diagnostics,
                "tariff_profile": ctx.tariff.name if ctx.tariff else None,
                "tariff_notes": ctx.tariff_notes,
                "preserved": [{"order_id": f.job_id, "reason": f.reason} for f in ctx.problem.fixed],
                "horizon_start": ctx.problem.horizon_start.isoformat(),
                "horizon_end": ctx.horizon_end.isoformat(),
                "slot_minutes": ctx.problem.slot_minutes,
                "max_power_kw": ctx.problem.max_power_kw,
            },
        )
        self.db.add(run)
        self.db.flush()
        return run

    def _persist_schedules(self, ctx: PlanningContext, out: Outcome, run: OptimizationRun, *, activate: bool,
                           parent_id: int | None, locked_ids: set[int], kind: str = "optimized",
                           name: str | None = None, notes: str | None = None) -> Schedule:
        if out.baseline and out.baseline.has_solution:
            fixed_pl = [p for p in out.optimized.placements if p.fixed]
            base = persist_schedule(
                self.db, ctx, fixed_pl + [p for p in out.baseline.placements if not p.fixed], kind="baseline",
                name=f"Baseline (energy-agnostic) for run #{run.id}", run_id=run.id, parent_id=parent_id,
                status_label=out.baseline.status,
                notes="As-soon-as-possible dispatch of the same orders under the same constraints, ignoring prices.",
            )
            run.baseline_schedule_id = base.id
        sched = persist_schedule(
            self.db, ctx, out.optimized.placements, kind=kind, name=name or f"Optimized schedule (run #{run.id})",
            run_id=run.id, parent_id=parent_id, status_label=out.optimized.status, activate=activate,
            locked_job_ids=locked_ids, notes=notes,
        )
        run.schedule_id = sched.id
        if activate:
            self.db.refresh(sched)
            sync_order_statuses(self.db, sched)
        return sched
