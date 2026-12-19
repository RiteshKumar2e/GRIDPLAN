"""Orders, machines, tariffs and settings endpoints."""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, File, Query, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.core.exceptions import ValidationFailed
from app.database.session import get_db
from app.schemas.resources import (
    MachineCreate,
    MachineOut,
    MachineUpdate,
    MaintenanceIn,
    MaintenanceOut,
    OrderCreate,
    OrderImportResult,
    OrderOut,
    OrderStatusUpdate,
    OrderUpdate,
    SettingsIn,
    SettingsOut,
    TariffProfileIn,
    TariffProfileOut,
    TariffValidation,
)
from app.services.catalog import MachineService, OrderService, SettingsService, TariffService

orders = APIRouter(prefix="/orders", tags=["Orders"])
machines = APIRouter(prefix="/machines", tags=["Machines"])
tariffs = APIRouter(prefix="/tariffs", tags=["Energy tariffs"])
settings = APIRouter(prefix="/settings", tags=["Settings"])


# ------------------------------------------------------------------ orders
@orders.get("", response_model=list[OrderOut])
def list_orders(
    q: str | None = Query(None, max_length=100, description="Search code or product"),
    status_: str | None = Query(None, alias="status", description="Comma-separated statuses"),
    machine_type: str | None = None,
    priority: int | None = Query(None, ge=1, le=4),
    sort: str = "deadline",
    order: Literal["asc", "desc"] = "asc",
    db: Session = Depends(get_db),
):
    return OrderService(db).repo.search(q=q, status=status_, machine_type=machine_type, priority=priority,
                                        sort=sort, order=order)


@orders.get("/export", response_class=Response, responses={200: {"content": {"text/csv": {}}}})
def export_orders(db: Session = Depends(get_db)):
    svc = OrderService(db)
    content = svc.export_csv(list(svc.repo.search(sort="code")))
    return Response(content, media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="gridplan-orders.csv"'})


@orders.post("/import", response_model=OrderImportResult)
async def import_orders(file: UploadFile = File(...), db: Session = Depends(get_db)):
    raw = await file.read()
    if len(raw) > 2_000_000:
        raise ValidationFailed("CSV file is larger than 2 MB")
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise ValidationFailed("CSV must be UTF-8 encoded") from exc
    return OrderService(db).import_csv(text)


@orders.post("", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
def create_order(data: OrderCreate, db: Session = Depends(get_db)):
    return OrderService(db).create(data)


@orders.get("/{order_id}", response_model=OrderOut)
def get_order(order_id: int, db: Session = Depends(get_db)):
    return OrderService(db).get(order_id)


@orders.put("/{order_id}", response_model=OrderOut)
def update_order(order_id: int, data: OrderUpdate, db: Session = Depends(get_db)):
    return OrderService(db).update(order_id, data)


@orders.patch("/{order_id}/status", response_model=OrderOut)
def update_order_status(order_id: int, data: OrderStatusUpdate, db: Session = Depends(get_db)):
    return OrderService(db).set_status(order_id, data.status)


@orders.delete("/{order_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_order(order_id: int, db: Session = Depends(get_db)):
    OrderService(db).delete(order_id)


# ------------------------------------------------------------------ machines
@machines.get("", response_model=list[MachineOut])
def list_machines(db: Session = Depends(get_db)):
    return MachineService(db).repo.all()


@machines.post("", response_model=MachineOut, status_code=status.HTTP_201_CREATED)
def create_machine(data: MachineCreate, db: Session = Depends(get_db)):
    return MachineService(db).create(data)


@machines.get("/{machine_id}", response_model=MachineOut)
def get_machine(machine_id: int, db: Session = Depends(get_db)):
    return MachineService(db).get(machine_id)


@machines.put("/{machine_id}", response_model=MachineOut)
def update_machine(machine_id: int, data: MachineUpdate, db: Session = Depends(get_db)):
    return MachineService(db).update(machine_id, data)


@machines.delete("/{machine_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_machine(machine_id: int, db: Session = Depends(get_db)):
    MachineService(db).delete(machine_id)


@machines.post("/{machine_id}/maintenance", response_model=MaintenanceOut, status_code=status.HTTP_201_CREATED)
def add_maintenance(machine_id: int, data: MaintenanceIn, db: Session = Depends(get_db)):
    return MachineService(db).add_window(machine_id, data)


@machines.delete("/{machine_id}/maintenance/{window_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_maintenance(machine_id: int, window_id: int, db: Session = Depends(get_db)):
    MachineService(db).delete_window(machine_id, window_id)


# ------------------------------------------------------------------ tariffs
def _tariff_out(p) -> dict:
    out = TariffProfileOut.model_validate(p).model_dump()
    out["warnings"] = TariffService.warnings_for(p)
    out["summary"] = TariffService.summary(p)
    return out


@tariffs.get("", response_model=list[TariffProfileOut])
def list_tariffs(db: Session = Depends(get_db)):
    return [_tariff_out(p) for p in TariffService(db).repo.all()]


@tariffs.post("/validate", response_model=TariffValidation)
def validate_tariff(data: TariffProfileIn):
    errors, warnings = TariffService.validate(data)
    return {"valid": not errors, "errors": errors, "warnings": warnings}


@tariffs.post("", response_model=TariffProfileOut, status_code=status.HTTP_201_CREATED)
def create_tariff(data: TariffProfileIn, db: Session = Depends(get_db)):
    return _tariff_out(TariffService(db).create(data))


@tariffs.get("/{profile_id}", response_model=TariffProfileOut)
def get_tariff(profile_id: int, db: Session = Depends(get_db)):
    return _tariff_out(TariffService(db).get(profile_id))


@tariffs.put("/{profile_id}", response_model=TariffProfileOut)
def update_tariff(profile_id: int, data: TariffProfileIn, db: Session = Depends(get_db)):
    return _tariff_out(TariffService(db).update(profile_id, data))


@tariffs.post("/{profile_id}/activate", response_model=TariffProfileOut)
def activate_tariff(profile_id: int, db: Session = Depends(get_db)):
    return _tariff_out(TariffService(db).activate(profile_id))


@tariffs.delete("/{profile_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_tariff(profile_id: int, db: Session = Depends(get_db)):
    TariffService(db).delete(profile_id)


# ------------------------------------------------------------------ settings
@settings.get("", response_model=SettingsOut)
def get_settings_(db: Session = Depends(get_db)):
    return SettingsService.to_out(SettingsService(db).get())


@settings.put("", response_model=SettingsOut)
def update_settings(data: SettingsIn, db: Session = Depends(get_db)):
    return SettingsService.to_out(SettingsService(db).update(data))
