"""Create (or verify) the GRIDPLAN schema in the configured Turso database.

    python -m scripts.init_db            # create missing tables
    python -m scripts.init_db --drop     # drop every GRIDPLAN table first (destructive)
"""
from __future__ import annotations

import argparse
import sys

from sqlalchemy import inspect, select
from sqlalchemy.orm import Session

from app.core.config import ConfigurationError, get_settings
from app.database.base import SCHEMA_VERSION, Base
from app.database.session import build_engine
from app.models import SchemaMeta, User  # (imports register all tables)
from app.services.admin_bootstrap import bootstrap_admin
from app.services.workspace import ensure_workspace


def _stored_version(engine) -> int | None:
    if "schema_meta" not in inspect(engine).get_table_names():
        return None
    with engine.connect() as conn:
        value = conn.exec_driver_sql("SELECT value FROM schema_meta WHERE key = 'schema_version'").scalar()
    return int(value) if value and str(value).isdigit() else None


def _owned_tables() -> list:
    return [table for table in Base.metadata.sorted_tables if "owner_id" in table.c]


def migrate_to_v4(engine) -> bool:
    """v4 gives every planning table an owner. Older planning rows (the shared demonstration
    dataset) have no owner, so the planning tables are rebuilt empty. Accounts, sessions,
    reset tokens and the admin audit trail are kept."""
    existing = set(inspect(engine).get_table_names())
    stale = [t for t in _owned_tables() if t.name in existing
             and "owner_id" not in {c["name"] for c in inspect(engine).get_columns(t.name)}]
    if not stale:
        return False
    Base.metadata.drop_all(engine, tables=list(reversed(_owned_tables())))
    return True


def init_schema(engine, drop: bool = False) -> list[str]:
    if drop:
        Base.metadata.drop_all(engine)
    else:
        if migrate_to_v4(engine):
            print("Migrated to per-account workspaces: shared planning data removed, accounts kept.")
    Base.metadata.create_all(engine)
    inspector = inspect(engine)
    if "users" in inspector.get_table_names() and "is_admin" not in {
        column["name"] for column in inspector.get_columns("users")
    }:
        with engine.begin() as conn:
            conn.exec_driver_sql("ALTER TABLE users ADD COLUMN is_admin BOOLEAN NOT NULL DEFAULT 0")

    with Session(engine) as s:
        bootstrap_admin(s, get_settings())
        s.flush()
        for user in s.scalars(select(User)).all():
            ensure_workspace(s, user)
        s.merge(SchemaMeta(key="schema_version", value=str(SCHEMA_VERSION)))
        s.commit()
    return sorted(inspect(engine).get_table_names())


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--drop", action="store_true", help="drop all GRIDPLAN tables before creating them")
    args = parser.parse_args()
    try:
        s = get_settings()
    except ConfigurationError as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        return 2
    engine = build_engine(s.turso_database_url, s.turso_auth_token)
    tables = init_schema(engine, drop=args.drop)
    print(f"Schema v{SCHEMA_VERSION} ready on {s.turso_database_url.split('?')[0]}")
    print("Tables: " + ", ".join(tables))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
