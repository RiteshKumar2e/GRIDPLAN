"""Data-access layer: all SQL lives here, services hold the business rules."""
from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from typing import Generic, TypeVar

from sqlalchemy import Select, delete, func, or_, select, update
from sqlalchemy.orm import Session, selectinload

from app.database.base import Base
from app.models import (
    ActivityLog,
    Machine,
    MaintenanceWindow,
    OptimizationRun,
    Order,
    OrderDependency,
    Scenario,
    Schedule,
    ScheduleAssignment,
    SiteSettings,
    TariffProfile,
)

T = TypeVar("T", bound=Base)


class Repository(Generic[T]):
    model: type[T]

    def __init__(self, db: Session):
        self.db = db

    def get(self, id_: int) -> T | None:
        return self.db.get(self.model, id_)

    def list(self, stmt: Select | None = None) -> Sequence[T]:
        return self.db.scalars(stmt if stmt is not None else select(self.model)).all()

    def add(self, obj: T) -> T:
        self.db.add(obj)
        self.db.flush()
        return obj

    def delete(self, obj: T) -> None:
        self.db.delete(obj)
        self.db.flush()


class SettingsRepository(Repository[SiteSettings]):
    model = SiteSettings

    def current(self) -> SiteSettings | None:
        return self.db.scalars(select(SiteSettings).order_by(SiteSettings.id).limit(1)).first()


class MachineRepository(Repository[Machine]):
    model = Machine

    def all(self) -> Sequence[Machine]:
        return self.list(select(Machine).order_by(Machine.code))

    def by_code(self, code: str) -> Machine | None:
        return self.db.scalars(select(Machine).where(Machine.code == code)).first()

    def get_window(self, machine_id: int, window_id: int) -> MaintenanceWindow | None:
        return self.db.scalars(
            select(MaintenanceWindow).where(MaintenanceWindow.id == window_id, MaintenanceWindow.machine_id == machine_id)
        ).first()


class OrderRepository(Repository[Order]):
    model = Order

    SORTABLE = {
        "code": Order.code, "deadline": Order.deadline, "release_time": Order.release_time,
        "priority": Order.priority, "quantity": Order.quantity, "power_kw": Order.power_kw,
        "status": Order.status, "product_name": Order.product_name, "created_at": Order.created_at,
    }

    def search(self, *, q: str | None = None, status: str | None = None, machine_type: str | None = None,
               priority: int | None = None, sort: str = "deadline", order: str = "asc") -> Sequence[Order]:
        stmt = select(Order)
        if q:
            like = f"%{q.lower()}%"
            stmt = stmt.where(or_(func.lower(Order.code).like(like), func.lower(Order.product_name).like(like)))
        if status:
            stmt = stmt.where(Order.status.in_(status.split(",")))
        if machine_type:
            stmt = stmt.where(Order.machine_type == machine_type)
        if priority:
            stmt = stmt.where(Order.priority == priority)
        col = self.SORTABLE.get(sort, Order.deadline)
        stmt = stmt.order_by(col.desc() if order == "desc" else col.asc(), Order.id)
        return self.list(stmt)

    def by_code(self, code: str) -> Order | None:
        return self.db.scalars(select(Order).where(Order.code == code)).first()

    def by_ids(self, ids: list[int]) -> Sequence[Order]:
        return self.list(select(Order).where(Order.id.in_(ids))) if ids else []

    def plannable(self) -> Sequence[Order]:
        return self.list(select(Order).where(Order.status.in_(("pending", "scheduled", "in_progress"))).order_by(Order.id))

    def set_predecessors(self, order: Order, predecessor_ids: list[int]) -> None:
        self.db.execute(delete(OrderDependency).where(OrderDependency.order_id == order.id))
        for pid in sorted(set(predecessor_ids)):
            self.db.add(OrderDependency(order_id=order.id, predecessor_id=pid))
        self.db.flush()
        self.db.refresh(order)

    def status_counts(self) -> dict[str, int]:
        rows = self.db.execute(select(Order.status, func.count()).group_by(Order.status)).all()
        return {s: c for s, c in rows}


class TariffRepository(Repository[TariffProfile]):
    model = TariffProfile

    def all(self) -> Sequence[TariffProfile]:
        return self.list(select(TariffProfile).order_by(TariffProfile.is_active.desc(), TariffProfile.name))

    def active(self) -> TariffProfile | None:
        return self.db.scalars(select(TariffProfile).where(TariffProfile.is_active.is_(True))).first()

    def deactivate_all(self) -> None:
        self.db.execute(update(TariffProfile).values(is_active=False))


class ScheduleRepository(Repository[Schedule]):
    model = Schedule

    def summaries(self, limit: int = 50) -> list[tuple[Schedule, int]]:
        counts = (select(ScheduleAssignment.schedule_id, func.count().label("n"))
                  .group_by(ScheduleAssignment.schedule_id).subquery())
        stmt = (select(Schedule, func.coalesce(counts.c.n, 0))
                .outerjoin(counts, counts.c.schedule_id == Schedule.id)
                .order_by(Schedule.id.desc()).limit(limit))
        return [(s, n) for s, n in self.db.execute(stmt).all()]

    def with_assignments(self, schedule_id: int) -> Schedule | None:
        return self.db.scalars(
            select(Schedule).options(selectinload(Schedule.assignments)).where(Schedule.id == schedule_id)
        ).first()

    def active(self) -> Schedule | None:
        return self.db.scalars(
            select(Schedule).options(selectinload(Schedule.assignments)).where(Schedule.is_active.is_(True))
        ).first()

    def next_version(self) -> int:
        return (self.db.scalar(select(func.max(Schedule.version))) or 0) + 1

    def deactivate_all(self) -> None:
        self.db.execute(update(Schedule).values(is_active=False))

    def assignment(self, schedule_id: int, assignment_id: int) -> ScheduleAssignment | None:
        return self.db.scalars(select(ScheduleAssignment).where(
            ScheduleAssignment.id == assignment_id, ScheduleAssignment.schedule_id == schedule_id)).first()


class RunRepository(Repository[OptimizationRun]):
    model = OptimizationRun

    def recent(self, limit: int = 20) -> Sequence[OptimizationRun]:
        return self.list(select(OptimizationRun).order_by(OptimizationRun.id.desc()).limit(limit))


class ScenarioRepository(Repository[Scenario]):
    model = Scenario

    def recent(self, limit: int = 50) -> Sequence[Scenario]:
        return self.list(select(Scenario).order_by(Scenario.id.desc()).limit(limit))


class ActivityRepository(Repository[ActivityLog]):
    model = ActivityLog

    def log(self, category: str, action: str, message: str, entity_id: int | None = None) -> None:
        self.db.add(ActivityLog(category=category, action=action, message=message[:500], entity_id=entity_id,
                                created_at=datetime.now().replace(microsecond=0)))

    def recent(self, limit: int = 15) -> Sequence[ActivityLog]:
        return self.list(select(ActivityLog).order_by(ActivityLog.id.desc()).limit(limit))
