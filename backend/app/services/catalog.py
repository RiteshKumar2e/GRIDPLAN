"""Business rules for orders, machines, tariffs and plant settings."""
from __future__ import annotations

import csv
import io
from datetime import datetime, timedelta

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.algorithms.tariff_timeline import HourlyRate, validate_rates
from app.core.exceptions import ConflictError, NotFoundError, ValidationFailed
from app.models import (
    Machine,
    MaintenanceWindow,
    Order,
    OrderDependency,
    ScheduleAssignment,
    SiteSettings,
    TariffProfile,
    TariffRate,
)
from app.repositories.repos import (
    ActivityRepository,
    MachineRepository,
    OrderRepository,
    SettingsRepository,
    TariffRepository,
)
from app.schemas.resources import (
    MachineCreate,
    MachineUpdate,
    MaintenanceIn,
    OrderCreate,
    OrderImportResult,
    OrderUpdate,
    SettingsIn,
    TariffProfileIn,
)

ORDER_CSV_FIELDS = [
    "code", "product_name", "quantity", "processing_minutes", "machine_type", "operation", "required_machine_code",
    "priority", "release_time", "deadline", "power_kw", "status", "predecessor_codes", "notes",
]


# ====================================================================== orders
class OrderService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = OrderRepository(db)
        self.activity = ActivityRepository(db)

    def get(self, order_id: int) -> Order:
        order = self.repo.get(order_id)
        if order is None:
            raise NotFoundError(f"Order {order_id} not found")
        return order

    def _check_refs(self, data: OrderCreate | OrderUpdate, order_id: int | None = None) -> None:
        existing = self.repo.by_code(data.code)
        if existing and existing.id != order_id:
            raise ConflictError(f"Order code '{data.code}' already exists")
        if data.required_machine_id is not None:
            m = MachineRepository(self.db).get(data.required_machine_id)
            if m is None:
                raise ValidationFailed("required_machine_id does not exist")
            if m.machine_type != data.machine_type:
                raise ValidationFailed(f"Machine {m.code} is type '{m.machine_type}', order needs '{data.machine_type}'")
        if order_id is not None and order_id in data.predecessor_ids:
            raise ValidationFailed("An order cannot depend on itself")
        preds = self.repo.by_ids(data.predecessor_ids)
        if len(preds) != len(set(data.predecessor_ids)):
            raise ValidationFailed("One or more predecessor orders do not exist")
        if order_id is not None:
            self._check_cycle(order_id, set(data.predecessor_ids))

    def _check_cycle(self, order_id: int, new_preds: set[int]) -> None:
        links = self.db.execute(select(OrderDependency.order_id, OrderDependency.predecessor_id)).all()
        graph: dict[int, set[int]] = {}
        for o, p in links:
            if o != order_id:
                graph.setdefault(o, set()).add(p)
        graph[order_id] = new_preds
        stack, seen = list(new_preds), set()
        while stack:
            cur = stack.pop()
            if cur == order_id:
                raise ValidationFailed("These dependencies would create a cycle")
            if cur not in seen:
                seen.add(cur)
                stack.extend(graph.get(cur, ()))

    def create(self, data: OrderCreate) -> Order:
        self._check_refs(data)
        order = Order(**data.model_dump(exclude={"predecessor_ids"}))
        self.repo.add(order)
        self.repo.set_predecessors(order, data.predecessor_ids)
        self.activity.log("orders", "created", f"Order {order.code} created ({order.product_name}, {order.quantity} units)",
                          order.id)
        self.db.commit()
        return order

    def update(self, order_id: int, data: OrderUpdate) -> Order:
        order = self.get(order_id)
        self._check_refs(data, order_id)
        for k, v in data.model_dump(exclude={"predecessor_ids"}).items():
            setattr(order, k, v)
        self.db.flush()
        self.repo.set_predecessors(order, data.predecessor_ids)
        self.activity.log("orders", "updated", f"Order {order.code} updated", order.id)
        self.db.commit()
        return order

    def set_status(self, order_id: int, status: str) -> Order:
        order = self.get(order_id)
        old = order.status
        order.status = status
        self.activity.log("orders", "status", f"Order {order.code} status {old} → {status}", order.id)
        self.db.commit()
        return order

    def delete(self, order_id: int) -> None:
        order = self.get(order_id)
        code = order.code
        self.repo.delete(order)
        self.activity.log("orders", "deleted", f"Order {code} deleted")
        self.db.commit()

    # -------------------------------------------------------------- CSV
    def export_csv(self, orders: list[Order]) -> str:
        machines = {m.id: m.code for m in MachineRepository(self.db).all()}
        codes = {o.id: o.code for o in self.repo.list()}
        buf = io.StringIO()
        w = csv.DictWriter(buf, fieldnames=ORDER_CSV_FIELDS)
        w.writeheader()
        for o in orders:
            w.writerow({
                "code": o.code, "product_name": o.product_name, "quantity": o.quantity,
                "processing_minutes": o.processing_minutes, "machine_type": o.machine_type,
                "operation": o.operation or "", "required_machine_code": machines.get(o.required_machine_id, ""),
                "priority": o.priority, "release_time": o.release_time.isoformat(timespec="minutes"),
                "deadline": o.deadline.isoformat(timespec="minutes"), "power_kw": o.power_kw, "status": o.status,
                "predecessor_codes": ";".join(codes[p] for p in o.predecessor_ids if p in codes),
                "notes": o.notes or "",
            })
        return buf.getvalue()

    def import_csv(self, content: str) -> OrderImportResult:
        reader = csv.DictReader(io.StringIO(content.lstrip("﻿")))
        missing = {"code", "product_name", "quantity", "processing_minutes", "machine_type", "release_time",
                   "deadline", "power_kw"} - set(reader.fieldnames or [])
        if missing:
            raise ValidationFailed(f"CSV is missing required columns: {', '.join(sorted(missing))}")
        machines = {m.code: m.id for m in MachineRepository(self.db).all()}
        rows = list(reader)
        if len(rows) > 2000:
            raise ValidationFailed("CSV import is limited to 2000 rows")
        created = updated = 0
        errors: list[dict] = []
        pending_deps: list[tuple[Order, list[str], int]] = []
        for line, row in enumerate(rows, start=2):
            try:
                req_code = (row.get("required_machine_code") or "").strip()
                if req_code and req_code not in machines:
                    raise ValueError(f"unknown machine code '{req_code}'")
                data = OrderCreate(
                    code=(row.get("code") or "").strip(),
                    product_name=(row.get("product_name") or "").strip(),
                    quantity=row.get("quantity"), processing_minutes=row.get("processing_minutes"),
                    machine_type=(row.get("machine_type") or "").strip(), operation=row.get("operation") or None,
                    required_machine_id=machines.get(req_code) if req_code else None,
                    priority=row.get("priority") or 2, release_time=row.get("release_time"),
                    deadline=row.get("deadline"), power_kw=row.get("power_kw"),
                    status=(row.get("status") or "pending").strip() or "pending", notes=row.get("notes") or None,
                )
            except (ValidationError, ValueError) as exc:
                msg = "; ".join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors()) \
                    if isinstance(exc, ValidationError) else str(exc)
                errors.append({"line": line, "code": row.get("code"), "error": msg})
                continue
            existing = self.repo.by_code(data.code)
            if existing:
                for k, v in data.model_dump(exclude={"predecessor_ids"}).items():
                    setattr(existing, k, v)
                order = existing
                updated += 1
            else:
                order = Order(**data.model_dump(exclude={"predecessor_ids"}))
                self.db.add(order)
                created += 1
            dep_codes = [c.strip() for c in (row.get("predecessor_codes") or "").split(";") if c.strip()]
            pending_deps.append((order, dep_codes, line))
        self.db.flush()
        for order, dep_codes, line in pending_deps:
            if not dep_codes:
                continue
            ids = []
            for c in dep_codes:
                p = self.repo.by_code(c)
                if p is None or p.id == order.id:
                    errors.append({"line": line, "code": order.code, "error": f"invalid predecessor '{c}'"})
                else:
                    ids.append(p.id)
            self.repo.set_predecessors(order, ids)
        self.activity.log("orders", "imported", f"CSV import: {created} created, {updated} updated, {len(errors)} rejected")
        self.db.commit()
        return OrderImportResult(created=created, updated=updated, errors=errors)


