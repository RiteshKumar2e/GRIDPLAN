"""Verify connectivity to the configured Turso database and print row counts.

    python -m scripts.check_db
"""
from __future__ import annotations

import sys
import time

from sqlalchemy import inspect, text

from app.core.config import ConfigurationError, get_settings
from app.database.session import build_engine


def main() -> int:
    try:
        s = get_settings()
    except ConfigurationError as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        return 2
    engine = build_engine(s.turso_database_url, s.turso_auth_token)
    t0 = time.perf_counter()
    try:
        with engine.connect() as conn:
            version = conn.execute(text("SELECT sqlite_version()")).scalar_one()
            tables = sorted(inspect(conn).get_table_names())
            print(f"Connected to {s.turso_database_url} (libSQL/SQLite {version}) in "
                  f"{(time.perf_counter() - t0) * 1000:.0f} ms")
            if not tables:
                print("No tables yet. Run: python -m scripts.init_db")
            for t in tables:
                n = conn.execute(text(f'SELECT COUNT(*) FROM "{t}"')).scalar_one()
                print(f"  {t:<24} {n:>6} rows")
    except Exception as exc:  # noqa: BLE001
        print(f"Connection failed: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
