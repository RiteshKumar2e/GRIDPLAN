"""SQLAlchemy ORM models for GRIDPLAN.

Times are stored as naive datetimes in plant-local time.
"""
from __future__ import annotations

from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin, now_local as _now
from app.database.tenancy import OwnedMixin

# ---------------------------------------------------------------- settings


class SiteSettings(OwnedMixin, Base, TimestampMixin):
    """Per-account plant configuration used by the optimizer (one row per owner)."""

    __tablename__ = "site_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    plant_name: Mapped[str] = mapped_column(String(120), default="My plant")
    currency: Mapped[str] = mapped_column(String(8), default="INR")
    horizon_start: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    horizon_days: Mapped[int] = mapped_column(Integer, default=3)
    slot_minutes: Mapped[int] = mapped_column(Integer, default=30)
    max_power_kw: Mapped[float | None] = mapped_column(Float, nullable=True)
    solver_time_limit_s: Mapped[float] = mapped_column(Float, default=10.0)
    is_demo_data: Mapped[bool] = mapped_column(Boolean, default=False)

    __table_args__ = (
        CheckConstraint("horizon_days BETWEEN 1 AND 14", name="ck_settings_horizon"),
        CheckConstraint("slot_minutes IN (15, 30, 60)", name="ck_settings_slot"),
    )


class SchemaMeta(Base):
    __tablename__ = "schema_meta"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[str] = mapped_column(String(255))


# ---------------------------------------------------------------- machines


class Machine(OwnedMixin, Base, TimestampMixin):
    __tablename__ = "machines"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    machine_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    capacity_per_hour: Mapped[float] = mapped_column(Float, nullable=False)  # units / hour
    base_power_kw: Mapped[float] = mapped_column(Float, nullable=False)  # auxiliary draw while running
    available_from_hour: Mapped[int] = mapped_column(Integer, default=0)  # daily operating window start
    available_to_hour: Mapped[int] = mapped_column(Integer, default=24)  # daily operating window end
    supported_operations: Mapped[list[str]] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(16), default="active")  # active | maintenance | offline
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    maintenance_windows: Mapped[list["MaintenanceWindow"]] = relationship(
        back_populates="machine", cascade="all, delete-orphan", order_by="MaintenanceWindow.start_time",
        lazy="selectin"
    )

    __table_args__ = (
        UniqueConstraint("owner_id", "code", name="uq_machine_owner_code"),
        CheckConstraint("capacity_per_hour > 0", name="ck_machine_capacity"),
        CheckConstraint("base_power_kw >= 0", name="ck_machine_power"),
        CheckConstraint("available_from_hour >= 0 AND available_to_hour <= 24 AND available_from_hour < available_to_hour",
                        name="ck_machine_hours"),
        CheckConstraint("status IN ('active','maintenance','offline')", name="ck_machine_status"),
    )


class MaintenanceWindow(OwnedMixin, Base, TimestampMixin):
    __tablename__ = "maintenance_windows"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.id", ondelete="CASCADE"), index=True)
    start_time: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    end_time: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    kind: Mapped[str] = mapped_column(String(24), default="planned")  # planned | breakdown
    reason: Mapped[str | None] = mapped_column(String(255), nullable=True)

    machine: Mapped[Machine] = relationship(back_populates="maintenance_windows")

    __table_args__ = (CheckConstraint("end_time > start_time", name="ck_maint_window"),)


# ---------------------------------------------------------------- orders


