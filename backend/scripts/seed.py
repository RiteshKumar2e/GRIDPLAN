"""Load a sample plant into ONE existing account's workspace (development / evaluation only).

    python -m scripts.seed --email someone@example.com            # refuses if that workspace has orders
    python -m scripts.seed --email someone@example.com --replace  # overwrite that account's planning data

Nothing is ever seeded automatically: new accounts start with an empty workspace.

The data describes a fictional automotive-components plant and is labelled as
demonstration data everywhere in the UI.  The planning horizon starts
tomorrow at 00:00 (plant time), so every planned order lies in the future;
the dashboard tariff status always reflects the real current hour.
"""
from __future__ import annotations

import argparse
import sys
from datetime import date, datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.config import ConfigurationError, get_settings
from app.database.session import build_engine
from app.models import (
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
    TariffRate,
    User,
)
from app.core.security import normalise_email
from app.database.tenancy import set_owner

DEMO_NOTE = "Demonstration data"


def tod_rates(offpeak: float, normal: float, peak: float, evening_peak: float) -> list[tuple[int, float, str]]:
    """Time-of-day industrial tariff: night off-peak, morning & evening peaks."""
    rates = []
    for h in range(24):
        if h >= 22 or h < 6:
            rates.append((h, offpeak, "offpeak"))
        elif 9 <= h < 12:
            rates.append((h, peak, "peak"))
        elif 18 <= h < 22:
            rates.append((h, evening_peak, "peak"))
        else:
            rates.append((h, normal, "normal"))
    return rates


def demo_dataset(today: date):
    d0 = datetime.combine(today, datetime.min.time())
    at = lambda hours: d0 + timedelta(hours=hours)  # noqa: E731

    settings = SiteSettings(plant_name="Demonstration Plant · Pune Components Works", currency="INR",
                            horizon_start=d0, horizon_days=3, slot_minutes=30, max_power_kw=420.0,
                            solver_time_limit_s=10.0, is_demo_data=True)

    machines = [
        Machine(code="MCH-01", name="Hydraulic Press HP-400", machine_type="press", capacity_per_hour=120,
                base_power_kw=18, supported_operations=["forming", "stamping"], notes=DEMO_NOTE),
        Machine(code="MCH-02", name="Hydraulic Press HP-250", machine_type="press", capacity_per_hour=70,
                base_power_kw=12, available_from_hour=6, available_to_hour=22, supported_operations=["stamping"],
                notes=f"{DEMO_NOTE}. Lower throughput press, operated on two shifts (06:00–22:00)."),
        Machine(code="MCH-03", name="CNC Machining Centre VMC-850", machine_type="cnc", capacity_per_hour=40,
                base_power_kw=15, supported_operations=["drilling", "milling"], notes=DEMO_NOTE),
        Machine(code="MCH-04", name="Heat Treatment Furnace HT-2", machine_type="furnace", capacity_per_hour=200,
                base_power_kw=25, supported_operations=["annealing", "hardening"], notes=DEMO_NOTE),
        Machine(code="MCH-05", name="CNC Turning Centre TL-300", machine_type="cnc", capacity_per_hour=30,
                base_power_kw=10, available_from_hour=6, available_to_hour=22,
                supported_operations=["drilling", "turning"], notes=f"{DEMO_NOTE}. Two shifts (06:00–22:00)."),
    ]
    machines[2].maintenance_windows.append(MaintenanceWindow(start_time=at(10), end_time=at(14), kind="planned",
                                                             reason="Spindle bearing inspection"))
    machines[3].maintenance_windows.append(MaintenanceWindow(start_time=at(30), end_time=at(34), kind="planned",
                                                             reason="Thermocouple calibration"))

    valid_from, valid_to = today - timedelta(days=31), today + timedelta(days=365)
    tariffs = [
        TariffProfile(name="Industrial ToD · Standard", is_active=True, valid_from=valid_from, valid_to=valid_to,
                      description=f"{DEMO_NOTE}. Time-of-day HT industrial tariff: night off-peak, "
                                  "morning (09–12) and evening (18–22) peaks."),
        TariffProfile(name="Industrial ToD · Summer peak", valid_from=valid_from, valid_to=valid_to,
                      description=f"{DEMO_NOTE}. Steeper peak surcharges for high-demand months."),
        TariffProfile(name="Flat-rate contract", valid_from=valid_from, valid_to=valid_to,
                      description=f"{DEMO_NOTE}. Single price for every hour: shifting load cannot save money."),
    ]
    for profile, rates in zip(tariffs, (tod_rates(5.20, 7.40, 10.80, 11.60), tod_rates(5.00, 7.90, 12.90, 14.20),
                                        [(h, 7.80, "normal") for h in range(24)])):
        profile.rates = [TariffRate(hour=h, price_per_kwh=p, period=per) for h, p, per in rates]

    # (code, product, qty, minutes, type, operation, priority, release_h, deadline_h, power_kw, predecessors)
    spec = [
        ("ORD-1001", "Brake mounting bracket", 480, 240, "press", "stamping", 3, 0, 30, 95, []),
        ("ORD-1002", "Seat rail stamping", 360, 180, "press", "stamping", 2, 4, 40, 80, []),
        ("ORD-1003", "Door hinge plate", 600, 300, "press", "forming", 2, 0, 60, 110, []),
        ("ORD-1004", "Chassis cross-member", 240, 240, "press", "stamping", 4, 0, 20, 120, []),
        ("ORD-1005", "Gearbox housing machining", 120, 300, "cnc", "milling", 3, 0, 36, 45, []),
        ("ORD-1006", "Pump shaft turning", 150, 240, "cnc", "turning", 2, 6, 54, 30, []),
        ("ORD-1007", "Flange drilling", 200, 180, "cnc", "drilling", 1, 0, 70, 35, []),
        ("ORD-1008", "Valve body milling", 90, 270, "cnc", "milling", 2, 12, 66, 50, []),
        ("ORD-1009", "Bracket hardening", 480, 180, "furnace", "hardening", 3, 0, 48, 160, ["ORD-1001"]),
        ("ORD-1010", "Shaft annealing", 150, 240, "furnace", "annealing", 2, 0, 70, 140, ["ORD-1006"]),
        ("ORD-1011", "Gear blank normalising", 400, 300, "furnace", "annealing", 2, 0, 60, 150, []),
        ("ORD-1012", "Spring clip stamping", 900, 300, "press", "stamping", 1, 24, 72, 70, []),
    ]
    orders = {}
    for code, product, qty, minutes, mtype, op, prio, rel, dl, kw, _ in spec:
        orders[code] = Order(code=code, product_name=product, quantity=qty, processing_minutes=minutes,
                             machine_type=mtype, operation=op, priority=prio, release_time=at(rel), deadline=at(dl),
                             power_kw=kw, status="pending", notes=DEMO_NOTE)
    for code, product, qty, minutes, mtype, op in (
        ("ORD-0991", "Mounting plate stamping", 300, 150, "press", "stamping"),
        ("ORD-0992", "Hub bore machining", 80, 200, "cnc", "milling"),
    ):
        orders[code] = Order(code=code, product_name=product, quantity=qty, processing_minutes=minutes,
                             machine_type=mtype, operation=op, priority=2, release_time=at(-48), deadline=at(-12),
                             power_kw=60, status="completed", notes=f"{DEMO_NOTE}. Completed before the horizon.")
    deps = [(code, pred) for code, *_rest, preds in spec for pred in preds]
    return settings, machines, tariffs, orders, deps


