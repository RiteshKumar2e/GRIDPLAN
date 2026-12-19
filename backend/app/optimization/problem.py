"""Database-independent description of a scheduling problem.

Time is discretised into slots of ``slot_minutes`` starting at
``horizon_start``.  Slot ``t`` covers ``[start + t*slot, start + (t+1)*slot)``.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta

PRIORITY_WEIGHT = {1: 1, 2: 2, 3: 4, 4: 8}
PRIORITY_LABEL = {1: "low", 2: "medium", 3: "high", 4: "critical"}


def merge_intervals(intervals) -> tuple[tuple[int, int], ...]:
    merged: list[list[int]] = []
    for a, b in sorted(i for i in intervals if i[1] > i[0]):
        if merged and a <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], b)
        else:
            merged.append([a, b])
    return tuple((a, b) for a, b in merged)


@dataclass(frozen=True)
class MachineSpec:
    id: int
    code: str
    name: str
    machine_type: str
    capacity_per_hour: float
    base_power_kw: float
    operations: frozenset[str] = frozenset()
    # Half-open slot intervals [start, end) in which the machine cannot run jobs.
    maintenance: tuple[tuple[int, int], ...] = ()
    off_shift: tuple[tuple[int, int], ...] = ()
    available: bool = True  # False when status is offline/maintenance

    @property
    def blocked(self) -> tuple[tuple[int, int], ...]:
        """Union of maintenance and off-shift time as disjoint, sorted intervals.

        Overlapping fixed intervals inside one NoOverlap constraint would make
        the model infeasible, so they are merged first.
        """
        return merge_intervals(self.maintenance + self.off_shift)


@dataclass(frozen=True)
class JobSpec:
    id: int
    code: str
    product: str
    quantity: int
    processing_minutes: int
    machine_type: str
    power_kw: float
    priority: int = 2
    release_slot: int = 0
    deadline_slot: int = 0  # job must END at or before this slot boundary
    operation: str | None = None
    required_machine_id: int | None = None
    predecessors: tuple[int, ...] = ()


@dataclass(frozen=True)
class FixedAssignment:
    """An assignment that the optimizer must keep (completed, in progress or locked)."""

    job_id: int
    machine_id: int
    start_slot: int
    end_slot: int
    power_kw: float
    reason: str = "locked"


@dataclass
class Problem:
    horizon_start: datetime
    slot_minutes: int
    horizon_slots: int
    slot_prices: list[float]  # currency per kWh for every slot
    slot_periods: list[str]  # peak | normal | offpeak per slot
    machines: list[MachineSpec]
    jobs: list[JobSpec]
    max_power_kw: float | None = None
    fixed: list[FixedAssignment] = field(default_factory=list)
    earliest_start_slot: int = 0  # nothing new may start before this slot (rescheduling freeze)
    currency: str = "INR"

    # ----------------------------------------------------------- helpers
    @property
    def slot_hours(self) -> float:
        return self.slot_minutes / 60.0

    def machine(self, machine_id: int) -> MachineSpec | None:
        return next((m for m in self.machines if m.id == machine_id), None)

    def job(self, job_id: int) -> JobSpec | None:
        return next((j for j in self.jobs if j.id == job_id), None)

    def slot_to_dt(self, slot: int) -> datetime:
        return self.horizon_start + timedelta(minutes=slot * self.slot_minutes)

    def dt_to_slot_floor(self, dt: datetime) -> int:
        return math.floor((dt - self.horizon_start).total_seconds() / 60 / self.slot_minutes)

    def dt_to_slot_ceil(self, dt: datetime) -> int:
        return math.ceil((dt - self.horizon_start).total_seconds() / 60 / self.slot_minutes)

    def copy(self, **changes) -> "Problem":
        return replace(self, **changes)


def duration_minutes(job: JobSpec, machine: MachineSpec) -> float:
    """Processing time of a job on a machine.

    ``processing_minutes`` is the reference processing time of the order.  A
    machine cannot exceed its rated throughput, so the run takes at least
    ``quantity / capacity_per_hour`` hours.  This is how the *machine
    capacity* and *required quantity* constraints enter the model: the
    scheduled interval is always long enough to produce the full quantity.
    """
    capacity_minutes = job.quantity / machine.capacity_per_hour * 60.0
    return max(float(job.processing_minutes), capacity_minutes)


def duration_slots(job: JobSpec, machine: MachineSpec, slot_minutes: int) -> int:
    return max(1, math.ceil(duration_minutes(job, machine) / slot_minutes - 1e-9))


def effective_power_kw(job: JobSpec, machine: MachineSpec) -> float:
    """Electrical load while the job runs: process load plus machine base load."""
    return job.power_kw + machine.base_power_kw


def ineligibility_reason(job: JobSpec, machine: MachineSpec, problem: Problem) -> str | None:
    """Why ``job`` cannot run on ``machine`` (None when it can)."""
    if not machine.available:
        return f"{machine.code} is not available (offline or under maintenance)"
    if machine.machine_type != job.machine_type:
        return f"{machine.code} is type '{machine.machine_type}', order needs '{job.machine_type}'"
    if job.required_machine_id is not None and job.required_machine_id != machine.id:
        return f"order is restricted to another machine"
    if job.operation and machine.operations and job.operation not in machine.operations:
        return f"{machine.code} does not support operation '{job.operation}'"
    if job.operation and not machine.operations:
        return f"{machine.code} lists no supported operations"
    if problem.max_power_kw is not None and effective_power_kw(job, machine) > problem.max_power_kw + 1e-9:
        return (f"load {effective_power_kw(job, machine):.1f} kW on {machine.code} exceeds the site limit "
                f"of {problem.max_power_kw:.1f} kW")
    d = duration_slots(job, machine, problem.slot_minutes)
    es, ls = start_window(job, machine, problem)
    if ls < es:
        hours = d * problem.slot_minutes / 60
        return (f"needs {hours:.1f} h on {machine.code} but only the window "
                f"{problem.slot_to_dt(max(job.release_slot, problem.earliest_start_slot)):%a %H:%M} – "
                f"{problem.slot_to_dt(min(job.deadline_slot, problem.horizon_slots)):%a %H:%M} is available")
    return None


def start_window(job: JobSpec, machine: MachineSpec, problem: Problem) -> tuple[int, int]:
    d = duration_slots(job, machine, problem.slot_minutes)
    es = max(job.release_slot, problem.earliest_start_slot, 0)
    ls = min(job.deadline_slot, problem.horizon_slots) - d
    return es, ls
