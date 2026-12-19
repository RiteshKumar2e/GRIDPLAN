"""What-if simulation on an in-memory copy of the plant data.

Scenarios never modify orders, machines, tariffs or schedules: both the
reference case and the modified case are solved from the same snapshot and
only the comparison is stored.
"""
from __future__ import annotations

import math
import time
from dataclasses import replace

from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError, ValidationFailed
from app.models import Scenario
from app.optimization.problem import JobSpec, Problem
from app.repositories.repos import ActivityRepository, OrderRepository, ScenarioRepository, ScheduleRepository
from app.schemas.planning import ScenarioModifications, ScenarioRequest
from app.services.catalog import now_in_horizon
from app.services.optimization import OptimizationService, Outcome, optimize_and_compare, release_connection
from app.services.planning_context import build_context, require_settings

SYNTHETIC_JOB_ID = -1

PRESETS = [
    {"key": "peak_up_20", "name": "Peak price +20%", "description": "Peak-period electricity becomes 20% more expensive.",
     "modifications": {"peak_price_change_pct": 20}},
    {"key": "machine_down", "name": "Machine unavailable",
     "description": "One machine is unavailable for the whole horizon.", "modifications": {"unavailable_machine_ids": []},
     "needs": "unavailable_machine_ids"},
    {"key": "urgent_order", "name": "Urgent order added",
     "description": "A critical order arrives with a short deadline.", "modifications": {}, "needs": "urgent_order"},
    {"key": "deadlines_tighter", "name": "Deadlines 12 h earlier",
     "description": "Every delivery deadline moves 12 hours earlier.", "modifications": {"deadline_shift_hours": -12}},
    {"key": "offpeak_cheaper", "name": "Off-peak 25% cheaper",
     "description": "Off-peak electricity becomes 25% cheaper.", "modifications": {"offpeak_price_change_pct": -25}},
]


def apply_modifications(problem: Problem, mods: ScenarioModifications) -> tuple[Problem, list[str]]:
    applied: list[str] = []
    prices = list(problem.slot_prices)
    if mods.peak_price_change_pct:
        f = 1 + mods.peak_price_change_pct / 100
        prices = [p * f if per == "peak" else p for p, per in zip(prices, problem.slot_periods)]
        applied.append(f"Peak prices {mods.peak_price_change_pct:+g}%")
    if mods.offpeak_price_change_pct:
        f = 1 + mods.offpeak_price_change_pct / 100
        prices = [p * f if per == "offpeak" else p for p, per in zip(prices, problem.slot_periods)]
        applied.append(f"Off-peak prices {mods.offpeak_price_change_pct:+g}%")

    machines = list(problem.machines)
    known = {m.id for m in machines}
    for mid in mods.unavailable_machine_ids:
        if mid not in known:
            raise ValidationFailed(f"Machine {mid} does not exist")
    if mods.unavailable_machine_ids:
        down = set(mods.unavailable_machine_ids)
        machines = [replace(m, available=False) if m.id in down else m for m in machines]
        applied.append("Unavailable: " + ", ".join(m.code for m in problem.machines if m.id in down))
    if mods.capacity_change_pct:
        target = set(mods.capacity_machine_ids) or known
        f = 1 + mods.capacity_change_pct / 100
        machines = [replace(m, capacity_per_hour=m.capacity_per_hour * f) if m.id in target else m for m in machines]
        applied.append(f"Capacity {mods.capacity_change_pct:+g}% on "
                       + (", ".join(m.code for m in problem.machines if m.id in target)))

    jobs = list(problem.jobs)
    if mods.deadline_shift_hours:
        shift = round(mods.deadline_shift_hours * 60 / problem.slot_minutes)
        target = set(mods.deadline_shift_order_ids) or {j.id for j in jobs}
        jobs = [replace(j, deadline_slot=j.deadline_slot + shift) if j.id in target else j for j in jobs]
        applied.append(f"Deadlines {mods.deadline_shift_hours:+g} h"
                       + ("" if not mods.deadline_shift_order_ids else f" for {len(target)} order(s)"))
    if mods.urgent_order:
        u = mods.urgent_order
        minutes = lambda dt: (dt - problem.horizon_start).total_seconds() / 60  # noqa: E731
        jobs.append(JobSpec(
            id=SYNTHETIC_JOB_ID, code=u.code, product=u.product_name, quantity=u.quantity,
            processing_minutes=u.processing_minutes, machine_type=u.machine_type, power_kw=u.power_kw,
            priority=u.priority, release_slot=max(0, math.ceil(minutes(u.release_time) / problem.slot_minutes)),
            deadline_slot=math.floor(minutes(u.deadline) / problem.slot_minutes), operation=u.operation,
        ))
        applied.append(f"Urgent order {u.code}: {u.quantity} × {u.product_name}, due {u.deadline:%a %d %b %H:%M}")
    max_power = problem.max_power_kw
    if mods.max_power_kw is not None:
        max_power = mods.max_power_kw
        applied.append(f"Site power limit {mods.max_power_kw:g} kW")
    return problem.copy(slot_prices=prices, machines=machines, jobs=jobs, max_power_kw=max_power), applied


