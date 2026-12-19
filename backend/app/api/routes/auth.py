"""Authentication endpoints backed by server-side sessions in Turso."""
from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import AppError, ConflictError, NotAuthenticated, ServiceUnavailable, ValidationFailed
from app.core.security import (
    DUMMY_HASH,
    hash_password,
    new_token,
    password_problem,
    token_digest,
    verify_password,
)
from app.database.base import now_local
from app.database.session import get_db
from app.database.tenancy import bypass, set_owner
from app.models import ActivityLog, AuthSession, PasswordResetToken, User
from app.schemas.auth import (
    ForgotPasswordIn,
    LoginIn,
    MessageOut,
    RegisterIn,
    ResetCheckOut,
    ResetPasswordIn,
    SessionOut,
    UserOut,
)
from app.services.mailer import send_password_reset
from app.services.workspace import ensure_workspace
from app.services import sample_plant

router = APIRouter(prefix="/auth", tags=["Authentication"])
RESET_MESSAGE = "If an account exists for that email address, a password reset link has been sent."


class InvalidResetToken(AppError):
    status_code = 410
    code = "reset_token_expired"


def _set_session_cookie(response: Response, token: str, settings: Settings, remember: bool) -> None:
    response.set_cookie(
        key=settings.session_cookie_name,
        value=token,
        max_age=settings.remember_days * 24 * 60 * 60 if remember else None,
        httponly=True,
        secure=settings.secure_cookies,
        samesite=settings.cookie_samesite,
        path="/",
    )


def _clear_session_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=settings.session_cookie_name,
        httponly=True,
        secure=settings.secure_cookies,
        samesite=settings.cookie_samesite,
        path="/",
    )


def _create_session(
    db: Session, user: User, request: Request, response: Response, settings: Settings, remember: bool
) -> None:
    set_owner(db, user.id)
    token = new_token()
    now = now_local()
    duration = timedelta(days=settings.remember_days) if remember else timedelta(hours=settings.session_hours)
    db.add(AuthSession(
        token_hash=token_digest(token),
        user_id=user.id,
        created_at=now,
        last_seen_at=now,
        expires_at=now + duration,
        remember=remember,
        user_agent=request.headers.get("user-agent", "")[:255] or None,
    ))
    _set_session_cookie(response, token, settings, remember)


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> User:
    token = request.cookies.get(settings.session_cookie_name)
    if not token:
        raise NotAuthenticated("Sign in to continue.")
    session = db.scalar(select(AuthSession).where(AuthSession.token_hash == token_digest(token)))
    now = now_local()
    if session is None or session.expires_at <= now:
        raise NotAuthenticated("Your session has expired. Sign in again.")
    user = db.get(User, session.user_id)
    if user is None or not user.is_active:
        raise NotAuthenticated("This account is unavailable. Sign in again.")
    set_owner(db, user.id)
    return user


@router.post("/register", response_model=UserOut, status_code=201)
def register(
    data: RegisterIn,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    if db.scalar(select(User.id).where(User.email == data.email)) is not None:
        raise ConflictError("An account with this email already exists.")
    problem = password_problem(data.password, data.email)
    if problem:
        raise ValidationFailed("Password does not meet the requirements.", [
            {"field": "password", "message": problem},
        ])
    user = User(
        email=data.email,
        full_name=data.full_name,
        company=data.company,
        role=data.role,
        password_hash=hash_password(data.password),
        terms_accepted_at=now_local(),
        is_active=True,
    )
    db.add(user)
    db.flush()
    set_owner(db, user.id)
    ensure_workspace(db, user)
    db.add(ActivityLog(category="auth", action="registered", message="A user account was registered.", entity_id=user.id))
    _create_session(db, user, request, response, settings, remember=False)
    db.commit()
    db.refresh(user)
    return user


DEMO_DOMAIN = "demo.gridplan.invalid"
DEMO_TTL = timedelta(hours=24)


def _purge_expired_demos(db: Session) -> None:
    """Delete demo accounts (and everything they own) once they are older than DEMO_TTL."""
    from app.models import (
        Machine, MaintenanceWindow, OptimizationRun, Order, OrderDependency, Scenario, Schedule,
        ScheduleAssignment, SiteSettings, TariffProfile, TariffRate,
    )
    cutoff = now_local() - DEMO_TTL
    ids = list(db.scalars(select(User.id).where(User.email.like(f"%@{DEMO_DOMAIN}"), User.created_at < cutoff).limit(20)))
    if not ids:
        return
    bypass(db)
    for model in (ScheduleAssignment, Schedule, OptimizationRun, Scenario, OrderDependency, Order,
                  MaintenanceWindow, Machine, TariffRate, TariffProfile, SiteSettings, ActivityLog):
        db.execute(delete(model).where(model.owner_id.in_(ids)))
    db.execute(delete(AuthSession).where(AuthSession.user_id.in_(ids)))
    db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id.in_(ids)))
    db.execute(delete(User).where(User.id.in_(ids)))
    db.flush()


