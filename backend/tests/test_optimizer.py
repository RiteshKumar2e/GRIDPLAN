"""Constraint and objective tests for the CP-SAT scheduling engine (no database)."""
from __future__ import annotations

import itertools

import pytest

from app.algorithms.conflicts import Item, find_conflicts
from app.optimization.evaluation import compare, evaluate
from app.optimization.problem import FixedAssignment, duration_slots
from app.optimization.solver import solve
from tests.factories import job, machine, problem

# 12 hourly slots: expensive 0-5, cheap 6-11
TWO_LEVEL = [10.0] * 6 + [2.0] * 6


def placement(res, job_id):
    return next(p for p in res.placements if p.job_id == job_id)


def brute_force_min_cost(prob):
    """Exhaustive search over machine/start combinations (tiny instances only)."""
    from app.optimization.problem import effective_power_kw, ineligibility_reason, start_window

    options = []
    for j in prob.jobs:
        opts = []
        for m in prob.machines:
            if ineligibility_reason(j, m, prob):
                continue
            d = duration_slots(j, m, prob.slot_minutes)
            es, ls = start_window(j, m, prob)
            for s in range(es, ls + 1):
                opts.append((m.id, s, s + d, effective_power_kw(j, m)))
        options.append(opts)
    best = None
    for combo in itertools.product(*options):
        items = [Item(i, prob.jobs[i].id, mid, s, e, p) for i, (mid, s, e, p) in enumerate(combo)]
        if find_conflicts(prob, items):
            continue
        cost = sum(p * prob.slot_hours * sum(prob.slot_prices[s:e]) for (_, s, e, p) in combo)
        best = cost if best is None else min(best, cost)
    return best


def test_job_moves_to_cheapest_window():
    prob = problem(TWO_LEVEL, [machine()], [job(minutes=120)])
    res = solve(prob)
    assert res.status == "optimal"
    p = placement(res, 1)
    assert p.start_slot >= 6
    assert res.total_cost == pytest.approx(100 * 2 * 2.0)


def test_cost_matches_formula_sum_p_e_x():
    prob = problem([5, 7, 3, 9, 1, 4], [machine()], [job(minutes=180, deadline=6, power=50)])
    res = solve(prob)
    p = placement(res, 1)
    manual = sum(50 * 1.0 * prob.slot_prices[t] for t in range(p.start_slot, p.end_slot))
    assert res.total_cost == pytest.approx(manual)
    assert manual == pytest.approx(min(50 * sum(prob.slot_prices[s:s + 3]) for s in range(4)))


def test_deadline_and_release_respected():
    prob = problem(TWO_LEVEL, [machine()], [job(minutes=120, release=2, deadline=5)])
    res = solve(prob)
    p = placement(res, 1)
    assert p.start_slot >= 2 and p.end_slot <= 5


def test_maintenance_window_avoided():
    prob = problem(TWO_LEVEL, [machine(maintenance=[(6, 10)])], [job(minutes=120)])
    p = placement(solve(prob), 1)
    assert p.end_slot <= 6 or p.start_slot >= 10


def test_operating_hours_respected():
    prob = problem(TWO_LEVEL, [machine(off_shift=[(8, 12)])], [job(minutes=120)])
    p = placement(solve(prob), 1)
    assert p.end_slot <= 8


def test_no_overlap_on_single_machine():
    prob = problem(TWO_LEVEL, [machine()], [job(1, minutes=180), job(2, minutes=180)])
    res = solve(prob)
    a, b = placement(res, 1), placement(res, 2)
    assert a.end_slot <= b.start_slot or b.end_slot <= a.start_slot
    assert not find_conflicts(prob, [Item(i, p.job_id, p.machine_id, p.start_slot, p.end_slot, p.power_kw)
                                     for i, p in enumerate(res.placements)])


