"""Administrator authentication and read-only platform operations."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy import String, and_, case, func, literal, or_, select, union_all
from sqlalchemy.orm import Session, selectinload

from app.api.routes.auth import _clear_session_cookie, _create_session, get_current_user
from app.core.config import Settings, get_settings
from app.core.exceptions import ConflictError, Forbidden, NotAuthenticated, NotFoundError, ServiceUnavailable
from app.core.security import DUMMY_HASH, check_admin_password, normalise_email, token_digest, verify_password
from app.database.base import now_local
from app.database.session import get_db
from app.database.tenancy import bypass
from app.models import (
    ActivityLog,
    AdminAuditEvent,
    AuthSession,
    Machine,
    OptimizationRun,
    Order,
    Schedule,
    ScheduleAssignment,
    SiteSettings,
    User,
)
from app.schemas.admin import (
    AdminActivityOut,
    AdminActivityPage,
    AdminDashboardOut,
    AdminIdentity,
    AdminLoginIn,
    AdminMachineOut,
    AdminOrderOut,
    AdminOrderPage,
    AdminRunOut,
    AdminRunPage,
    AdminSettingsOut,
    AdminUserOut,
    AdminUserPage,
    AdminUserUpdate,
)

auth_router = APIRouter(prefix="/admin/auth", tags=["Admin authentication"])
router = APIRouter(prefix="/admin", tags=["Administration"])
PAGE_SIZE_MAX = 100


def require_admin(
    user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> User:
    if not user.is_admin or user.email != settings.admin_email:
        raise Forbidden("Administrator access is required.")
    if not settings.admin_configured:
        raise ServiceUnavailable("Administrator access is not configured.")
    # Administrators read across every account; the per-account filter stays on for everyone else.
    bypass(db)
    return user


def _record_admin_action(
    db: Session,
    actor: User,
    action: str,
    target_type: str,
    target_id: int | str | None,
    message: str,
) -> None:
    db.add(AdminAuditEvent(
        actor_user_id=actor.id,
        action=action,
        target_type=target_type,
        target_id=str(target_id) if target_id is not None else None,
        message=message[:300],
    ))


@auth_router.post("/login", response_model=AdminIdentity)
def admin_login(
    data: AdminLoginIn,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    if not settings.admin_configured:
        raise ServiceUnavailable("Administrator access is not configured.")
    email = normalise_email(data.email)
    user = db.scalar(select(User).where(User.email == email))
    if email == settings.admin_email:
        valid_password = check_admin_password(settings, data.password)
    else:
        verify_password(data.password, DUMMY_HASH)
        valid_password = False
    if (
        not user or not user.is_active or not user.is_admin
        or email != settings.admin_email or not valid_password
    ):
        raise NotAuthenticated("Administrator email or password is incorrect.")
    user.last_login_at = now_local()
    _create_session(db, user, request, response, settings, remember=False)
    db.add(ActivityLog(category="auth", action="admin_login", message="Administrator signed in.", entity_id=user.id))
    _record_admin_action(db, user, "admin.login", "user", user.id, "Administrator signed in.")
    db.commit()
    return user


@auth_router.get("/me", response_model=AdminIdentity)
def admin_me(user: User = Depends(require_admin)):
    return user


@auth_router.post("/logout")
def admin_logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    token = request.cookies.get(settings.session_cookie_name)
    if token:
        session = db.scalar(select(AuthSession).where(AuthSession.token_hash == token_digest(token)))
        if session is not None:
            user = db.get(User, session.user_id)
            if user and user.is_admin:
                _record_admin_action(db, user, "admin.logout", "user", user.id, "Administrator signed out.")
            db.delete(session)
            db.commit()
    _clear_session_cookie(response, settings)
    return {"message": "Signed out."}


@router.get("/dashboard", response_model=AdminDashboardOut)
def dashboard(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    total_users = db.scalar(select(func.count(User.id))) or 0
    active_users = db.scalar(select(func.count(User.id)).where(User.is_active.is_(True))) or 0
    total_orders = db.scalar(select(func.count(Order.id))) or 0
    total_machines = db.scalar(select(func.count(Machine.id))) or 0
    runs = list(db.scalars(select(OptimizationRun).order_by(OptimizationRun.created_at.desc()).limit(8)))
    run_count = db.scalar(select(func.count(OptimizationRun.id))) or 0
    success_statuses = {"optimal", "feasible", "trivial"}
    successful = db.scalar(select(func.count(OptimizationRun.id)).where(
        OptimizationRun.solver_status.in_(success_statuses)
    )) or 0
    activity, _ = _activity_page(db, 1, 8, None)
    return {
        "total_users": total_users,
        "active_users": active_users,
        "total_orders": total_orders,
        "total_machines": total_machines,
        "optimization_runs": run_count,
        "successful_runs": successful,
        "failed_runs": run_count - successful,
        "recent_runs": [_run_out(run).model_dump() for run in runs],
        "recent_activity": [item.model_dump() for item in activity],
    }


@router.get("/users", response_model=AdminUserPage)
def list_users(
    q: str | None = Query(default=None, max_length=120),
    role: str | None = Query(default=None, pattern="^(production_manager|operations_manager|planner|other)$"),
    status: str | None = Query(default=None, pattern="^(active|inactive)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=PAGE_SIZE_MAX),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    conditions = []
    if q and q.strip():
        term = f"%{q.strip()}%"
        conditions.append(or_(User.full_name.ilike(term), User.email.ilike(term), User.company.ilike(term)))
    if role:
        conditions.append(User.role == role)
    if status:
        conditions.append(User.is_active.is_(status == "active"))
    where = and_(*conditions) if conditions else True
    total = db.scalar(select(func.count(User.id)).where(where)) or 0
    items = db.scalars(
        select(User).where(where).order_by(User.created_at.desc(), User.id.desc())
        .offset((page - 1) * page_size).limit(page_size)
    ).all()
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/users/{user_id}", response_model=AdminUserOut)
def get_user(user_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    user = db.get(User, user_id)
    if user is None:
        raise NotFoundError("User not found.")
    return user


@router.patch("/users/{user_id}", response_model=AdminUserOut)
def update_user(
    user_id: int,
    data: AdminUserUpdate,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise NotFoundError("User not found.")
    if user.id == actor.id or user.is_admin:
        raise ConflictError("Administrator accounts cannot be changed through user management.")
    changes = []
    if data.role is not None and data.role != user.role:
        changes.append(f"role {user.role} → {data.role}")
        user.role = data.role
    if data.is_active is not None and data.is_active != user.is_active:
        user.is_active = data.is_active
        changes.append("account activated" if data.is_active else "account deactivated")
        if not data.is_active:
            db.query(AuthSession).filter(AuthSession.user_id == user.id).delete(synchronize_session=False)
    if changes:
        _record_admin_action(db, actor, "user.updated", "user", user.id, "; ".join(changes))
        db.commit()
        db.refresh(user)
    return user


@router.get("/users/{user_id}/activity", response_model=AdminActivityPage)
def user_activity(
    user_id: int,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=PAGE_SIZE_MAX),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    if db.get(User, user_id) is None:
        raise NotFoundError("User not found.")
    return _activity_page(db, page, page_size, str(user_id), user_id)


@router.get("/production-orders", response_model=AdminOrderPage)
def production_orders(
    q: str | None = Query(default=None, max_length=120),
    status: str | None = Query(default=None, pattern="^(pending|scheduled|in_progress|completed|cancelled)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=PAGE_SIZE_MAX),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    conditions = []
    if q and q.strip():
        term = f"%{q.strip()}%"
        conditions.append(or_(Order.code.ilike(term), Order.product_name.ilike(term), Order.machine_type.ilike(term)))
    if status:
        conditions.append(Order.status == status)
    where = and_(*conditions) if conditions else True
    total = db.scalar(select(func.count(Order.id)).where(where)) or 0
    orders = db.scalars(select(Order).where(where).order_by(Order.deadline.asc(), Order.id.asc())
                        .offset((page - 1) * page_size).limit(page_size)).all()
    order_ids = [order.id for order in orders]
    assignments = {}
    if order_ids:
        active_schedules = select(Schedule.id).where(Schedule.is_active.is_(True))
        rows = db.execute(
            select(ScheduleAssignment, Machine.code)
            .join(Machine, Machine.id == ScheduleAssignment.machine_id)
            .where(ScheduleAssignment.schedule_id.in_(active_schedules), ScheduleAssignment.order_id.in_(order_ids))
        ).all()
        assignments = {assignment.order_id: (assignment, machine_code) for assignment, machine_code in rows}
    required_ids = {order.required_machine_id for order in orders if order.required_machine_id}
    machines = {
        machine.id: machine.code
        for machine in db.scalars(select(Machine).where(Machine.id.in_(required_ids))).all()
    } if required_ids else {}
    items = []
    for order in orders:
        assignment = assignments.get(order.id)
        items.append({
            "id": order.id, "code": order.code, "product_name": order.product_name,
            "quantity": order.quantity, "machine_type": order.machine_type, "status": order.status,
            "deadline": order.deadline, "required_machine_id": order.required_machine_id,
            "required_machine_code": machines.get(order.required_machine_id),
            "assigned_machine_code": assignment[1] if assignment else None,
            "scheduled_start": assignment[0].start_time if assignment else None,
            "scheduled_end": assignment[0].end_time if assignment else None,
        })
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/machines", response_model=list[AdminMachineOut])
def list_machines(
    q: str | None = Query(default=None, max_length=120),
    status: str | None = Query(default=None, pattern="^(active|maintenance|offline)$"),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    conditions = []
    if q and q.strip():
        term = f"%{q.strip()}%"
        conditions.append(or_(Machine.code.ilike(term), Machine.name.ilike(term), Machine.machine_type.ilike(term)))
    if status:
        conditions.append(Machine.status == status)
    statement = select(Machine).options(selectinload(Machine.maintenance_windows))
    if conditions:
        statement = statement.where(and_(*conditions))
    return db.scalars(statement.order_by(Machine.code)).all()


@router.get("/optimization", response_model=AdminRunPage)
def optimization_history(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=PAGE_SIZE_MAX),
    status: str | None = Query(default=None, pattern="^(optimal|feasible|infeasible|unknown|model_invalid|trivial)$"),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    where = OptimizationRun.solver_status == status if status else True
    total = db.scalar(select(func.count(OptimizationRun.id)).where(where)) or 0
    runs = db.scalars(
        select(OptimizationRun).where(where).order_by(OptimizationRun.created_at.desc(), OptimizationRun.id.desc())
        .offset((page - 1) * page_size).limit(page_size)
    ).all()
    return {
        "items": [_run_out(run).model_dump() for run in runs],
        "total": total, "page": page, "page_size": page_size,
    }


@router.get("/activity", response_model=AdminActivityPage)
def activity(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=PAGE_SIZE_MAX),
    q: str | None = Query(default=None, max_length=120),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    return _activity_page(db, page, page_size, q)


@router.get("/settings", response_model=AdminSettingsOut)
def admin_settings(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    admin: User = Depends(require_admin),
):
    plant = db.scalar(select(SiteSettings).where(SiteSettings.owner_id == admin.id).limit(1))
    return {
        "admin_email": settings.admin_email,
        "environment": settings.environment,
        "auth_rate_limit_per_minute": settings.auth_rate_limit_per_minute,
        "session_hours": settings.session_hours,
        "remember_days": settings.remember_days,
        "plant_name": plant.plant_name if plant else None,
        "currency": plant.currency if plant else None,
        "is_demo_data": plant.is_demo_data if plant else None,
    }


def _run_out(run: OptimizationRun) -> AdminRunOut:
    result = run.result if isinstance(run.result, dict) else {}
    diagnostics = result.get("diagnostics", [])
    failures = [str(item)[:240] for item in diagnostics[:8]] if isinstance(diagnostics, list) else []
    return AdminRunOut(
        id=run.id,
        created_at=run.created_at,
        trigger=run.trigger,
        solver_status=run.solver_status,
        feasibility_status="successful" if run.solver_status in {"optimal", "feasible", "trivial"} else "failed",
        execution_ms=run.execution_ms,
        jobs_total=run.jobs_total,
        jobs_scheduled=run.jobs_scheduled,
        objective_cost=run.objective_cost,
        baseline_cost=run.baseline_cost,
        cost_reduction_pct=run.cost_reduction_pct,
        schedule_id=run.schedule_id,
        failure_reasons=failures,
    )


def _activity_page(
    db: Session,
    page: int,
    page_size: int,
    query: str | None,
    user_id: int | None = None,
):
    platform = select(
        ActivityLog.created_at.label("created_at"),
        ActivityLog.category.label("category"),
        ActivityLog.action.label("action"),
        ActivityLog.message.label("message"),
        case(
            (and_(
                ActivityLog.category == "auth",
                ActivityLog.action.in_(("registered", "login", "admin_login")),
            ), ActivityLog.entity_id),
            else_=None,
        ).label("actor_user_id"),
        ActivityLog.entity_id.label("entity_id"),
        literal("platform", type_=String(32)).label("source"),
    )
    audit = select(
        AdminAuditEvent.created_at.label("created_at"),
        literal("admin", type_=String(32)).label("category"),
        AdminAuditEvent.action.label("action"),
        AdminAuditEvent.message.label("message"),
        AdminAuditEvent.actor_user_id.label("actor_user_id"),
        AdminAuditEvent.target_id.label("entity_id"),
        literal("admin", type_=String(32)).label("source"),
    )
    combined = union_all(platform, audit).subquery()
    conditions = []
    if query:
        term = f"%{query.strip()}%"
        if term != "%%":
            conditions.append(or_(
                combined.c.category.ilike(term),
                combined.c.action.ilike(term),
                combined.c.message.ilike(term),
            ))
    if user_id is not None:
        conditions.append(or_(
            combined.c.actor_user_id == user_id,
            and_(combined.c.source == "admin", combined.c.entity_id == str(user_id)),
        ))
    where = and_(*conditions) if conditions else True
    total = db.scalar(select(func.count()).select_from(combined).where(where)) or 0
    rows = db.execute(
        select(combined).where(where).order_by(combined.c.created_at.desc())
        .offset((page - 1) * page_size).limit(page_size)
    ).mappings().all()
    items = [
        AdminActivityOut(
            created_at=row["created_at"],
            category=row["category"],
            action=row["action"],
            message=row["message"],
            actor_user_id=row["actor_user_id"],
            entity_id=int(row["entity_id"]) if row["entity_id"] is not None and str(row["entity_id"]).isdigit() else None,
            source=row["source"],
        )
        for row in rows
    ]
    return items, total
