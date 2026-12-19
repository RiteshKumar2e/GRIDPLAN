"""Create (or verify) the GRIDPLAN schema in the configured Turso database.

    python -m scripts.init_db            # create missing tables
    python -m scripts.init_db --drop     # drop every GRIDPLAN table first (destructive)
"""
from __future__ import annotations

import argparse
import sys

from sqlalchemy import inspect
from sqlalchemy.orm import Session

from app.core.config import ConfigurationError, get_settings
from app.database.base import SCHEMA_VERSION, Base
from app.database.session import build_engine
from app.models import SchemaMeta  # noqa: F401  (imports register all tables)
from app.services.admin_bootstrap import bootstrap_admin


def init_schema(engine, drop: bool = False) -> list[str]:
    if drop:
        Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    inspector = inspect(engine)
    if "users" in inspector.get_table_names() and "is_admin" not in {
        column["name"] for column in inspector.get_columns("users")
    }:
        with engine.begin() as conn:
            conn.exec_driver_sql("ALTER TABLE users ADD COLUMN is_admin BOOLEAN NOT NULL DEFAULT 0")

    with Session(engine) as s:
        bootstrap_admin(s, get_settings())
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
