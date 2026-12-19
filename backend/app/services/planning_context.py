"""Translate database state into an optimizer ``Problem``."""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.algorithms.tariff_timeline import (
    HourlyRate,
    TariffCoverageError,
    TariffTable,
    build_slot_prices,
)
from app.core.exceptions import AppError, NotFoundError, ValidationFailed
from app.models import Machine, Order, SiteSettings, TariffProfile
from app.optimization.problem import FixedAssignment, JobSpec, MachineSpec, Problem
from app.repositories.repos import MachineRepository, OrderRepository, SettingsRepository, TariffRepository

UNSET = object()


@dataclass
class PlanningContext:
    settings: SiteSettings
    problem: Problem
    orders: dict[int, Order]
    machines: dict[int, Machine]
    tariff: TariffProfile | None
    tariff_notes: list[str] = field(default_factory=list)
    tariff_error: str | None = None

    @property
    def horizon_end(self) -> datetime:
        return self.problem.slot_to_dt(self.problem.horizon_slots)


def require_settings(db: Session) -> SiteSettings:
    s = SettingsRepository(db).current()
    if s is None:
        raise AppError("Plant settings are missing. Run `python -m scripts.seed` or create settings first.",
                       code="settings_missing")
    return s


def to_table(p: TariffProfile) -> TariffTable:
    rates = sorted(p.rates, key=lambda r: r.hour)
    if [r.hour for r in rates] != list(range(24)):
        raise ValidationFailed(f"Tariff '{p.name}' does not define all 24 hourly prices.")
    return TariffTable(p.id, p.name, p.valid_from, p.valid_to,
                       tuple(HourlyRate(r.hour, r.price_per_kwh, r.period) for r in rates))


def machine_spec(m: Machine, start: datetime, slot_minutes: int, slots: int) -> MachineSpec:
    def floor_slot(dt: datetime) -> int:
        return math.floor((dt - start).total_seconds() / 60 / slot_minutes)

    def ceil_slot(dt: datetime) -> int:
        return math.ceil((dt - start).total_seconds() / 60 / slot_minutes)

    maintenance = []
    for w in m.maintenance_windows:
        a, b = max(floor_slot(w.start_time), 0), min(ceil_slot(w.end_time), slots)
        if b > a:
            maintenance.append((a, b))

    off = []
    if not (m.available_from_hour == 0 and m.available_to_hour == 24):
        day0 = start.replace(hour=0, minute=0, second=0, microsecond=0)
        day = day0
        end = start + timedelta(minutes=slot_minutes * slots)
        while day < end:
            for a_h, b_h in ((0, m.available_from_hour), (m.available_to_hour, 24)):
                if b_h > a_h:
                    a = max(floor_slot(day + timedelta(hours=a_h)), 0)
                    b = min(ceil_slot(day + timedelta(hours=b_h)), slots)
                    if b > a:
                        off.append((a, b))
            day += timedelta(days=1)

    return MachineSpec(
        id=m.id, code=m.code, name=m.name, machine_type=m.machine_type, capacity_per_hour=m.capacity_per_hour,
        base_power_kw=m.base_power_kw, operations=frozenset(m.supported_operations or []),
        maintenance=tuple(maintenance), off_shift=tuple(off), available=m.status == "active",
    )


def job_spec(o: Order, problem_start: datetime, slot_minutes: int) -> JobSpec:
    minutes = lambda dt: (dt - problem_start).total_seconds() / 60  # noqa: E731
    return JobSpec(
        id=o.id, code=o.code, product=o.product_name, quantity=o.quantity, processing_minutes=o.processing_minutes,
        machine_type=o.machine_type, power_kw=o.power_kw, priority=o.priority,
        release_slot=max(0, math.ceil(minutes(o.release_time) / slot_minutes)),
        deadline_slot=math.floor(minutes(o.deadline) / slot_minutes),
        operation=o.operation, required_machine_id=o.required_machine_id,
        predecessors=tuple(o.predecessor_ids),
    )


def build_context(
    db: Session,
    *,
    orders: list[Order] | None = None,
    tariff_profile_id: int | None = None,
    max_power_kw=UNSET,
    fixed: list[FixedAssignment] | None = None,
    earliest_start: datetime | None = None,
    horizon_start: datetime | None = None,
    horizon_slots: int | None = None,
    slot_minutes: int | None = None,
    require_tariff: bool = True,
) -> PlanningContext:
    settings = require_settings(db)
    start = horizon_start or settings.horizon_start
    slot = slot_minutes or settings.slot_minutes
    slots = horizon_slots or settings.horizon_days * 24 * 60 // slot

    tariffs = TariffRepository(db)
    profile = tariffs.get(tariff_profile_id) if tariff_profile_id else tariffs.active()
    if tariff_profile_id and profile is None:
        raise NotFoundError(f"Tariff profile {tariff_profile_id} not found")

    prices: list[float] = [0.0] * slots
    periods: list[str] = ["normal"] * slots
    notes: list[str] = []
    tariff_error = None
    if profile is None:
        tariff_error = "No active tariff profile. Activate one on the Energy Tariffs page."
    else:
        try:
            prices, periods, notes = build_slot_prices(start, slot, slots, to_table(profile),
                                                       [to_table(p) for p in tariffs.all()])
        except TariffCoverageError as exc:
            tariff_error = str(exc)
    if tariff_error and require_tariff:
        raise ValidationFailed(tariff_error, code="tariff_unavailable")

    machines = list(MachineRepository(db).all())
    order_list = list(orders) if orders is not None else list(OrderRepository(db).plannable())
    problem = Problem(
        horizon_start=start,
        slot_minutes=slot,
        horizon_slots=slots,
        slot_prices=prices,
        slot_periods=periods,
        machines=[machine_spec(m, start, slot, slots) for m in machines],
        jobs=[job_spec(o, start, slot) for o in order_list],
        max_power_kw=settings.max_power_kw if max_power_kw is UNSET else max_power_kw,
        fixed=list(fixed or []),
        earliest_start_slot=max(0, math.ceil((earliest_start - start).total_seconds() / 60 / slot))
        if earliest_start else 0,
        currency=settings.currency,
    )
    return PlanningContext(
        settings=settings, problem=problem, orders={o.id: o for o in order_list},
        machines={m.id: m for m in machines}, tariff=profile, tariff_notes=notes, tariff_error=tariff_error,
    )
