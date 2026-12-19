"""CP-SAT production scheduling model.

Decision variables (for every job j and every machine m it may run on)

    x[j,m]  ∈ {0,1}   job j runs on machine m
    s[j,m]  ∈ ℤ       start slot of job j on m, within [release_j, deadline_j - d[j,m]]
    I[j,m]            optional interval [s, s + d[j,m]) present iff x[j,m]

Objective (energy mode)

    minimise  Σ_j,t  P(j) · E(t) · x(j,t)            (the IND03 cost function)

The time-indexed indicator x(j,t) is not materialised.  Because a job runs
without interruption, Σ_t E(t)·x(j,t) equals PrefixE[s+d] − PrefixE[s], so the
cost of each candidate start is precomputed and linked to s[j,m] with an
Element constraint.  This is the same objective, solved exactly, with far fewer
variables.  When ``allow_partial`` is set, a lexicographically dominant penalty
(weighted by priority) is added for every job left unscheduled, so the solver
first schedules as many (high-priority) orders as possible and then minimises
cost.

Constraints

    1  deadlines            s + d ≤ deadline           (start-variable domain)
    2  machine availability daily operating windows are fixed blocked intervals
    3  machine capacity     d[j,m] ≥ quantity / capacity_per_hour
    4  job duration         interval length d[j,m]
    5  non-overlap          NoOverlap per machine
    6  maintenance          maintenance windows are fixed blocked intervals
    7  max power            Cumulative over all running jobs ≤ site limit
    8  dependencies         start_j ≥ end_p   and   scheduled_j ≤ scheduled_p
    9  quantities           Σ_m x[j,m] = 1 for scheduled jobs (whole quantity)
    10 release times        s ≥ release                 (start-variable domain)
"""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from itertools import accumulate

from ortools.sat.python import cp_model

from app.optimization.problem import (
    PRIORITY_WEIGHT,
    Problem,
    duration_slots,
    effective_power_kw,
    ineligibility_reason,
    start_window,
)

COST_SCALE = 1000  # integer cost units = currency / 1000
POWER_SCALE = 10  # 0.1 kW resolution for the cumulative constraint

STATUS_NAMES = {
    cp_model.OPTIMAL: "optimal",
    cp_model.FEASIBLE: "feasible",
    cp_model.INFEASIBLE: "infeasible",
    cp_model.MODEL_INVALID: "model_invalid",
    cp_model.UNKNOWN: "unknown",
}

STATUS_DESCRIPTIONS = {
    "optimal": "Proven optimal: no schedule satisfying all constraints has a lower objective.",
    "feasible": "Feasible but not proven optimal: the solver stopped at the time limit with a valid schedule.",
    "infeasible": "Infeasible: no schedule satisfies all hard constraints.",
    "model_invalid": "The optimization model was invalid.",
    "unknown": "Unknown: the time limit was reached before any feasible schedule was found.",
    "trivial": "Nothing to schedule.",
}


@dataclass
class Placement:
    job_id: int
    machine_id: int
    start_slot: int
    end_slot: int
    power_kw: float
    energy_kwh: float = 0.0
    cost: float = 0.0
    fixed: bool = False
    fixed_reason: str | None = None


@dataclass
class UnscheduledJob:
    job_id: int
    code: str
    reasons: list[str]


@dataclass
class SolveResult:
    status: str
    objective: str
    placements: list[Placement] = field(default_factory=list)
    unscheduled: list[UnscheduledJob] = field(default_factory=list)
    total_cost: float | None = None
    optimality_gap_pct: float | None = None
    wall_ms: int = 0
    diagnostics: list[str] = field(default_factory=list)
    jobs_total: int = 0

    @property
    def has_solution(self) -> bool:
        return self.status in ("optimal", "feasible", "trivial")

    @property
    def status_description(self) -> str:
        return STATUS_DESCRIPTIONS.get(self.status, self.status)


def _prefix(prices: list[float]) -> list[float]:
    return [0.0, *accumulate(prices)]