def test_machine_capacity_extends_duration():
    m = machine(cap=10)  # 10 units/h
    j = job(minutes=60, qty=40)  # needs 4 h at capacity
    assert duration_slots(j, m, 60) == 4
    p = placement(solve(problem(TWO_LEVEL, [m], [j])), 1)
    assert p.end_slot - p.start_slot == 4


def test_power_limit_forces_staggering():
    prices = [10.0] * 4 + [1.0] * 2 + [10.0] * 4
    machines = [machine(1), machine(2)]
    jobs = [job(1, minutes=120, power=100, deadline=10), job(2, minutes=120, power=100, deadline=10)]
    unconstrained = solve(problem(prices, machines, jobs))
    limited_prob = problem(prices, machines, jobs, max_power=150)
    limited = solve(limited_prob)
    assert limited.status == "optimal"
    load = [0.0] * 10
    for p in limited.placements:
        for t in range(p.start_slot, p.end_slot):
            load[t] += p.power_kw
    assert max(load) <= 150
    assert limited.total_cost > unconstrained.total_cost


def test_dependency_order():
    prob = problem(TWO_LEVEL, [machine(1), machine(2)], [job(1, minutes=120), job(2, minutes=120, preds=[1])])
    res = solve(prob)
    assert placement(res, 2).start_slot >= placement(res, 1).end_slot


def test_incompatible_machine_type_unscheduled_with_reason():
    prob = problem(TWO_LEVEL, [machine(mtype="press")], [job(1, mtype="oven")])
    res = solve(prob)
    assert res.status == "optimal"
    assert [u.job_id for u in res.unscheduled] == [1]
    assert "oven" in res.unscheduled[0].reasons[0]


def test_strict_mode_reports_infeasible_with_explanation():
    # Two 4 h jobs that must both finish within 6 h on one machine.
    prob = problem(TWO_LEVEL, [machine()], [job(1, minutes=240, deadline=6, priority=4),
                                            job(2, minutes=240, deadline=6, priority=1)])
    res = solve(prob, allow_partial=False)
    assert res.status == "infeasible"
    assert not res.placements
    assert res.diagnostics and "infeasible" in res.diagnostics[0]
    assert [u.job_id for u in res.unscheduled] == [2]  # the low-priority one is identified


def test_partial_mode_drops_lowest_priority():
    prob = problem(TWO_LEVEL, [machine()], [job(1, minutes=240, deadline=6, priority=4),
                                            job(2, minutes=240, deadline=6, priority=1)])
    res = solve(prob)
    assert res.status == "optimal"
    assert [u.job_id for u in res.unscheduled] == [2]
    assert placement(res, 1).end_slot <= 6


def test_window_too_short_is_explained():
    prob = problem(TWO_LEVEL, [machine()], [job(minutes=300, release=8, deadline=12)])
    res = solve(prob)
    assert res.unscheduled and "window" in res.unscheduled[0].reasons[0]


def test_fixed_assignment_is_preserved_and_blocks_machine():
    fixed = [FixedAssignment(99, 1, 6, 10, 100.0, "in_progress")]
    prob = problem(TWO_LEVEL, [machine()], [job(1, minutes=120)], fixed=fixed)
    res = solve(prob)
    p = placement(res, 1)
    assert p.end_slot <= 6 or p.start_slot >= 10
    assert any(pl.fixed and pl.job_id == 99 for pl in res.placements)


def test_freeze_prevents_starting_in_the_past():
    prob = problem(TWO_LEVEL, [machine()], [job(minutes=60)], earliest=9)
    assert placement(solve(prob), 1).start_slot >= 9


def test_preserved_work_overlapping_maintenance_is_infeasible():
    fixed = [FixedAssignment(99, 1, 2, 5, 100.0, "locked")]
    prob = problem(TWO_LEVEL, [machine(maintenance=[(4, 6)])], [job(1)], fixed=fixed)
    res = solve(prob)
    assert res.status == "infeasible"
    assert "maintenance" in res.diagnostics[0]


