"""Per-account workspace bootstrap.

Every account owns its own plant configuration. A new account starts with an empty plant
(no machines, orders or tariffs) and these neutral settings, which the user can change.
"""
from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.tenancy import current_owner
from app.models import SiteSettings, User


def _default_horizon_start() -> datetime:
    tomorrow = datetime.now() + timedelta(days=1)
    return tomorrow.replace(hour=0, minute=0, second=0, microsecond=0)


def ensure_workspace(db: Session, user: User | None = None) -> SiteSettings:
    """Return the account's settings row, creating defaults when it does not exist yet."""
    owner_id = user.id if user is not None else current_owner(db)
    if owner_id is None:
        raise RuntimeError("ensure_workspace needs a signed-in account")
    existing = db.scalar(select(SiteSettings).where(SiteSettings.owner_id == owner_id).limit(1))
    if existing is not None:
        return existing
    plant_name = (user.company if user is not None and user.company else None) or "My plant"
    settings = SiteSettings(
        owner_id=owner_id,
        plant_name=plant_name[:120],
        currency="INR",
        horizon_start=_default_horizon_start(),
        horizon_days=3,
        slot_minutes=30,
        max_power_kw=None,
        solver_time_limit_s=10.0,
        is_demo_data=False,
    )
    db.add(settings)
    db.flush()
    return settings