# ====================================================================== machines
class MachineService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = MachineRepository(db)
        self.activity = ActivityRepository(db)

    def get(self, machine_id: int) -> Machine:
        m = self.repo.get(machine_id)
        if m is None:
            raise NotFoundError(f"Machine {machine_id} not found")
        return m

    def create(self, data: MachineCreate) -> Machine:
        if self.repo.by_code(data.code):
            raise ConflictError(f"Machine code '{data.code}' already exists")
        m = self.repo.add(Machine(**data.model_dump()))
        self.activity.log("machines", "created", f"Machine {m.code} ({m.name}) added", m.id)
        self.db.commit()
        return m

    def update(self, machine_id: int, data: MachineUpdate) -> Machine:
        m = self.get(machine_id)
        other = self.repo.by_code(data.code)
        if other and other.id != machine_id:
            raise ConflictError(f"Machine code '{data.code}' already exists")
        changes = [k for k, v in data.model_dump().items() if getattr(m, k) != v]
        for k, v in data.model_dump().items():
            setattr(m, k, v)
        self.activity.log("machines", "updated", f"Machine {m.code} updated ({', '.join(changes) or 'no changes'})", m.id)
        self.db.commit()
        return m

    def delete(self, machine_id: int) -> None:
        m = self.get(machine_id)
        in_use = self.db.scalar(select(ScheduleAssignment.id).where(ScheduleAssignment.machine_id == machine_id).limit(1))
        referenced = self.db.scalar(select(Order.id).where(Order.required_machine_id == machine_id).limit(1))
        if referenced:
            raise ConflictError(f"Machine {m.code} is required by at least one order; change those orders first")
        code = m.code
        self.repo.delete(m)
        self.activity.log("machines", "deleted",
                          f"Machine {code} deleted" + (" (its schedule assignments were removed)" if in_use else ""))
        self.db.commit()

    def add_window(self, machine_id: int, data: MaintenanceIn) -> MaintenanceWindow:
        m = self.get(machine_id)
        for w in m.maintenance_windows:
            if data.start_time < w.end_time and w.start_time < data.end_time:
                raise ConflictError("The window overlaps an existing maintenance window on this machine")
        w = MaintenanceWindow(machine_id=machine_id, **data.model_dump())
        self.db.add(w)
        self.db.flush()
        self.activity.log("machines", "maintenance",
                          f"{data.kind.title()} window on {m.code}: {data.start_time:%d %b %H:%M} – {data.end_time:%d %b %H:%M}",
                          m.id)
        self.db.commit()
        self.db.refresh(m)
        return w

    def delete_window(self, machine_id: int, window_id: int) -> None:
        w = self.repo.get_window(machine_id, window_id)
        if w is None:
            raise NotFoundError("Maintenance window not found")
        self.db.delete(w)
        self.activity.log("machines", "maintenance", f"Maintenance window #{window_id} removed", machine_id)
        self.db.commit()