def _case(problem: Problem, out: Outcome) -> dict:
    opt = out.optimized
    return {
        "solver_status": opt.status,
        "status_description": opt.status_description,
        "feasible": opt.has_solution,
        "optimality_gap_pct": opt.optimality_gap_pct,
        "solver_ms": opt.wall_ms,
        "kpis": out.kpis,
        "baseline_kpis": out.baseline_kpis,
        "comparison": out.comparison,
        "unscheduled": [{"order_id": u.job_id, "order_code": u.code, "reasons": u.reasons} for u in opt.unscheduled],
        "diagnostics": opt.diagnostics,
        "placements": [
            {"order_id": p.job_id, "machine_id": p.machine_id, "start_time": problem.slot_to_dt(p.start_slot).isoformat(),
             "end_time": problem.slot_to_dt(p.end_slot).isoformat(), "cost": p.cost, "fixed": p.fixed}
            for p in opt.placements
        ],
    }


def _delta(a: dict | None, b: dict | None, key: str):
    if not a or not b or a.get(key) is None or b.get(key) is None:
        return None
    return round(b[key] - a[key], 2)


class ScenarioService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = ScenarioRepository(db)

    def get(self, scenario_id: int) -> Scenario:
        s = self.repo.get(scenario_id)
        if s is None:
            raise NotFoundError(f"Scenario {scenario_id} not found")
        return s

    def delete(self, scenario_id: int) -> None:
        self.repo.delete(self.get(scenario_id))
        self.db.commit()

    def run(self, req: ScenarioRequest) -> Scenario:
        mods = req.modifications
        if mods == ScenarioModifications():
            raise ValidationFailed("The scenario does not change anything. Choose at least one modification.")
        settings = require_settings(self.db)
        t0 = time.perf_counter()
        opt_service = OptimizationService(self.db)
        fixed, fixed_ids = opt_service.preserved_work(ScheduleRepository(self.db).active(), True)
        orders = [o for o in OrderRepository(self.db).plannable() if o.id not in fixed_ids and o.status != "in_progress"]
        ctx = build_context(self.db, orders=orders, fixed=fixed, earliest_start=now_in_horizon(settings))
        limit = min(req.time_limit_s or settings.solver_time_limit_s, 30.0)
        modified, applied = apply_modifications(ctx.problem, mods)

        release_connection(self.db)
        reference = optimize_and_compare(ctx.problem, time_limit_s=limit)
        simulated = optimize_and_compare(modified, time_limit_s=limit)
        ref_case, sim_case = _case(ctx.problem, reference), _case(modified, simulated)
        rk, sk = ref_case["kpis"], sim_case["kpis"]
        deltas = {k: _delta(rk, sk, k) for k in ("total_cost", "total_energy_kwh", "makespan_hours",
                                                 "average_utilization_pct", "deadline_compliance_pct",
                                                 "jobs_scheduled", "peak_load_kw")}
        result = {
            "is_simulation": True,
            "disclaimer": "Simulated result. No orders, machines, tariffs or schedules were changed.",
            "preset": req.preset,
            "applied": applied,
            "reference": ref_case,
            "simulated": sim_case,
            "deltas": deltas,
            "orders": {str(j.id): {"code": j.code, "product": j.product} for j in modified.jobs},
            "machines": {str(m.id): m.code for m in modified.machines},
            "tariff_profile": ctx.tariff.name if ctx.tariff else None,
        }
        scenario = Scenario(name=req.name, description=req.description, modifications=mods.model_dump(mode="json"),
                            status=sim_case["solver_status"], result=result,
                            execution_ms=int((time.perf_counter() - t0) * 1000))
        self.repo.add(scenario)
        ActivityRepository(self.db).log("scenarios", "simulated",
                                        f"Scenario '{req.name}' simulated ({sim_case['solver_status']})", scenario.id)
        self.db.commit()
        return scenario
