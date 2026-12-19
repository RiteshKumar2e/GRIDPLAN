"""Builders for in-memory optimization problems used by engine tests."""
from __future__ import annotations

from datetime import datetime

from app.optimization.problem import FixedAssignment, JobSpec, MachineSpec, Problem

START = datetime(2030, 1, 7, 0, 0)


def machine(id=1, code=None, mtype="press", cap=100.0, base=0.0, ops=(), maintenance=(), off_shift=(), available=True):
    return MachineSpec(id=id, code=code or f"M{id}", name=f"Machine {id}", machine_type=mtype,
                       capacity_per_hour=cap, base_power_kw=base, operations=frozenset(ops),
                       maintenance=tuple(maintenance), off_shift=tuple(off_shift), available=available)


def job(id=1, minutes=60, qty=10, mtype="press", power=100.0, release=0, deadline=24, priority=2,
        preds=(), op=None, required=None):
    return JobSpec(id=id, code=f"J{id}", product=f"P{id}", quantity=qty, processing_minutes=minutes,
                   machine_type=mtype, power_kw=power, priority=priority, release_slot=release,
                   deadline_slot=deadline, operation=op, required_machine_id=required, predecessors=tuple(preds))


def problem(prices, machines, jobs, slot_minutes=60, max_power=None, fixed=(), earliest=0, periods=None):
    if periods is None:
        hi = max(prices)
        lo = min(prices)
        periods = ["peak" if p == hi and hi != lo else "offpeak" if p == lo and hi != lo else "normal" for p in prices]
    return Problem(horizon_start=START, slot_minutes=slot_minutes, horizon_slots=len(prices),
                   slot_prices=list(prices), slot_periods=periods, machines=list(machines), jobs=list(jobs),
                   max_power_kw=max_power, fixed=[FixedAssignment(*f) if isinstance(f, tuple) else f for f in fixed],
                   earliest_start_slot=earliest)
