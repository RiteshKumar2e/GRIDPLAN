"""Validate a concrete schedule against the current constraints.

Used for manual Gantt adjustments (a move is rejected when it creates an
error-level conflict) and to highlight conflicts in stored schedules after
plant data changes (new maintenance, machine offline, tighter deadlines, ...).
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field

from app.optimization.problem import Problem, duration_slots, effective_power_kw


@dataclass
class Item:
    """A scheduled block; ``ref`` is the caller's identifier (assignment id)."""

    ref: int
    job_id: int
    machine_id: int
    start_slot: int
    end_slot: int
    power_kw: float
    fixed: bool = False


@dataclass
class Conflict:
    type: str
    severity: str  # error | warning
    message: str
    refs: list[int] = field(default_factory=list)

    def to_dict(self) -> dict:
        return asdict(self)


def _fmt(problem: Problem, slot: int) -> str:
    return problem.slot_to_dt(slot).strftime("%a %d %b %H:%M")


def find_conflicts(problem: Problem, items: list[Item], *, check_duration: bool = True) -> list[Conflict]:
    out: list[Conflict] = []
    jobs = {j.id: j for j in problem.jobs}
    H = problem.horizon_slots

    for it in items:
        m = problem.machine(it.machine_id)
        job = jobs.get(it.job_id)
        label = job.code if job else f"order #{it.job_id}"
        if m is None:
            out.append(Conflict("machine_missing", "error", f"{label}: machine no longer exists.", [it.ref]))
            continue
        if it.start_slot < 0 or it.end_slot > H:
            out.append(Conflict("horizon", "warning", f"{label} lies partly outside the planning horizon.", [it.ref]))
        if it.fixed:
            continue  # completed/preserved work only participates in overlap and power checks
        if not m.available:
            out.append(Conflict("machine_unavailable", "error", f"{label}: {m.code} is offline or under maintenance.",
                                [it.ref]))
        for a, b in m.maintenance:
            if it.start_slot < b and a < it.end_slot:
                out.append(Conflict("maintenance", "error",
                                    f"{label} overlaps maintenance on {m.code} ({_fmt(problem, a)} – {_fmt(problem, b)}).",
                                    [it.ref]))
                break
        for a, b in m.off_shift:
            if it.start_slot < b and a < it.end_slot:
                out.append(Conflict("operating_hours", "error",
                                    f"{label} runs outside the operating hours of {m.code}.", [it.ref]))
                break
        if job is None:
            continue
        if m.machine_type != job.machine_type:
            out.append(Conflict("incompatible_machine", "error",
                                f"{label} needs a '{job.machine_type}' machine, {m.code} is '{m.machine_type}'.", [it.ref]))
        elif job.required_machine_id is not None and job.required_machine_id != m.id:
            out.append(Conflict("incompatible_machine", "error", f"{label} is restricted to another machine.", [it.ref]))
        elif job.operation and job.operation not in m.operations:
            out.append(Conflict("incompatible_machine", "error",
                                f"{m.code} does not support operation '{job.operation}' required by {label}.", [it.ref]))
        if it.start_slot < job.release_slot:
            out.append(Conflict("release", "error", f"{label} starts before its release time.", [it.ref]))
        if it.end_slot > job.deadline_slot:
            hours = (it.end_slot - job.deadline_slot) * problem.slot_minutes / 60
            out.append(Conflict("deadline", "error", f"{label} finishes {hours:.1f} h after its deadline.", [it.ref]))
        if check_duration and m.machine_type == job.machine_type:
            need = duration_slots(job, m, problem.slot_minutes)
            if it.end_slot - it.start_slot < need:
                out.append(Conflict("capacity", "error",
                                    f"{label} needs {need * problem.slot_minutes / 60:.1f} h on {m.code} to produce "
                                    f"{job.quantity} units at {m.capacity_per_hour:g}/h.", [it.ref]))

    # Overlaps on the same machine.
    by_machine: dict[int, list[Item]] = {}
    for it in items:
        by_machine.setdefault(it.machine_id, []).append(it)
    for mid, its in by_machine.items():
        its.sort(key=lambda i: i.start_slot)
        for i, a in enumerate(its):
            for b in its[i + 1:]:
                if b.start_slot >= a.end_slot:
                    break
                m = problem.machine(mid)
                ja, jb = jobs.get(a.job_id), jobs.get(b.job_id)
                out.append(Conflict("overlap", "error",
                                    f"{ja.code if ja else a.job_id} and {jb.code if jb else b.job_id} overlap on "
                                    f"{m.code if m else mid}.", [a.ref, b.ref]))

    # Dependencies.
    by_job = {it.job_id: it for it in items}
    for it in items:
        job = jobs.get(it.job_id)
        if not job:
            continue
        for pred in job.predecessors:
            p = by_job.get(pred)
            if p and it.start_slot < p.end_slot:
                pj = jobs.get(pred)
                out.append(Conflict("dependency", "error",
                                    f"{job.code} starts before its predecessor {pj.code if pj else pred} finishes.",
                                    [it.ref, p.ref]))

    # Site power limit.
    if problem.max_power_kw is not None:
        load = [0.0] * H
        contributors: list[set[int]] = [set() for _ in range(H)]
        for it in items:
            for t in range(max(it.start_slot, 0), min(it.end_slot, H)):
                load[t] += it.power_kw
                contributors[t].add(it.ref)
        over = [t for t in range(H) if load[t] > problem.max_power_kw + 1e-9]
        if over:
            refs = sorted(set().union(*(contributors[t] for t in over)))
            out.append(Conflict("power_limit", "error",
                                f"Site load reaches {max(load):.1f} kW from {_fmt(problem, over[0])}, above the "
                                f"{problem.max_power_kw:.1f} kW limit.", refs))
    return out


def item_power(problem: Problem, job_id: int, machine_id: int, default: float) -> float:
    job, m = problem.job(job_id), problem.machine(machine_id)
    return effective_power_kw(job, m) if job and m else default