# ====================================================================== tariffs
class TariffService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = TariffRepository(db)
        self.activity = ActivityRepository(db)

    @staticmethod
    def validate(data: TariffProfileIn) -> tuple[list[str], list[str]]:
        return validate_rates([HourlyRate(r.hour, r.price_per_kwh, r.period) for r in data.rates])

    @staticmethod
    def warnings_for(p: TariffProfile) -> list[str]:
        return validate_rates([HourlyRate(r.hour, r.price_per_kwh, r.period) for r in p.rates])[1]

    @staticmethod
    def summary(p: TariffProfile) -> dict:
        out = {}
        for period in ("peak", "normal", "offpeak"):
            prices = [r.price_per_kwh for r in p.rates if r.period == period]
            out[period] = {"hours": len(prices), "min": min(prices) if prices else None,
                           "max": max(prices) if prices else None,
                           "avg": round(sum(prices) / len(prices), 4) if prices else None}
        all_p = [r.price_per_kwh for r in p.rates]
        out["daily_average"] = round(sum(all_p) / len(all_p), 4) if all_p else None
        return out

    def get(self, profile_id: int) -> TariffProfile:
        p = self.repo.get(profile_id)
        if p is None:
            raise NotFoundError(f"Tariff profile {profile_id} not found")
        return p

    def _apply(self, p: TariffProfile, data: TariffProfileIn) -> None:
        errors, _ = self.validate(data)
        if errors:
            raise ValidationFailed("Tariff validation failed", errors)
        clash = self.db.scalar(select(TariffProfile.id).where(TariffProfile.name == data.name))
        if clash and clash != p.id:
            raise ConflictError(f"A tariff named '{data.name}' already exists")
        p.name, p.description = data.name, data.description
        p.valid_from, p.valid_to = data.valid_from, data.valid_to
        p.rates.clear()
        self.db.flush()
        for r in sorted(data.rates, key=lambda r: r.hour):
            p.rates.append(TariffRate(hour=r.hour, price_per_kwh=r.price_per_kwh, period=r.period))
        if data.is_active:
            self.repo.deactivate_all()
            p.is_active = True

    def create(self, data: TariffProfileIn) -> TariffProfile:
        p = TariffProfile(name=data.name, valid_from=data.valid_from, valid_to=data.valid_to)
        self.db.add(p)
        self._apply(p, data)
        self.db.flush()
        if data.is_active:
            p.is_active = True
        self.activity.log("tariffs", "created", f"Tariff profile '{p.name}' created", p.id)
        self.db.commit()
        self.db.refresh(p)
        return p

    def update(self, profile_id: int, data: TariffProfileIn) -> TariffProfile:
        p = self.get(profile_id)
        was_active = p.is_active
        self._apply(p, data)
        if was_active and not data.is_active:
            p.is_active = True  # deactivate only by activating another profile
        self.activity.log("tariffs", "updated", f"Tariff profile '{p.name}' updated", p.id)
        self.db.commit()
        self.db.refresh(p)
        return p

    def activate(self, profile_id: int) -> TariffProfile:
        p = self.get(profile_id)
        self.repo.deactivate_all()
        self.db.flush()
        p.is_active = True
        self.activity.log("tariffs", "activated", f"Tariff profile '{p.name}' is now active", p.id)
        self.db.commit()
        self.db.refresh(p)
        return p

    def delete(self, profile_id: int) -> None:
        p = self.get(profile_id)
        if p.is_active:
            raise ConflictError("The active tariff profile cannot be deleted; activate another profile first")
        name = p.name
        self.repo.delete(p)
        self.activity.log("tariffs", "deleted", f"Tariff profile '{name}' deleted")
        self.db.commit()