@router.post("/demo", response_model=UserOut, status_code=201)
def demo(request: Request, response: Response, db: Session = Depends(get_db), settings: Settings = Depends(get_settings)):
    """Open a temporary workspace preloaded with the fictional sample plant, without signing up.

    The account has a random e-mail address and an unusable password, so nobody can sign in to it
    again once the session ends; it is deleted automatically after 24 hours.
    """
    _purge_expired_demos(db)
    user = User(
        email=f"demo-{new_token()[:12].lower()}@{DEMO_DOMAIN}",
        full_name="Demo visitor",
        company="Sample plant (demo)",
        role="other",
        password_hash=hash_password(new_token()),  # random and never shown: the account cannot be signed in to
        terms_accepted_at=now_local(),
        is_active=True,
    )
    db.add(user)
    db.flush()
    set_owner(db, user.id)
    ensure_workspace(db, user)
    db.add(ActivityLog(category="auth", action="demo_started", message="A demo workspace was opened.", entity_id=user.id))
    db.flush()
    sample_plant.load_dataset(db, user.id, now_local().date() + timedelta(days=1))  # commits
    set_owner(db, user.id)
    _create_session(db, user, request, response, settings, remember=False)
    db.commit()
    db.refresh(user)
    return user


@router.post("/login", response_model=UserOut)
def login(
    data: LoginIn,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    user = db.scalar(select(User).where(User.email == data.email))
    stored_hash = user.password_hash if user else DUMMY_HASH
    valid_password = verify_password(data.password, stored_hash)
    if not user or not user.is_active or not valid_password:
        raise NotAuthenticated("Email or password is incorrect.")
    user.last_login_at = now_local()
    db.add(ActivityLog(category="auth", action="login", message="A user signed in.", entity_id=user.id))
    _create_session(db, user, request, response, settings, remember=data.remember)
    db.commit()
    db.refresh(user)
    return user


@router.post("/logout", response_model=MessageOut)
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    token = request.cookies.get(settings.session_cookie_name)
    if token:
        session = db.scalar(select(AuthSession).where(AuthSession.token_hash == token_digest(token)))
        if session is not None:
            db.delete(session)
            db.commit()
    _clear_session_cookie(response, settings)
    return {"message": "Signed out."}


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.get("/session", response_model=SessionOut)
def current_session(request: Request, db: Session = Depends(get_db), settings: Settings = Depends(get_settings)):
    """Who is signed in, without treating "nobody" as an error.

    Browsers log every 4xx response in the console, so the frontend checks the session here
    (always 200) on page load. Protected endpoints and /auth/me still answer 401.
    """
    try:
        return {"user": get_current_user(request, db, settings)}
    except NotAuthenticated:
        return {"user": None}


@router.post("/forgot-password", response_model=MessageOut)
def forgot_password(
    data: ForgotPasswordIn,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    user = db.scalar(select(User).where(User.email == data.email, User.is_active.is_(True)))
    if user is None:
        return {"message": RESET_MESSAGE}

    token = new_token()
    now = now_local()
    db.execute(delete(PasswordResetToken).where(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.used_at.is_(None),
    ))
    db.add(PasswordResetToken(
        token_hash=token_digest(token),
        user_id=user.id,
        created_at=now,
        expires_at=now + timedelta(minutes=settings.password_reset_minutes),
    ))
    db.commit()
    link = f"{settings.frontend_url}/reset-password?token={token}"
    try:
        send_password_reset(settings, user.email, user.full_name, link, settings.password_reset_minutes)
    except ServiceUnavailable:
        db.execute(delete(PasswordResetToken).where(PasswordResetToken.token_hash == token_digest(token)))
        db.commit()
        raise
    return {"message": RESET_MESSAGE}


@router.get("/reset-password", response_model=ResetCheckOut)
def check_reset_token(token: str, db: Session = Depends(get_db)):
    reset = db.scalar(select(PasswordResetToken).where(
        PasswordResetToken.token_hash == token_digest(token),
        PasswordResetToken.used_at.is_(None),
        PasswordResetToken.expires_at > now_local(),
    ))
    if reset is None:
        return {"valid": False, "email_hint": None}
    user = db.get(User, reset.user_id)
    if user is None or not user.is_active:
        return {"valid": False, "email_hint": None}
    local, separator, domain = user.email.partition("@")
    hint = f"{local[:1]}***@{domain}" if separator else None
    return {"valid": True, "email_hint": hint}


@router.post("/reset-password", response_model=MessageOut)
def reset_password(
    data: ResetPasswordIn,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    now = now_local()
    reset = db.scalar(select(PasswordResetToken).where(
        PasswordResetToken.token_hash == token_digest(data.token),
        PasswordResetToken.used_at.is_(None),
        PasswordResetToken.expires_at > now,
    ))
    if reset is None:
        raise InvalidResetToken("This password reset link is invalid or has expired.")
    user = db.get(User, reset.user_id)
    if user is None or not user.is_active:
        raise InvalidResetToken("This password reset link is invalid or has expired.")
    problem = password_problem(data.password, user.email)
    if problem:
        raise ValidationFailed("Password does not meet the requirements.", [
            {"field": "password", "message": problem},
        ])
    user.password_hash = hash_password(data.password)
    db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id == user.id))
    db.commit()
    _clear_session_cookie(response, settings)
    return {"message": "Your password has been changed. Sign in with the new password."}
