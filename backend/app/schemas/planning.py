"""Schemas for schedules, optimization, rescheduling and scenarios."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.common import ORMModel


class AssignmentOut(ORMModel):
    id: int
    order_id: int
    order_code: str
    product_name: str
    machine_id: int
    machine_code: str
    start_time: datetime
    end_time: datetime
    deadline: datetime
    release_time: datetime
    priority: int
    power_kw: float
    energy_kwh: float
    cost: float
    locked: bool
    preserved: bool
    order_status: str


class ConflictOut(BaseModel):
    type: str
    severity: str
    message: str
    refs: list[int]


class ScheduleSummary(ORMModel):
    id: int
    version: int
    name: str
    kind: str
    status_label: str
    run_id: int | None
    parent_id: int | None
    is_active: bool
    horizon_start: datetime
    horizon_end: datetime
    slot_minutes: int
    total_cost: float
    total_energy_kwh: float
    notes: str | None
    created_at: datetime
    assignment_count: int = 0


class ScheduleDetail(ScheduleSummary):
    assignments: list[AssignmentOut]
    conflicts: list[ConflictOut]
    kpis: dict[str, Any]


class AssignmentMove(BaseModel):
    machine_id: int
    start_time: datetime
    locked: bool | None = None


class AssignmentLock(BaseModel):
    locked: bool


class MoveValidation(BaseModel):
    valid: bool
    conflicts: list[ConflictOut]
    proposed: dict[str, Any]


class OptimizationRequest(BaseModel):
    tariff_profile_id: int | None = Field(default=None, description="Defaults to the active tariff profile")
    time_limit_s: float | None = Field(default=None, ge=1, le=120)
    allow_partial: bool = Field(default=True, description="Leave orders unscheduled instead of failing")
    activate: bool = Field(default=True, description="Make the optimized schedule the active one")
    max_power_kw: float | None = Field(default=None, gt=0)
    respect_locked: bool = Field(default=True, description="Keep locked assignments of the active schedule")


class UnscheduledOut(BaseModel):
    order_id: int
    order_code: str
    reasons: list[str]


class OptimizationRunOut(ORMModel):
    id: int
    created_at: datetime
    trigger: str
    solver_status: str
    status_description: str = ""
    objective_cost: float | None
    baseline_cost: float | None
    cost_difference: float | None
    cost_reduction_pct: float | None
    execution_ms: int
    jobs_total: int
    jobs_scheduled: int
    tariff_profile_id: int | None
    schedule_id: int | None
    baseline_schedule_id: int | None
    parameters: dict[str, Any]
    result: dict[str, Any]


RescheduleReason = Literal[
    "tariff_change", "machine_unavailable", "urgent_order", "deadline_change", "capacity_change", "manual"
]


class MachineUnavailableEvent(BaseModel):
    machine_id: int
    start_time: datetime
    end_time: datetime
    reason: str | None = "Unplanned stoppage"


class UrgentOrderEvent(BaseModel):
    code: str
    product_name: str
    quantity: int = Field(gt=0)
    processing_minutes: int = Field(gt=0)
    machine_type: str
    operation: str | None = None
    power_kw: float = Field(ge=0)
    release_time: datetime
    deadline: datetime
    priority: int = Field(default=4, ge=1, le=4)


class DeadlineChangeEvent(BaseModel):
    order_id: int
    deadline: datetime


class CapacityChangeEvent(BaseModel):
    machine_id: int
    capacity_per_hour: float = Field(gt=0)


class TariffChangeEvent(BaseModel):
    tariff_profile_id: int


class RescheduleRequest(BaseModel):
    reason: RescheduleReason
    freeze_until: datetime | None = Field(
        default=None, description="Work starting before this time is preserved. Defaults to now (clamped to horizon)."
    )
    time_limit_s: float | None = Field(default=None, ge=1, le=120)
    machine_unavailable: MachineUnavailableEvent | None = None
    urgent_order: UrgentOrderEvent | None = None
    deadline_change: DeadlineChangeEvent | None = None
    capacity_change: CapacityChangeEvent | None = None
    tariff_change: TariffChangeEvent | None = None

    @model_validator(mode="after")
    def _event_matches(self):
        needed = {
            "machine_unavailable": self.machine_unavailable,
            "urgent_order": self.urgent_order,
            "deadline_change": self.deadline_change,
            "capacity_change": self.capacity_change,
            "tariff_change": self.tariff_change,
        }
        if self.reason in needed and needed[self.reason] is None:
            raise ValueError(f"reason '{self.reason}' requires the '{self.reason}' event payload")
        return self


class ScheduleChange(BaseModel):
    order_id: int
    order_code: str
    change: Literal["preserved", "unchanged", "moved", "reassigned", "new", "dropped"]
    before: dict[str, Any] | None
    after: dict[str, Any] | None
    explanation: str


class RescheduleResult(BaseModel):
    run: OptimizationRunOut
    previous_schedule_id: int | None
    new_schedule_id: int | None
    event_applied: str | None
    freeze_until: datetime
    previous_plan_cost_now: float | None
    previous_plan_conflicts: int
    new_cost: float | None
    changes: list[ScheduleChange]
    summary: list[str]


class ScenarioModifications(BaseModel):
    peak_price_change_pct: float = Field(default=0, ge=-90, le=500)
    offpeak_price_change_pct: float = Field(default=0, ge=-90, le=500)
    unavailable_machine_ids: list[int] = Field(default_factory=list)
    deadline_shift_hours: float = Field(default=0, ge=-168, le=168)
    deadline_shift_order_ids: list[int] = Field(default_factory=list, description="Empty = all orders")
    capacity_change_pct: float = Field(default=0, ge=-90, le=500)
    capacity_machine_ids: list[int] = Field(default_factory=list, description="Empty = all machines")
    urgent_order: UrgentOrderEvent | None = None
    max_power_kw: float | None = Field(default=None, gt=0)


class ScenarioRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=2000)
    preset: Literal["peak_up_20", "machine_down", "urgent_order", "deadlines_tighter", "offpeak_cheaper", "custom"] = "custom"
    modifications: ScenarioModifications = Field(default_factory=ScenarioModifications)
    time_limit_s: float | None = Field(default=None, ge=1, le=60)


class ScenarioOut(ORMModel):
    id: int
    name: str
    description: str | None
    modifications: dict[str, Any]
    status: str
    result: dict[str, Any]
    execution_ms: int
    created_at: datetime
    is_simulation: bool = True
