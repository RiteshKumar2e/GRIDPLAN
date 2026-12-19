"""Evaluate any schedule (optimized, baseline, manual) against a problem.

All reported KPIs are computed from the actual placements and tariff data;
nothing here is estimated or hard-coded.
"""
from __future__ import annotations

from dataclasses import dataclass

from app.optimization.problem import Problem
from app.optimization.solver import Placement


@dataclass
class MachineUtilization:
    machine_id: int
    code: str
    busy_hours: float
    available_hours: float
    utilization_pct: float


def available_slots(problem: Problem, machine_id: int) -> int:
    m = problem.machine(machine_id)
    if m is None or not m.available:
        return 0
    blocked = [False] * problem.horizon_slots
    for a, b in m.blocked:
        for t in range(max(a, 0), min(b, problem.horizon_slots)):
            blocked[t] = True
    return problem.horizon_slots - sum(blocked)


def load_profile(problem: Problem, placements: list[Placement]) -> list[float]:
    load = [0.0] * problem.horizon_slots
    for p in placements:
        for t in range(max(p.start_slot, 0), min(p.end_slot, problem.horizon_slots)):
            load[t] += p.power_kw
    return load


def evaluate(problem: Problem, placements: list[Placement], unscheduled_job_ids: list[int] | None = None,
             all_job_ids: list[int] | None = None) -> dict:
    h = problem.slot_hours
    H = problem.horizon_slots
    cost_by_period = {"peak": 0.0, "normal": 0.0, "offpeak": 0.0}
    energy_by_period = {"peak": 0.0, "normal": 0.0, "offpeak": 0.0}
    for p in placements:
        for t in range(max(p.start_slot, 0), min(p.end_slot, H)):
            kwh = p.power_kw * h
            period = problem.slot_periods[t]
            energy_by_period[period] += kwh
            cost_by_period[period] += kwh * problem.slot_prices[t]

    load = load_profile(problem, placements)
    total_cost = sum(cost_by_period.values())
    total_energy = sum(energy_by_period.values())

    jobs_by_id = {j.id: j for j in problem.jobs}
    all_ids = set(all_job_ids) if all_job_ids is not None else set(jobs_by_id) | {p.job_id for p in placements}
    unscheduled = set(unscheduled_job_ids or []) | (all_ids - {p.job_id for p in placements})
    on_time = late = 0
    lateness = []
    for p in placements:
        job = jobs_by_id.get(p.job_id)
        if job is None:
            continue  # preserved work for orders outside the problem
        if p.end_slot <= job.deadline_slot:
            on_time += 1
        else:
            late += 1
            lateness.append((p.end_slot - job.deadline_slot) * problem.slot_minutes / 60)
    considered = on_time + late + len(unscheduled & set(jobs_by_id))

    util = []
    for m in problem.machines:
        busy = sum(p.end_slot - p.start_slot for p in placements if p.machine_id == m.id) * h
        avail = available_slots(problem, m.id) * h
        util.append(MachineUtilization(m.id, m.code, round(busy, 2), round(avail, 2),
                                       round(busy / avail * 100, 2) if avail else 0.0))
    total_busy = sum(u.busy_hours for u in util)
    total_avail = sum(u.available_hours for u in util)

    makespan_slot = max((p.end_slot for p in placements), default=0)
    peak_share = cost_by_period["peak"] / total_cost * 100 if total_cost else 0.0
    return {
        "total_cost": round(total_cost, 2),
        "total_energy_kwh": round(total_energy, 2),
        "average_price_per_kwh": round(total_cost / total_energy, 4) if total_energy else None,
        "cost_by_period": {k: round(v, 2) for k, v in cost_by_period.items()},
        "energy_by_period": {k: round(v, 2) for k, v in energy_by_period.items()},
        "peak_period_cost_share_pct": round(peak_share, 2),
        "peak_load_kw": round(max(load, default=0.0), 2),
        "max_power_kw": problem.max_power_kw,
        "makespan_hours": round(makespan_slot * h, 2),
        "completion_time": problem.slot_to_dt(makespan_slot).isoformat() if placements else None,
        "jobs_considered": considered,
        "jobs_scheduled": len({p.job_id for p in placements if p.job_id in jobs_by_id}),
        "jobs_unscheduled": len(unscheduled & set(jobs_by_id)),
        "on_time": on_time,
        "late": late,
        "deadline_compliance_pct": round(on_time / considered * 100, 2) if considered else 100.0,
        "average_lateness_hours": round(sum(lateness) / len(lateness), 2) if lateness else 0.0,
        "machine_utilization": [u.__dict__ for u in util],
        "average_utilization_pct": round(total_busy / total_avail * 100, 2) if total_avail else 0.0,
    }


def compare(baseline: dict, optimized: dict) -> dict:
    """Cost difference between an energy-agnostic baseline and the optimized plan."""
    b, o = baseline["total_cost"], optimized["total_cost"]
    diff = round(b - o, 2)
    pct = round(diff / b * 100, 2) if b > 0 else None
    return {"baseline_cost": b, "optimized_cost": o, "cost_difference": diff, "cost_reduction_pct": pct}
