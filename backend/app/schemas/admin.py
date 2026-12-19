"""Input and response models for administrator-only APIs."""
from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.auth import Role


class AdminLoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class AdminIdentity(BaseModel):
    id: int
    email: str
    full_name: str


class AdminUserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    full_name: str
    company: str
    role: Role
    is_active: bool
    is_admin: bool
    created_at: datetime
    last_login_at: datetime | None


class AdminUserPage(BaseModel):
    items: list[AdminUserOut]
    total: int
    page: int
    page_size: int


class AdminUserUpdate(BaseModel):
    role: Role | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def require_change(self):
        if self.role is None and self.is_active is None:
            raise ValueError("Provide a role or account status change.")
        return self


class AdminDashboardOut(BaseModel):
    total_users: int
    active_users: int
    total_orders: int
    total_machines: int
    optimization_runs: int
    successful_runs: int
    failed_runs: int
    recent_runs: list[dict]
    recent_activity: list[dict]


class AdminOrderOut(BaseModel):
    id: int
    code: str
    product_name: str
    quantity: int
    machine_type: str
    status: str
    deadline: datetime
    required_machine_id: int | None
    required_machine_code: str | None
    assigned_machine_code: str | None
    scheduled_start: datetime | None
    scheduled_end: datetime | None


class AdminOrderPage(BaseModel):
    items: list[AdminOrderOut]
    total: int
    page: int
    page_size: int


class AdminMaintenanceOut(BaseModel):
    id: int
    start_time: datetime
    end_time: datetime
    kind: str
    reason: str | None


class AdminMachineOut(BaseModel):
    id: int
    code: str
    name: str
    machine_type: str
    capacity_per_hour: float
    status: str
    available_from_hour: int
    available_to_hour: int
    maintenance_windows: list[AdminMaintenanceOut]


class AdminRunOut(BaseModel):
    id: int
    created_at: datetime
    trigger: str
    solver_status: str
    feasibility_status: Literal["successful", "failed"]
    execution_ms: int
    jobs_total: int
    jobs_scheduled: int
    objective_cost: float | None
    baseline_cost: float | None
    cost_reduction_pct: float | None
    schedule_id: int | None
    failure_reasons: list[str]


class AdminActivityOut(BaseModel):
    created_at: datetime
    category: str
    action: str
    message: str
    actor_user_id: int | None
    entity_id: int | None
    source: str


class AdminActivityPage(BaseModel):
    items: list[AdminActivityOut]
    total: int
    page: int
    page_size: int


class AdminRunPage(BaseModel):
    items: list[AdminRunOut]
    total: int
    page: int
    page_size: int


class AdminSettingsOut(BaseModel):
    admin_email: str
    environment: str
    auth_rate_limit_per_minute: int
    session_hours: int
    remember_days: int
    plant_name: str | None
    currency: str | None
    is_demo_data: bool | None