# ====================================================================== settings
class SettingsService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = SettingsRepository(db)

    @staticmethod
    def to_out(s: SiteSettings) -> dict:
        return {
            "plant_name": s.plant_name, "currency": s.currency, "horizon_start": s.horizon_start,
            "horizon_end": s.horizon_start + timedelta(days=s.horizon_days), "horizon_days": s.horizon_days,
            "slot_minutes": s.slot_minutes, "max_power_kw": s.max_power_kw,
            "solver_time_limit_s": s.solver_time_limit_s, "is_demo_data": s.is_demo_data,
        }

    def get(self) -> SiteSettings:
        s = self.repo.current()
        if s is None:
            from app.services.workspace import ensure_workspace
            s = ensure_workspace(self.db)
            self.db.commit()
        return s

    def update(self, data: SettingsIn) -> SiteSettings:
        s = self.repo.current()
        if data.horizon_start.minute % data.slot_minutes or data.horizon_start.second:
            raise ValidationFailed("horizon_start must align with the slot length")
        if s is None:
            s = SiteSettings(**data.model_dump())
            self.db.add(s)
        else:
            for k, v in data.model_dump().items():
                setattr(s, k, v)
        ActivityRepository(self.db).log("settings", "updated",
                                        f"Planning horizon {data.horizon_start:%d %b %H:%M} + {data.horizon_days} d, "
                                        f"{data.slot_minutes}-min slots")
        self.db.commit()
        return s


def now_in_horizon(settings: SiteSettings) -> datetime:
    """Current plant time clamped into the planning horizon."""
    now = datetime.now().replace(second=0, microsecond=0)
    end = settings.horizon_start + timedelta(days=settings.horizon_days)
    return min(max(now, settings.horizon_start), end)
