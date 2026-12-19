"""Idempotently provision the configured GRIDPLAN administrator in Turso."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import ConfigurationError, Settings
from app.core.security import is_valid_password_hash
from app.database.base import now_local
from app.models import AdminAuditEvent, User


def bootstrap_admin(db: Session, settings: Settings) -> bool:
    password_hash = settings.admin_password_hash.strip()
    if not password_hash:
        return False
    if not is_valid_password_hash(password_hash):
        raise ConfigurationError("ADMIN_PASSWORD_HASH is not a valid GRIDPLAN scrypt hash.")

    user = db.scalar(select(User).where(User.email == settings.admin_email))
    changed = False
    if user is None:
        user = User(
            email=settings.admin_email,
            full_name=getattr(settings, "admin_name", "") or "Administrator",
            company="GRIDPLAN",
            role="other",
            password_hash=password_hash,
            is_active=True,
            is_admin=True,
            terms_accepted_at=now_local(),
        )
        db.add(user)
        db.flush()
        changed = True
    else:
        changed = not user.is_admin or not user.is_active or user.password_hash != password_hash
        if user.full_name in {"GRIDPLAN Administrator", ""} and getattr(settings, "admin_name", ""):
            user.full_name = settings.admin_name
            changed = True
        user.is_admin = True
        user.is_active = True
        user.password_hash = password_hash

    if changed:
        db.add(AdminAuditEvent(
            actor_user_id=None,
            action="admin.bootstrap",
            target_type="user",
            target_id=str(user.id),
            message="Configured administrator provisioned from server environment.",
        ))
        db.commit()
    return changed
