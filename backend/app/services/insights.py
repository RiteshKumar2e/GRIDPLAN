"""Overview dashboard and report generation (all figures come from stored data)."""
from __future__ import annotations

import csv
import io
from collections import defaultdict
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError, ValidationFailed
from app.repositories.repos import (
    ActivityRepository,
    MachineRepository,
    OrderRepository,
    RunRepository,
    ScenarioRepository,
    ScheduleRepository,
    SettingsRepository,
    TariffRepository,
)
from app.services.optimization import run_out
from app.services.schedules import ScheduleService

PRIORITY = {1: "low", 2: "medium", 3: "high", 4: "critical"}


class DashboardService:
    def __init__(self, db: Session):
        self.db = db

    def tariff_status(self, now: datetime) -> dict | None:
        p = TariffRepository(self.db).active()
        if p is None:
            return None
        rates = sorted(p.rates, key=lambda r: r.hour)
        cur = rates[now.hour]
        nxt = None
        for k in range(1, 25):
            r = rates[(now.hour + k) % 24]
            if r.period != cur.period:
                nxt = {"at": (now.replace(minute=0, second=0, microsecond=0) + timedelta(hours=k)).isoformat(),
                       "period": r.period, "price_per_kwh": r.price_per_kwh}
                break
        return {
            "profile_id": p.id, "profile_name": p.name, "valid_today": p.valid_from <= now.date() <= p.valid_to,
            "current_hour": now.hour, "current_price": cur.price_per_kwh, "current_period": cur.period,
            "next_change": nxt,
            "rates": [{"hour": r.hour, "price_per_kwh": r.price_per_kwh, "period": r.period} for r in rates],
        }

    def overview(self) -> dict:
        now = datetime.now().replace(microsecond=0)
        settings = SettingsRepository(self.db).current()
        orders = list(OrderRepository(self.db).list())
        machines = list(MachineRepository(self.db).all())
        counts: dict[str, int] = defaultdict(int)
        for o in orders:
            counts[o.status] += 1

        sched_service = ScheduleService(self.db)
        active = ScheduleRepository(self.db).active()
        active_info = None
        planned_end: dict[int, datetime] = {}
        if active:
            conflicts, kpis = sched_service.analyse(active)
            planned_end = {a.order_id: a.end_time for a in active.assignments}
            active_info = {
                "id": active.id, "version": active.version, "name": active.name, "kind": active.kind,
                "status_label": active.status_label, "created_at": active.created_at,
                "total_cost": kpis["total_cost"], "total_energy_kwh": kpis["total_energy_kwh"],
                "cost_by_period": kpis["cost_by_period"], "peak_load_kw": kpis["peak_load_kw"],
                "average_utilization_pct": kpis["average_utilization_pct"],
                "machine_utilization": kpis["machine_utilization"],
                "deadline_compliance_pct": kpis["deadline_compliance_pct"],
                "assignments": len(active.assignments),
                "conflicts": [c.to_dict() for c in conflicts],
                "tariff_note": kpis.get("tariff_note"),
            }
            # production performance per day
            per_day: dict[str, dict] = defaultdict(lambda: {"planned_units": 0, "due_units": 0, "energy_cost": 0.0})
            for a in active.assignments:
                d = a.end_time.date().isoformat()
                per_day[d]["planned_units"] += a.order.quantity
                per_day[d]["energy_cost"] += a.cost
            for o in orders:
                if o.status != "cancelled" and active.horizon_start <= o.deadline <= active.horizon_end:
                    per_day[o.deadline.date().isoformat()]["due_units"] += o.quantity
            active_info["daily"] = [{"date": k, **{kk: round(vv, 2) for kk, vv in v.items()}}
                                    for k, v in sorted(per_day.items())]

        open_orders = [o for o in orders if o.status not in ("completed", "cancelled")]
        upcoming = sorted(open_orders, key=lambda o: o.deadline)[:8]
        deadlines = []
        for o in upcoming:
            end = planned_end.get(o.id)
            risk = "unscheduled" if end is None else ("late" if end > o.deadline else "on_track")
            deadlines.append({"order_id": o.id, "code": o.code, "product_name": o.product_name, "deadline": o.deadline,
                              "priority": o.priority, "status": o.status, "planned_end": end, "risk": risk,
                              "slack_hours": round((o.deadline - end).total_seconds() / 3600, 1) if end else None})

        runs = RunRepository(self.db).recent(5)
        return {
            "generated_at": now,
            "is_demo_data": bool(settings and settings.is_demo_data),
            "plant_name": settings.plant_name if settings else None,
            "currency": settings.currency if settings else None,
            "horizon": {"start": settings.horizon_start,
                        "end": settings.horizon_start + timedelta(days=settings.horizon_days)} if settings else None,
            "orders": {"total": len(orders), "by_status": dict(counts),
                       "completed": counts.get("completed", 0),
                       "pending": counts.get("pending", 0) + counts.get("scheduled", 0) + counts.get("in_progress", 0)},
            "machines": {"total": len(machines), "active": sum(m.status == "active" for m in machines),
                         "by_status": {s: sum(m.status == s for m in machines) for s in ("active", "maintenance", "offline")}},
            "tariff": self.tariff_status(now),
            "active_schedule": active_info,
            "upcoming_deadlines": deadlines,
            "recent_runs": [run_out(r) | {"result": {"comparison": r.result.get("comparison"),
                                                     "status_description": r.result.get("status_description")}}
                            for r in runs],
            "activity": [{"id": a.id, "created_at": a.created_at, "category": a.category, "action": a.action,
                          "message": a.message} for a in ActivityRepository(self.db).recent(12)],
        }


