"""Engine and session factory for the hosted Turso (libSQL) database."""
from __future__ import annotations

from collections.abc import Iterator
from functools import lru_cache

import libsql
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings, validate_database_url
from app.database import libsql_dialect  # noqa: F401  (registers sqlite+libsql)
from app.database import tenancy
from app.database.write_lock import install as install_write_lock

install_write_lock(Session)
tenancy.install(Session)


def build_engine(url: str, auth_token: str) -> Engine:
    url = validate_database_url(url)

    def _connect():
        return libsql.connect(url, auth_token=auth_token or "")

    return create_engine(
        "sqlite+libsql://",
        creator=_connect,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=5,
        pool_recycle=300,
    )


@lru_cache
def get_engine() -> Engine:
    s = get_settings()
    return build_engine(s.turso_database_url, s.turso_auth_token)


@lru_cache
def get_sessionmaker() -> sessionmaker[Session]:
    return sessionmaker(bind=get_engine(), autoflush=False, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    """FastAPI dependency: one session per request, rolled back on error."""
    session = get_sessionmaker()()
    try:
        yield session
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def ping(engine: Engine | None = None) -> None:
    with (engine or get_engine()).connect() as conn:
        conn.execute(text("SELECT 1")).scalar_one()