def _overlaps(a: tuple[int, int], b: tuple[int, int]) -> bool:
    return a[0] < b[1] and b[0] < a[1]


def precheck(problem: Problem) -> tuple[dict[int, list[int]], dict[int, list[str]], list[str]]:
    """Eligible machines per job, reasons for ineligible jobs, and structural issues."""
    eligible: dict[int, list[int]] = {}
    reasons: dict[int, list[str]] = {}
    issues: list[str] = []
    for job in problem.jobs:
        ok: list[int] = []
        why: list[str] = []
        for m in problem.machines:
            r = ineligibility_reason(job, m, problem)
            if r is None:
                ok.append(m.id)
            elif m.machine_type == job.machine_type or not why:
                why.append(r)
        if job.deadline_slot <= max(job.release_slot, 0):
            why.insert(0, "deadline is not after the release time within the planning horizon")
        if not any(m.machine_type == job.machine_type for m in problem.machines):
            why = [f"no machine of type '{job.machine_type}' exists"]
        eligible[job.id] = ok
        if not ok:
            reasons[job.id] = why or ["no compatible machine"]

    # Fixed assignments must not collide with blocked time or each other.
    by_machine: dict[int, list] = {}
    for f in problem.fixed:
        by_machine.setdefault(f.machine_id, []).append(f)
        m = problem.machine(f.machine_id)
        if m is None:
            continue
        for b in m.maintenance:
            if _overlaps((f.start_slot, f.end_slot), b):
                issues.append(
                    f"Preserved assignment of job #{f.job_id} ({f.reason}) on {m.code} overlaps a maintenance window "
                    f"starting {problem.slot_to_dt(b[0]):%a %d %b %H:%M}."
                )
    for mid, fs in by_machine.items():
        fs.sort(key=lambda f: f.start_slot)
        for a, b in zip(fs, fs[1:]):
            if a.end_slot > b.start_slot:
                issues.append(f"Preserved assignments of jobs #{a.job_id} and #{b.job_id} overlap on machine {mid}.")
    if problem.max_power_kw is not None and problem.fixed:
        load = [0.0] * max(problem.horizon_slots, 1)
        for f in problem.fixed:
            for t in range(max(f.start_slot, 0), min(f.end_slot, problem.horizon_slots)):
                load[t] += f.power_kw
        if max(load) > problem.max_power_kw + 1e-9:
            issues.append(
                f"Preserved assignments alone draw {max(load):.1f} kW, above the {problem.max_power_kw:.1f} kW site limit."
            )
    return eligible, reasons, issues