# =================================================================== reports
REPORT_TYPES = {
    "schedule": "Production schedule",
    "energy-cost": "Energy cost",
    "optimization": "Optimization runs",
    "utilization": "Machine utilization",
    "deadline-compliance": "Deadline compliance",
    "scenario-comparison": "Scenario comparison",
}


class ReportService:
    def __init__(self, db: Session):
        self.db = db

    def catalog(self) -> list[dict]:
        active = ScheduleRepository(self.db).active()
        return [{"type": k, "title": v, "schedule_id": active.id if active else None} for k, v in REPORT_TYPES.items()]

    def _load_schedule(self, schedule_id: int | None):
        repo = ScheduleRepository(self.db)
        s = repo.with_assignments(schedule_id) if schedule_id else repo.active()
        if s is None:
            raise NotFoundError("No schedule available. Run an optimization first." if not schedule_id
                                else f"Schedule {schedule_id} not found")
        return s

    def build(self, report_type: str, schedule_id: int | None = None) -> dict:
        if report_type not in REPORT_TYPES:
            raise ValidationFailed(f"Unknown report type '{report_type}'")
        settings = SettingsRepository(self.db).current()
        cur = settings.currency if settings else ""
        out = {"type": report_type, "title": REPORT_TYPES[report_type], "generated_at": datetime.now().replace(microsecond=0),
               "currency": cur, "summary": {}, "columns": [], "rows": [],
               "is_demo_data": bool(settings and settings.is_demo_data)}
        if report_type in ("schedule", "energy-cost", "utilization", "deadline-compliance"):
            s = self._load_schedule(schedule_id)
            conflicts, kpis = ScheduleService(self.db).analyse(s)
            out["schedule"] = {"id": s.id, "version": s.version, "name": s.name, "kind": s.kind,
                               "status_label": s.status_label, "horizon_start": s.horizon_start,
                               "horizon_end": s.horizon_end}
            handler = {"schedule": self._schedule_report, "energy-cost": self._energy_cost,
                       "utilization": self._utilization, "deadline-compliance": self._deadline_compliance}[report_type]
            handler(out, s, kpis, conflicts)
        elif report_type == "optimization":
            self._optimization(out)
        else:
            self._scenarios(out)
        return out

    @staticmethod
    def _schedule_rows(s):
        return sorted(s.assignments, key=lambda a: (a.start_time, a.machine.code))

    def _schedule_report(self, out, s, kpis, conflicts):
        out["columns"] = [c("order", "Order"), c("product", "Product"), c("machine", "Machine"), c("start", "Start"),
                          c("end", "End"), c("deadline", "Deadline"), c("hours", "Hours"), c("power_kw", "Load kW"),
                          c("energy_kwh", "Energy kWh"), c("cost", f"Cost ({out['currency']})"), c("flags", "Flags")]
        for a in self._schedule_rows(s):
            out["rows"].append({
                "order": a.order.code, "product": a.order.product_name, "machine": a.machine.code,
                "start": a.start_time.isoformat(sep=" ", timespec="minutes"),
                "end": a.end_time.isoformat(sep=" ", timespec="minutes"),
                "deadline": a.order.deadline.isoformat(sep=" ", timespec="minutes"),
                "hours": round((a.end_time - a.start_time).total_seconds() / 3600, 2), "power_kw": a.power_kw,
                "energy_kwh": a.energy_kwh, "cost": a.cost,
                "flags": " ".join(f for f, on in (("locked", a.locked), ("preserved", a.preserved)) if on),
            })
        out["summary"] = {"assignments": len(s.assignments), "total_cost": kpis["total_cost"],
                          "total_energy_kwh": kpis["total_energy_kwh"], "makespan_hours": kpis["makespan_hours"],
                          "conflicts": len(conflicts)}

    def _energy_cost(self, out, s, kpis, conflicts):
        out["columns"] = [c("order", "Order"), c("machine", "Machine"), c("start", "Start"), c("end", "End"),
                          c("energy_kwh", "Energy kWh"), c("cost", f"Cost ({out['currency']})"),
                          c("avg_price", f"Avg price ({out['currency']}/kWh)")]
        for a in self._schedule_rows(s):
            out["rows"].append({"order": a.order.code, "machine": a.machine.code,
                                "start": a.start_time.isoformat(sep=" ", timespec="minutes"),
                                "end": a.end_time.isoformat(sep=" ", timespec="minutes"),
                                "energy_kwh": a.energy_kwh, "cost": a.cost,
                                "avg_price": round(a.cost / a.energy_kwh, 4) if a.energy_kwh else None})
        out["summary"] = {"total_cost": kpis["total_cost"], "total_energy_kwh": kpis["total_energy_kwh"],
                          "average_price_per_kwh": kpis["average_price_per_kwh"],
                          "cost_by_period": kpis["cost_by_period"], "energy_by_period": kpis["energy_by_period"],
                          "peak_period_cost_share_pct": kpis["peak_period_cost_share_pct"],
                          "peak_load_kw": kpis["peak_load_kw"], "tariff_note": kpis.get("tariff_note")}

    def _utilization(self, out, s, kpis, conflicts):
        machines = {m.id: m for m in MachineRepository(self.db).all()}
        out["columns"] = [c("machine", "Machine"), c("name", "Name"), c("type", "Type"), c("busy_hours", "Busy h"),
                          c("available_hours", "Available h"), c("utilization_pct", "Utilization %"),
                          c("jobs", "Orders")]
        for u in kpis["machine_utilization"]:
            m = machines.get(u["machine_id"])
            out["rows"].append({"machine": u["code"], "name": m.name if m else "", "type": m.machine_type if m else "",
                                "busy_hours": u["busy_hours"], "available_hours": u["available_hours"],
                                "utilization_pct": u["utilization_pct"],
                                "jobs": sum(1 for a in s.assignments if a.machine_id == u["machine_id"])})
        out["summary"] = {"average_utilization_pct": kpis["average_utilization_pct"]}

    def _deadline_compliance(self, out, s, kpis, conflicts):
        out["columns"] = [c("order", "Order"), c("product", "Product"), c("priority", "Priority"),
                          c("deadline", "Deadline"), c("planned_end", "Planned end"), c("slack_hours", "Slack h"),
                          c("result", "Result")]
        planned = {a.order_id: a for a in s.assignments}
        on_time = late = unscheduled = 0
        for o in OrderRepository(self.db).search(sort="deadline"):
            if o.status == "cancelled":
                continue
            a = planned.get(o.id)
            if a is None and o.status == "completed":
                continue
            if a is None:
                result, slack, end = "unscheduled", None, None
                unscheduled += 1
            else:
                slack = round((o.deadline - a.end_time).total_seconds() / 3600, 2)
                result = "on time" if slack >= 0 else "late"
                end = a.end_time.isoformat(sep=" ", timespec="minutes")
                on_time += slack >= 0
                late += slack < 0
            out["rows"].append({"order": o.code, "product": o.product_name, "priority": PRIORITY.get(o.priority),
                                "deadline": o.deadline.isoformat(sep=" ", timespec="minutes"), "planned_end": end,
                                "slack_hours": slack, "result": result})
        total = on_time + late + unscheduled
        out["summary"] = {"on_time": on_time, "late": late, "unscheduled": unscheduled,
                          "compliance_pct": round(on_time / total * 100, 2) if total else None}

    def _optimization(self, out):
        out["columns"] = [c("run", "Run"), c("created_at", "Created"), c("trigger", "Trigger"),
                          c("status", "Solver status"), c("scheduled", "Scheduled"),
                          c("baseline_cost", "Baseline cost"), c("optimized_cost", "Optimized cost"),
                          c("difference", "Difference"), c("reduction_pct", "Reduction %"), c("ms", "Time ms")]
        runs = RunRepository(self.db).recent(200)
        for r in runs:
            out["rows"].append({"run": r.id, "created_at": r.created_at.isoformat(sep=" ", timespec="minutes"),
                                "trigger": r.trigger, "status": r.solver_status,
                                "scheduled": f"{r.jobs_scheduled}/{r.jobs_total}", "baseline_cost": r.baseline_cost,
                                "optimized_cost": r.objective_cost, "difference": r.cost_difference,
                                "reduction_pct": r.cost_reduction_pct, "ms": r.execution_ms})
        out["summary"] = {"runs": len(runs), "optimal": sum(r.solver_status == "optimal" for r in runs),
                          "feasible": sum(r.solver_status == "feasible" for r in runs)}

    def _scenarios(self, out):
        out["columns"] = [c("scenario", "Scenario"), c("created_at", "Created"), c("applied", "Changes"),
                          c("status", "Simulated status"), c("reference_cost", "Reference cost"),
                          c("simulated_cost", "Simulated cost"), c("cost_delta", "Cost Δ"),
                          c("compliance_delta", "Compliance Δ pts"), c("makespan_delta", "Completion Δ h")]
        for sc in ScenarioRepository(self.db).recent(200):
            r = sc.result or {}
            ref = (r.get("reference") or {}).get("kpis") or {}
            sim = (r.get("simulated") or {}).get("kpis") or {}
            d = r.get("deltas") or {}
            out["rows"].append({"scenario": sc.name, "created_at": sc.created_at.isoformat(sep=" ", timespec="minutes"),
                                "applied": "; ".join(r.get("applied", [])), "status": sc.status,
                                "reference_cost": ref.get("total_cost"), "simulated_cost": sim.get("total_cost"),
                                "cost_delta": d.get("total_cost"), "compliance_delta": d.get("deadline_compliance_pct"),
                                "makespan_delta": d.get("makespan_hours")})
        out["summary"] = {"scenarios": len(out["rows"]), "note": "All rows are simulations, not production results."}

    @staticmethod
    def to_csv(report: dict) -> str:
        buf = io.StringIO()
        cols = report["columns"]
        w = csv.writer(buf)
        w.writerow([f"# GRIDPLAN {report['title']} report", report["generated_at"].isoformat(sep=" "),
                    "DEMONSTRATION DATA" if report.get("is_demo_data") else ""])
        w.writerow([col["label"] for col in cols])
        for row in report["rows"]:
            w.writerow(["" if row.get(col["key"]) is None else row.get(col["key"]) for col in cols])
        return buf.getvalue()


def c(key: str, label: str) -> dict:
    return {"key": key, "label": label}