class Order(OwnedMixin, Base, TimestampMixin):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    product_name: Mapped[str] = mapped_column(String(160), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    processing_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    machine_type: Mapped[str] = mapped_column(String(64), nullable=False)
    operation: Mapped[str | None] = mapped_column(String(64), nullable=True)
    required_machine_id: Mapped[int | None] = mapped_column(
        ForeignKey("machines.id", ondelete="SET NULL"), nullable=True
    )
    priority: Mapped[int] = mapped_column(Integer, default=2)  # 1 low .. 4 critical
    release_time: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    deadline: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    power_kw: Mapped[float] = mapped_column(Float, nullable=False)  # process load while running
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    required_machine: Mapped[Machine | None] = relationship(foreign_keys=[required_machine_id])
    predecessor_links: Mapped[list["OrderDependency"]] = relationship(
        foreign_keys="OrderDependency.order_id", cascade="all, delete-orphan", back_populates="order",
        lazy="selectin"
    )

    @property
    def predecessor_ids(self) -> list[int]:
        return [link.predecessor_id for link in self.predecessor_links]

    __table_args__ = (
        UniqueConstraint("owner_id", "code", name="uq_order_owner_code"),
        CheckConstraint("quantity > 0", name="ck_order_qty"),
        CheckConstraint("processing_minutes > 0", name="ck_order_duration"),
        CheckConstraint("priority BETWEEN 1 AND 4", name="ck_order_priority"),
        CheckConstraint("power_kw >= 0", name="ck_order_power"),
        CheckConstraint("deadline > release_time", name="ck_order_window"),
        CheckConstraint("status IN ('pending','scheduled','in_progress','completed','cancelled')",
                        name="ck_order_status"),
    )


class OrderDependency(OwnedMixin, Base):
    __tablename__ = "order_dependencies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    predecessor_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)

    order: Mapped[Order] = relationship(foreign_keys=[order_id], back_populates="predecessor_links")

    __table_args__ = (
        UniqueConstraint("order_id", "predecessor_id", name="uq_dependency"),
        CheckConstraint("order_id <> predecessor_id", name="ck_dependency_self"),
    )


# ---------------------------------------------------------------- tariffs


class TariffProfile(OwnedMixin, Base, TimestampMixin):
    __tablename__ = "tariff_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    valid_from: Mapped[date] = mapped_column(Date, nullable=False)
    valid_to: Mapped[date] = mapped_column(Date, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)

    rates: Mapped[list["TariffRate"]] = relationship(
        back_populates="profile", cascade="all, delete-orphan", order_by="TariffRate.hour", lazy="selectin"
    )

    __table_args__ = (
        UniqueConstraint("owner_id", "name", name="uq_tariff_owner_name"),
        CheckConstraint("valid_to >= valid_from", name="ck_tariff_validity"),
    )


class TariffRate(OwnedMixin, Base):
    __tablename__ = "tariff_rates"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    profile_id: Mapped[int] = mapped_column(ForeignKey("tariff_profiles.id", ondelete="CASCADE"), index=True)
    hour: Mapped[int] = mapped_column(Integer, nullable=False)
    price_per_kwh: Mapped[float] = mapped_column(Float, nullable=False)
    period: Mapped[str] = mapped_column(String(16), nullable=False)  # peak | normal | offpeak

    profile: Mapped[TariffProfile] = relationship(back_populates="rates")

    __table_args__ = (
        UniqueConstraint("profile_id", "hour", name="uq_tariff_hour"),
        CheckConstraint("hour BETWEEN 0 AND 23", name="ck_tariff_hour"),
        CheckConstraint("price_per_kwh >= 0", name="ck_tariff_price"),
        CheckConstraint("period IN ('peak','normal','offpeak')", name="ck_tariff_period"),
    )


# ---------------------------------------------------------------- schedules & runs


class OptimizationRun(OwnedMixin, Base):
    __tablename__ = "optimization_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    trigger: Mapped[str] = mapped_column(String(32), default="manual")  # manual | reschedule
    solver_status: Mapped[str] = mapped_column(String(24), nullable=False)
    objective_cost: Mapped[float | None] = mapped_column(Float, nullable=True)
    baseline_cost: Mapped[float | None] = mapped_column(Float, nullable=True)
    cost_difference: Mapped[float | None] = mapped_column(Float, nullable=True)
    cost_reduction_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    best_bound: Mapped[float | None] = mapped_column(Float, nullable=True)
    execution_ms: Mapped[int] = mapped_column(Integer, default=0)
    jobs_total: Mapped[int] = mapped_column(Integer, default=0)
    jobs_scheduled: Mapped[int] = mapped_column(Integer, default=0)
    tariff_profile_id: Mapped[int | None] = mapped_column(
        ForeignKey("tariff_profiles.id", ondelete="SET NULL"), nullable=True
    )
    schedule_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    baseline_schedule_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    parameters: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    result: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # KPIs, unscheduled, diagnostics


class Schedule(OwnedMixin, Base):
    __tablename__ = "schedules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)  # baseline | optimized | rescheduled | manual
    status_label: Mapped[str] = mapped_column(String(24), default="feasible")
    run_id: Mapped[int | None] = mapped_column(ForeignKey("optimization_runs.id", ondelete="SET NULL"), nullable=True)
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("schedules.id", ondelete="SET NULL"), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)
    horizon_start: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    horizon_end: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    slot_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    total_cost: Mapped[float] = mapped_column(Float, default=0.0)
    total_energy_kwh: Mapped[float] = mapped_column(Float, default=0.0)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)

    assignments: Mapped[list["ScheduleAssignment"]] = relationship(
        back_populates="schedule", cascade="all, delete-orphan", order_by="ScheduleAssignment.start_time"
    )

    __table_args__ = (CheckConstraint("kind IN ('baseline','optimized','rescheduled','manual')", name="ck_sched_kind"),)


