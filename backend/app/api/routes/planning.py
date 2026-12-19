"""Schedules, optimization, rescheduling, scenarios, dashboard, reports and health."""
from __future__ import annotations

import time
from datetime import datetime

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import inspect
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.database.session import get_db, get_engine
from app.schemas.planning import (
    AssignmentLock,
    AssignmentMove,
    AssignmentOut,
    MoveValidation,
    OptimizationRequest,
    OptimizationRunOut,
    RescheduleRequest,
    RescheduleResult,
    ScenarioOut,
    ScenarioRequest,
    ScheduleDetail,
    ScheduleSummary,
)
from app.services.insights import DashboardService, ReportService
from app.services.optimization import OptimizationService, run_out
from app.services.rescheduling import ReschedulingService
from app.services.scenarios import PRESETS, ScenarioService
from app.services.schedules import ScheduleService

health = APIRouter(tags=["Health"])
schedules = APIRouter(prefix="/schedules", tags=["Schedules"])
optimization = APIRouter(prefix="/optimization", tags=["Optimization"])
rescheduling = APIRouter(prefix="/rescheduling", tags=["Rescheduling"])
scenarios = APIRouter(prefix="/scenarios", tags=["Scenarios"])
dashboard = APIRouter(prefix="/dashboard", tags=["Dashboard"])
reports = APIRouter(prefix="/reports", tags=["Reports"])


# ------------------------------------------------------------------ health
@health.get("/health")
def health_check(response: Response):
    s = get_settings()
    t0 = time.perf_counter()
    db = {"status": "ok", "latency_ms": None, "schema": None, "error": None}
    try:
        engine = get_engine()
        with engine.connect() as conn:
            conn.exec_driver_sql("SELECT 1").scalar_one()
            tables = set(inspect(conn).get_table_names())
        db["latency_ms"] = round((time.perf_counter() - t0) * 1000, 1)
        required = {"orders", "machines", "schedules", "users", "auth_sessions", "password_reset_tokens"}
        db["schema"] = "ready" if required <= tables else "not_initialised"
    except Exception as exc:  # noqa: BLE001 - health must report, not raise
        db.update(status="error", error=type(exc).__name__)
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {"status": "ok" if db["status"] == "ok" else "degraded", "app": s.app_name,
            "environment": s.environment, "time": datetime.now().replace(microsecond=0), "database": db}


# ------------------------------------------------------------------ schedules
@schedules.get("", response_model=list[ScheduleSummary])
def list_schedules(db: Session = Depends(get_db)):
    return ScheduleService(db).list()


@schedules.get("/active", response_model=ScheduleDetail | None)
def active_schedule(db: Session = Depends(get_db)):
    return ScheduleService(db).active_detail()


@schedules.get("/{schedule_id}", response_model=ScheduleDetail)
def get_schedule(schedule_id: int, db: Session = Depends(get_db)):
    return ScheduleService(db).detail(schedule_id)


@schedules.post("/{schedule_id}/activate", response_model=ScheduleSummary)
def activate_schedule(schedule_id: int, db: Session = Depends(get_db)):
    return ScheduleService(db).activate(schedule_id)


@schedules.post("/{schedule_id}/assignments/{assignment_id}/validate", response_model=MoveValidation)
def validate_move(schedule_id: int, assignment_id: int, data: AssignmentMove, db: Session = Depends(get_db)):
    return ScheduleService(db).validate_move(schedule_id, assignment_id, data.machine_id, data.start_time)


@schedules.put("/{schedule_id}/assignments/{assignment_id}", response_model=ScheduleDetail,
               summary="Move an assignment (creates a new manual schedule version after validation)")
def move_assignment(schedule_id: int, assignment_id: int, data: AssignmentMove, db: Session = Depends(get_db)):
    return ScheduleService(db).apply_move(schedule_id, assignment_id, data.machine_id, data.start_time, data.locked)


@schedules.patch("/{schedule_id}/assignments/{assignment_id}/lock", response_model=AssignmentOut)
def lock_assignment(schedule_id: int, assignment_id: int, data: AssignmentLock, db: Session = Depends(get_db)):
    return ScheduleService(db).set_lock(schedule_id, assignment_id, data.locked)


# ------------------------------------------------------------------ optimization
@optimization.post("/run", response_model=OptimizationRunOut)
def run_optimization(data: OptimizationRequest, db: Session = Depends(get_db)):
    return run_out(OptimizationService(db).run(data))


@optimization.get("", response_model=list[OptimizationRunOut])
def list_runs(limit: int = Query(20, ge=1, le=200), db: Session = Depends(get_db)):
    return [run_out(r) for r in OptimizationService(db).runs.recent(limit)]


@optimization.get("/{run_id}", response_model=OptimizationRunOut)
def get_run(run_id: int, db: Session = Depends(get_db)):
    return run_out(OptimizationService(db).get(run_id))


# ------------------------------------------------------------------ rescheduling
@rescheduling.post("/run", response_model=RescheduleResult)
def run_rescheduling(data: RescheduleRequest, db: Session = Depends(get_db)):
    return ReschedulingService(db).run(data)


# ------------------------------------------------------------------ scenarios
@scenarios.get("/presets")
def scenario_presets():
    return PRESETS


@scenarios.get("", response_model=list[ScenarioOut])
def list_scenarios(db: Session = Depends(get_db)):
    return ScenarioService(db).repo.recent()


@scenarios.post("", response_model=ScenarioOut, status_code=status.HTTP_201_CREATED)
def create_scenario(data: ScenarioRequest, db: Session = Depends(get_db)):
    return ScenarioService(db).run(data)


@scenarios.get("/{scenario_id}", response_model=ScenarioOut)
def get_scenario(scenario_id: int, db: Session = Depends(get_db)):
    return ScenarioService(db).get(scenario_id)


@scenarios.delete("/{scenario_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_scenario(scenario_id: int, db: Session = Depends(get_db)):
    ScenarioService(db).delete(scenario_id)


# ------------------------------------------------------------------ dashboard & reports
@dashboard.get("/overview")
def overview(db: Session = Depends(get_db)):
    return DashboardService(db).overview()


@reports.get("")
def report_catalog(db: Session = Depends(get_db)):
    return ReportService(db).catalog()


@reports.get("/{report_type}")
def get_report(report_type: str, schedule_id: int | None = None, format: str = Query("json", pattern="^(json|csv)$"),
               db: Session = Depends(get_db)):
    svc = ReportService(db)
    report = svc.build(report_type, schedule_id)
    if format == "csv":
        return Response(svc.to_csv(report), media_type="text/csv",
                        headers={"Content-Disposition": f'attachment; filename="gridplan-{report_type}.csv"'})
    return report