def solve(
    problem: Problem,
    *,
    objective: str = "energy",
    allow_partial: bool = True,
    time_limit_s: float = 10.0,
    mandatory_job_ids: set[int] | None = None,
    only_job_ids: set[int] | None = None,
    workers: int = 8,
    explain_infeasibility: bool = True,
    warm_start: bool = True,
) -> SolveResult:
    """Solve the scheduling problem.

    objective = "energy"     minimise electricity cost (GRIDPLAN optimization)
    objective = "completion" minimise Σ completion times, ignoring prices
                             (energy-agnostic baseline used for comparison)
    """
    t0 = time.perf_counter()
    H = problem.horizon_slots
    jobs = [j for j in problem.jobs if only_job_ids is None or j.id in only_job_ids]
    job_ids = {j.id for j in jobs}
    fixed_ids = {f.job_id for f in problem.fixed}
    result = SolveResult(status="unknown", objective=objective, jobs_total=len(jobs))

    eligible, ineligible_reasons, issues = precheck(problem)
    result.diagnostics.extend(issues)

    prefix = _prefix(problem.slot_prices)
    h = problem.slot_hours

    # Fixed placements (completed, in progress or locked work) are constants.
    fixed_placements = []
    for f in problem.fixed:
        e = f.power_kw * h * (f.end_slot - f.start_slot)
        c = f.power_kw * h * (prefix[min(f.end_slot, H)] - prefix[max(min(f.start_slot, H), 0)])
        fixed_placements.append(Placement(f.job_id, f.machine_id, f.start_slot, f.end_slot, f.power_kw,
                                          round(e, 4), round(c, 4), True, f.reason))

    if not jobs:
        result.status = "trivial"
        result.placements = fixed_placements
        result.total_cost = round(sum(p.cost for p in fixed_placements), 4)
        result.wall_ms = int((time.perf_counter() - t0) * 1000)
        return result

    if issues:
        result.status = "infeasible"
        result.placements = []
        result.unscheduled = [UnscheduledJob(j.id, j.code, ["preserved work conflicts with constraints"]) for j in jobs]
        result.wall_ms = int((time.perf_counter() - t0) * 1000)
        return result

    model = cp_model.CpModel()
    machine_intervals: dict[int, list] = {m.id: [] for m in problem.machines}
    power_intervals: list = []
    power_demands: list[int] = []
    cost_terms = []
    penalty_terms = []
    completion_terms = []
    sched: dict[int, cp_model.IntVar] = {}
    start_v: dict[int, cp_model.IntVar] = {}
    end_v: dict[int, cp_model.IntVar] = {}
    options: dict[int, list[tuple[int, cp_model.IntVar, cp_model.IntVar, int, float]]] = {}
    max_cost_total = 0

    for job in jobs:
        ms = eligible.get(job.id, [])
        sj = model.NewBoolVar(f"sched_{job.id}")
        sched[job.id] = sj
        start_v[job.id] = model.NewIntVar(0, H, f"start_{job.id}")
        end_v[job.id] = model.NewIntVar(0, H, f"end_{job.id}")
        options[job.id] = []
        lits = []
        for mid in ms:
            m = problem.machine(mid)
            d = duration_slots(job, m, problem.slot_minutes)
            es, ls = start_window(job, m, problem)
            p_kw = effective_power_kw(job, m)
            x = model.NewBoolVar(f"x_{job.id}_{mid}")
            s = model.NewIntVar(es, ls, f"s_{job.id}_{mid}")
            iv = model.NewOptionalIntervalVar(s, d, s + d, x, f"iv_{job.id}_{mid}")
            machine_intervals[mid].append(iv)
            if problem.max_power_kw is not None:
                power_intervals.append(iv)
                power_demands.append(int(round(p_kw * POWER_SCALE)))
            model.Add(start_v[job.id] == s).OnlyEnforceIf(x)
            model.Add(end_v[job.id] == s + d).OnlyEnforceIf(x)
            if objective == "energy":
                table = [int(round(COST_SCALE * p_kw * h * (prefix[t + d] - prefix[t]))) for t in range(ls + 1)]
                window = table[es:]
                c = model.NewIntVar(min(window), max(window), f"c_{job.id}_{mid}")
                model.AddElement(s, table, c)
                eff = model.NewIntVar(0, max(window), f"e_{job.id}_{mid}")
                model.Add(eff == c).OnlyEnforceIf(x)
                model.Add(eff == 0).OnlyEnforceIf(x.Not())
                cost_terms.append(eff)
                max_cost_total += max(window)
            lits.append(x)
            options[job.id].append((mid, x, s, d, p_kw))
        if lits:
            model.Add(sum(lits) == sj)
        else:
            model.Add(sj == 0)
        model.Add(start_v[job.id] == 0).OnlyEnforceIf(sj.Not())
        model.Add(end_v[job.id] == 0).OnlyEnforceIf(sj.Not())
        mandatory = (not allow_partial) or (mandatory_job_ids is not None and job.id in mandatory_job_ids)
        if mandatory:
            model.Add(sj == 1)
        penalty_terms.append((PRIORITY_WEIGHT.get(job.priority, 1), sj))
        completion_terms.append(end_v[job.id])

    # Production dependencies.
    fixed_end = {f.job_id: f.end_slot for f in problem.fixed}
    for job in jobs:
        for pred in job.predecessors:
            if pred in job_ids:
                model.Add(sched[job.id] <= sched[pred])
                model.Add(start_v[job.id] >= end_v[pred]).OnlyEnforceIf(sched[job.id])
            elif pred in fixed_ids:
                model.Add(start_v[job.id] >= fixed_end[pred]).OnlyEnforceIf(sched[job.id])
            # Predecessors outside the plan (completed orders) impose no constraint.

    # Machine availability, maintenance and preserved work: fixed intervals.
    for m in problem.machines:
        for a, b in m.blocked:
            a, b = max(a, 0), min(b, H)
            if b > a:
                machine_intervals[m.id].append(model.NewIntervalVar(a, b - a, b, f"blk_{m.id}_{a}"))
    for f in problem.fixed:
        a, b = max(f.start_slot, 0), min(f.end_slot, H)
        if b <= a:
            continue
        iv = model.NewIntervalVar(a, b - a, b, f"fix_{f.job_id}")
        if f.machine_id in machine_intervals:
            machine_intervals[f.machine_id].append(iv)
        if problem.max_power_kw is not None:
            power_intervals.append(iv)
            power_demands.append(int(round(f.power_kw * POWER_SCALE)))

    for ivs in machine_intervals.values():
        if len(ivs) > 1:
            model.AddNoOverlap(ivs)
    if problem.max_power_kw is not None and power_intervals:
        model.AddCumulative(power_intervals, power_demands, int(round(problem.max_power_kw * POWER_SCALE)))

    # Objective.
    if objective == "energy":
        big_m = max_cost_total + 1
        obj = sum(cost_terms) + sum(big_m * w * (1 - s) for w, s in penalty_terms)
    else:
        big_m = H * len(jobs) + 1
        obj = sum(completion_terms) + sum(big_m * w * (1 - s) for w, s in penalty_terms)
    model.Minimize(obj)

    # Warm start: the as-soon-as-possible schedule (price-blind, usually solved in well under a
    # second) is handed to the cost search as a hint.  The search then starts from a complete,
    # valid schedule, so a run that hits its time limit still schedules every order it can
    # instead of stopping at the empty "leave everything unscheduled" solution.
    budget = float(time_limit_s)
    if objective == "energy" and warm_start and jobs:
        t_seed = time.perf_counter()
        seed = solve(problem, objective="completion", allow_partial=allow_partial,
                     time_limit_s=max(0.5, min(2.0, budget / 5)), mandatory_job_ids=mandatory_job_ids,
                     only_job_ids=only_job_ids, workers=workers, explain_infeasibility=False, warm_start=False)
        budget = max(1.0, budget - (time.perf_counter() - t_seed))
        if seed.has_solution:
            placed = {p.job_id: p for p in seed.placements if not p.fixed}
            for job in jobs:
                pl = placed.get(job.id)
                model.AddHint(sched[job.id], 1 if pl else 0)
                for mid, x, s, _d, _p in options[job.id]:
                    on = pl is not None and pl.machine_id == mid
                    model.AddHint(x, 1 if on else 0)
                    if on:
                        model.AddHint(s, pl.start_slot)

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = budget
    solver.parameters.num_search_workers = workers
    solver.parameters.random_seed = 7
    # Presolve probing costs seconds on these Element-heavy models and rarely pays off: without it
    # the demo plant (12 orders, 144 slots) is proven optimal in about a third of the time.
    solver.parameters.cp_model_probing_level = 0
    status = solver.Solve(model)
    result.status = STATUS_NAMES.get(status, "unknown")

    # Tie-break (lexicographic, second phase): many schedules can share the minimum
    # cost, and CP-SAT would otherwise return any one of them, so the same data
    # could report different completion times.  When the cost is proven optimal,
    # hold it fixed and finish the work as early as possible.  If this pass does
    # not finish, the phase-one solution is kept unchanged.
    if objective == "energy" and status == cp_model.OPTIMAL and completion_terms:
        best = int(round(solver.ObjectiveValue()))
        remaining = max(0.0, budget - solver.WallTime())
        if remaining >= 0.5:
            model.ClearHints()
            for v in list(start_v.values()) + list(end_v.values()) + list(sched.values()):
                model.AddHint(v, solver.Value(v))
            model.Add(obj == best)
            model.Minimize(sum(completion_terms))
            tie = cp_model.CpSolver()
            tie.parameters.max_time_in_seconds = min(remaining, max(1.0, float(time_limit_s) * 0.25))
            tie.parameters.num_search_workers = workers
            tie.parameters.random_seed = 7
            tie.parameters.cp_model_probing_level = 0
            tie_status = tie.Solve(model)
            if tie_status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
                solver = tie  # same cost, earliest completion found

    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        placements = list(fixed_placements)
        for job in jobs:
            if not solver.Value(sched[job.id]):
                reasons = ineligible_reasons.get(job.id)
                if not reasons:
                    reasons = _explain_unplaced(job, problem, eligible.get(job.id, []), sched, solver)
                result.unscheduled.append(UnscheduledJob(job.id, job.code, reasons))
                continue
            for mid, x, s, d, p_kw in options[job.id]:
                if solver.Value(x):
                    st = solver.Value(s)
                    cost = p_kw * h * (prefix[st + d] - prefix[st])
                    placements.append(Placement(job.id, mid, st, st + d, p_kw, round(p_kw * h * d, 4), round(cost, 4)))
                    break
        result.placements = placements
        result.total_cost = round(sum(p.cost for p in placements), 4)
        if status == cp_model.FEASIBLE:
            ov, bd = solver.ObjectiveValue(), solver.BestObjectiveBound()
            result.optimality_gap_pct = round(abs(ov - bd) / max(abs(ov), 1e-9) * 100, 3)
        else:
            result.optimality_gap_pct = 0.0
    elif status == cp_model.INFEASIBLE:
        for job in jobs:
            if job.id in ineligible_reasons:
                result.unscheduled.append(UnscheduledJob(job.id, job.code, ineligible_reasons[job.id]))
                result.diagnostics.append(f"{job.code}: {'; '.join(ineligible_reasons[job.id])}")
        if explain_infeasibility and not allow_partial:
            relaxed = solve(problem, objective=objective, allow_partial=True, time_limit_s=min(5.0, time_limit_s),
                            only_job_ids=only_job_ids, workers=workers, explain_infeasibility=False)
            if relaxed.has_solution:
                known = {u.job_id for u in result.unscheduled}
                for u in relaxed.unscheduled:
                    if u.job_id not in known:
                        result.unscheduled.append(u)
                        result.diagnostics.append(f"{u.code}: {'; '.join(u.reasons)}")
                if relaxed.unscheduled:
                    result.diagnostics.insert(
                        0,
                        f"Requiring every order makes the problem infeasible; at most "
                        f"{relaxed.jobs_total - len(relaxed.unscheduled)} of {relaxed.jobs_total} orders fit together.",
                    )
    elif status == cp_model.UNKNOWN:
        result.diagnostics.append(f"No feasible schedule found within the {time_limit_s:.0f} s time limit.")

    result.wall_ms = int((time.perf_counter() - t0) * 1000)
    return result


def _explain_unplaced(job, problem: Problem, machine_ids: list[int], sched, solver) -> list[str]:
    reasons = []
    for pred in job.predecessors:
        if pred in sched and not solver.Value(sched[pred]):
            pj = problem.job(pred)
            reasons.append(f"predecessor {pj.code if pj else pred} could not be scheduled")
    codes = ", ".join(problem.machine(m).code for m in machine_ids)
    reasons.append(
        f"no free time on {codes} between release and deadline once higher-priority orders, maintenance, "
        f"operating hours{' and the site power limit' if problem.max_power_kw else ''} are respected"
    )
    return reasons