def load_dataset(db: Session, owner_id: int, start: date) -> dict:
    """Insert the sample plant into ONE account's workspace (replacing that account's data)."""
    set_owner(db, owner_id)
    for model in (ScheduleAssignment, Schedule, OptimizationRun, Scenario, OrderDependency,
                  Order, MaintenanceWindow, Machine, TariffRate, TariffProfile, SiteSettings):
        db.execute(delete(model).where(model.owner_id == owner_id))
    db.flush()
    settings, machines, tariffs, orders, deps = demo_dataset(start)
    db.add(settings)
    db.add_all(machines)
    db.add_all(tariffs)
    db.add_all(orders.values())
    db.flush()
    for code, pred in deps:
        db.add(OrderDependency(order_id=orders[code].id, predecessor_id=orders[pred].id))
    db.commit()
    return {"settings": settings, "machines": machines, "tariffs": tariffs, "orders": orders, "deps": deps}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--email", required=True, help="the existing account whose workspace receives the sample plant")
    parser.add_argument("--replace", action="store_true", help="replace that account's existing planning data")
    args = parser.parse_args()
    try:
        cfg = get_settings()
    except ConfigurationError as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        return 2
    engine = build_engine(cfg.turso_database_url, cfg.turso_auth_token)
    with Session(engine, expire_on_commit=False) as db:
        user = db.scalar(select(User).where(User.email == normalise_email(args.email)))
        if user is None:
            print("No account with that email exists. Register it first.", file=sys.stderr)
            return 1
        set_owner(db, user.id)
        existing = db.scalar(select(func.count()).select_from(Order)) or 0
        if existing and not args.replace:
            print(f"That workspace already holds {existing} orders. Re-run with --replace to overwrite it.",
                  file=sys.stderr)
            return 1
        data = load_dataset(db, user.id, date.today() + timedelta(days=1))
    print(f"Loaded the sample plant into account #{user.id}: {len(data['machines'])} machines, "
          f"{len(data['orders'])} orders, {len(data['tariffs'])} tariff profiles.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
