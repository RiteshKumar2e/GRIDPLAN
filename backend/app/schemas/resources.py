"""Request/response schemas for orders, machines, tariffs and settings."""
from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.common import ORMModel

OrderStatus = Literal["pending", "scheduled", "in_progress", "completed", "cancelled"]
MachineStatus = Literal["active", "maintenance", "offline"]
Period = Literal["peak", "normal", "offpeak"]

CODE_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9_\-]{1,31}$"


# ------------------------------------------------------------------ orders
class OrderBase(BaseModel):
    code: str = Field(pattern=CODE_PATTERN, description="Unique order identifier, e.g. ORD-1001")
    product_name: str = Field(min_length=2, max_length=160)
    quantity: int = Field(gt=0, le=1_000_000)
    processing_minutes: int = Field(gt=0, le=14 * 24 * 60)
    machine_type: str = Field(min_length=2, max_length=64)
    operation: str | None = Field(default=None, max_length=64)
    required_machine_id: int | None = None
    priority: int = Field(default=2, ge=1, le=4)
    release_time: datetime
    deadline: datetime
    power_kw: float = Field(ge=0, le=100_000)
    status: OrderStatus = "pending"
    notes: str | None = Field(default=None, max_length=2000)
    predecessor_ids: list[int] = Field(default_factory=list)

    @field_validator("operation", "notes", mode="before")
    @classmethod
    def _blank_to_none(cls, v):
        return None if isinstance(v, str) and not v.strip() else v

    @model_validator(mode="after")
    def _window(self):
        if self.deadline <= self.release_time:
            raise ValueError("deadline must be after release_time")
        return self


class OrderCreate(OrderBase):
    pass


class OrderUpdate(OrderBase):
    pass


class OrderStatusUpdate(BaseModel):
    status: OrderStatus


class OrderOut(ORMModel):
    id: int
    code: str
    product_name: str
    quantity: int
    processing_minutes: int
    machine_type: str
    operation: str | None
    required_machine_id: int | None
    priority: int
    release_time: datetime
    deadline: datetime
    power_kw: float
    status: OrderStatus
    notes: str | None
    predecessor_ids: list[int]
    created_at: datetime
    updated_at: datetime


class OrderImportResult(BaseModel):
    created: int
    updated: int
    errors: list[dict]


# ------------------------------------------------------------------ machines
class MaintenanceIn(BaseModel):
    start_time: datetime
    end_time: datetime
    kind: Literal["planned", "breakdown"] = "planned"
    reason: str | None = Field(default=None, max_length=255)

    @model_validator(mode="after")
    def _window(self):
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time")
        return self


class MaintenanceOut(ORMModel):
    id: int
    machine_id: int
    start_time: datetime
    end_time: datetime
    kind: str
    reason: str | None


class MachineBase(BaseModel):
    code: str = Field(pattern=CODE_PATTERN)
    name: str = Field(min_length=2, max_length=120)
    machine_type: str = Field(min_length=2, max_length=64)
    capacity_per_hour: float = Field(gt=0, le=1_000_000)
    base_power_kw: float = Field(ge=0, le=100_000)
    available_from_hour: int = Field(default=0, ge=0, le=23)
    available_to_hour: int = Field(default=24, ge=1, le=24)
    supported_operations: list[str] = Field(default_factory=list)
    status: MachineStatus = "active"
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("supported_operations")
    @classmethod
    def _clean_ops(cls, v: list[str]) -> list[str]:
        return sorted({op.strip() for op in v if op and op.strip()})

    @model_validator(mode="after")
    def _hours(self):
        if self.available_to_hour <= self.available_from_hour:
            raise ValueError("available_to_hour must be after available_from_hour")
        return self


class MachineCreate(MachineBase):
    pass


class MachineUpdate(MachineBase):
    pass


class MachineOut(ORMModel):
    id: int
    code: str
    name: str
    machine_type: str
    capacity_per_hour: float
    base_power_kw: float
    available_from_hour: int
    available_to_hour: int
    supported_operations: list[str]
    status: MachineStatus
    notes: str | None
    maintenance_windows: list[MaintenanceOut]
    created_at: datetime
    updated_at: datetime


# ------------------------------------------------------------------ tariffs
class TariffRateIn(BaseModel):
    hour: int = Field(ge=0, le=23)
    price_per_kwh: float = Field(ge=0, le=1000)
    period: Period


class TariffRateOut(ORMModel):
    hour: int
    price_per_kwh: float
    period: Period


class TariffProfileIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    valid_from: date
    valid_to: date
    is_active: bool = False
    rates: list[TariffRateIn] = Field(min_length=24, max_length=24)

    @model_validator(mode="after")
    def _check(self):
        if self.valid_to < self.valid_from:
            raise ValueError("valid_to must be on or after valid_from")
        hours = sorted(r.hour for r in self.rates)
        if hours != list(range(24)):
            raise ValueError("rates must contain exactly one price for every hour 0–23")
        return self


class TariffProfileOut(ORMModel):
    id: int
    name: str
    description: str | None
    valid_from: date
    valid_to: date
    is_active: bool
    rates: list[TariffRateOut]
    warnings: list[str] = []
    summary: dict = {}
    created_at: datetime
    updated_at: datetime


class TariffValidation(BaseModel):
    valid: bool
    errors: list[str]
    warnings: list[str]


# ------------------------------------------------------------------ settings
class SettingsIn(BaseModel):
    plant_name: str = Field(min_length=2, max_length=120)
    currency: str = Field(min_length=3, max_length=8)
    horizon_start: datetime
    horizon_days: int = Field(ge=1, le=14)
    slot_minutes: Literal[15, 30, 60]
    max_power_kw: float | None = Field(default=None, gt=0, le=1_000_000)
    solver_time_limit_s: float = Field(ge=1, le=120)


class SettingsOut(ORMModel):
    plant_name: str
    currency: str
    horizon_start: datetime
    horizon_end: datetime
    horizon_days: int
    slot_minutes: int
    max_power_kw: float | None
    solver_time_limit_s: float
    is_demo_data: bool