class ScheduleAssignment(OwnedMixin, Base):
    __tablename__ = "schedule_assignments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    schedule_id: Mapped[int] = mapped_column(ForeignKey("schedules.id", ondelete="CASCADE"), index=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.id", ondelete="CASCADE"), index=True)
    start_time: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    end_time: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    power_kw: Mapped[float] = mapped_column(Float, nullable=False)
    energy_kwh: Mapped[float] = mapped_column(Float, nullable=False)
    cost: Mapped[float] = mapped_column(Float, nullable=False)
    locked: Mapped[bool] = mapped_column(Boolean, default=False)
    preserved: Mapped[bool] = mapped_column(Boolean, default=False)  # kept unchanged by a reschedule

    schedule: Mapped[Schedule] = relationship(back_populates="assignments")
    order: Mapped[Order] = relationship(lazy="selectin")
    machine: Mapped[Machine] = relationship(lazy="selectin")

    __table_args__ = (
        UniqueConstraint("schedule_id", "order_id", name="uq_assignment_order"),
        CheckConstraint("end_time > start_time", name="ck_assignment_window"),
    )


class Scenario(OwnedMixin, Base):
    __tablename__ = "scenarios"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    modifications: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(24), default="completed")
    result: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    execution_ms: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)


class ActivityLog(OwnedMixin, Base):
    __tablename__ = "activity_log"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, index=True)
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    message: Mapped[str] = mapped_column(String(500), nullable=False)
    entity_id: Mapped[int | None] = mapped_column(Integer, nullable=True)


class AdminAuditEvent(Base):
    __tablename__ = "admin_audit_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, nullable=False, index=True)
    actor_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    target_type: Mapped[str] = mapped_column(String(32), nullable=False)
    target_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    message: Mapped[str] = mapped_column(String(300), nullable=False)


# ---------------------------------------------------------------- accounts


class User(Base, TimestampMixin):
    """A person who can sign in. Only a scrypt hash of the password is stored."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('production_manager','operations_manager','planner','other')", name="ck_user_role"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True, nullable=False)  # stored lower-case
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    company: Mapped[str] = mapped_column(String(160), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False, default="other")
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    terms_accepted_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class AuthSession(Base):
    """Server-side session. The browser holds the random token; only its SHA-256 hash is stored."""

    __tablename__ = "auth_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, nullable=False)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime, default=_now, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    remember: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    user_agent: Mapped[str | None] = mapped_column(String(255), nullable=True)


class PasswordResetToken(Base):
    """Single-use password reset token (stored as a SHA-256 hash)."""

    __tablename__ = "password_reset_tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