@pytest.mark.parametrize("seed", range(4))
def test_optimal_cost_equals_brute_force(seed):
    import random

    rnd = random.Random(seed)
    prices = [round(rnd.uniform(1, 12), 2) for _ in range(8)]
    machines = [machine(1), machine(2, base=5.0, cap=50)]
    jobs = [job(i, minutes=rnd.choice([60, 120]), qty=rnd.choice([20, 60]), power=rnd.choice([40, 80]),
                release=rnd.randint(0, 2), deadline=8) for i in (1, 2, 3)]
    prob = problem(prices, machines, jobs, max_power=150)
    res = solve(prob)
    assert res.status == "optimal" and not res.unscheduled
    assert res.total_cost == pytest.approx(brute_force_min_cost(prob), abs=0.01)


def test_baseline_is_never_cheaper_than_optimized():
    prices = [12, 12, 11, 9, 4, 3, 3, 4, 8, 12, 12, 10]
    machines = [machine(1), machine(2)]
    jobs = [job(i, minutes=120, power=60 + 10 * i, deadline=12) for i in range(1, 5)]
    prob = problem(prices, machines, jobs)
    opt = solve(prob)
    base = solve(prob, objective="completion", mandatory_job_ids={p.job_id for p in opt.placements},
                 only_job_ids={p.job_id for p in opt.placements})
    assert base.status in ("optimal", "feasible")
    k_opt, k_base = evaluate(prob, opt.placements), evaluate(prob, base.placements)
    cmp = compare(k_base, k_opt)
    assert cmp["optimized_cost"] <= cmp["baseline_cost"]
    assert cmp["cost_difference"] >= 0
    # baseline is ASAP; the optimized plan shifts load away from the expensive first hours
    assert k_base["makespan_hours"] <= k_opt["makespan_hours"]


def test_evaluate_kpis_are_consistent():
    prob = problem(TWO_LEVEL, [machine(1), machine(2, maintenance=[(0, 6)])], [job(1, minutes=120)])
    res = solve(prob)
    k = evaluate(prob, res.placements)
    assert k["total_cost"] == pytest.approx(res.total_cost)
    assert k["total_energy_kwh"] == pytest.approx(200)
    assert k["deadline_compliance_pct"] == 100.0
    util = {u["code"]: u for u in k["machine_utilization"]}
    assert util["M2"]["available_hours"] == 6
    assert k["cost_by_period"]["offpeak"] == pytest.approx(k["total_cost"])


def test_conflict_checker_detects_violations():
    prob = problem(TWO_LEVEL, [machine(1, maintenance=[(3, 4)])], [job(1, deadline=4), job(2)], max_power=150)
    items = [Item(10, 1, 1, 2, 5, 100.0), Item(11, 2, 1, 4, 6, 100.0)]
    types = {c.type for c in find_conflicts(prob, items)}
    assert {"maintenance", "deadline", "overlap", "power_limit"} <= types


def test_status_never_claims_optimal_with_gap():
    rnd_prices = [((i * 37) % 11) + 1.0 for i in range(96)]
    machines = [machine(i) for i in range(1, 4)]
    jobs = [job(i, minutes=60 * ((i % 4) + 1), power=50 + i, deadline=96) for i in range(1, 25)]
    res = solve(problem(rnd_prices, machines, jobs, max_power=250), time_limit_s=0.05, workers=1)
    assert res.status in ("optimal", "feasible", "unknown")
    if res.status == "optimal":
        assert res.optimality_gap_pct == 0.0
    if res.status == "feasible":
        assert res.optimality_gap_pct is not None


def test_overlapping_blocked_time_is_merged():
    # Breakdown overlapping both planned maintenance and off-shift hours must not make the model infeasible.
    m = machine(maintenance=[(2, 5), (4, 8)], off_shift=[(7, 9)])
    assert m.blocked == ((2, 9),)
    res = solve(problem(TWO_LEVEL, [m], [job(minutes=120)]))
    assert res.status == "optimal"
    p = placement(res, 1)
    assert p.end_slot <= 2 or p.start_slot >= 9
