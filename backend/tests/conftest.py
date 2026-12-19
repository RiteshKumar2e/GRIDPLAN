"""Integration-test fixtures.

API/database tests run against a SEPARATE Turso database given by
TEST_TURSO_DATABASE_URL / TEST_TURSO_AUTH_TOKEN (environment or backend/.env).
They drop and recreate every table there, so never point them at the
application database.  Without these variables the integration tests are
skipped; the pure optimization tests always run.
"""
from __future__ import annotations

import os
from datetime import date, timedelta
from pathlib import Path

import pytest
from dotenv import dotenv_values

ENV = {**dotenv_values(Path(__file__).resolve().parents[1] / ".env"), **os.environ}
TEST_URL = (ENV.get("TEST_TURSO_DATABASE_URL") or "").strip()
TEST_TOKEN = (ENV.get("TEST_TURSO_AUTH_TOKEN") or "").strip()

requires_db = pytest.mark.skipif(
    not TEST_URL, reason="TEST_TURSO_DATABASE_URL is not set (integration tests need a separate Turso database)"
)


@pytest.fixture(scope="session")
def test_engine():
    if not TEST_URL:
        pytest.skip("TEST_TURSO_DATABASE_URL is not set")
    if TEST_URL == (ENV.get("TURSO_DATABASE_URL") or "").strip():
        pytest.exit("TEST_TURSO_DATABASE_URL must differ from TURSO_DATABASE_URL: tests wipe the database.", 2)
    # Route the application to the test database before anything caches settings.
    os.environ["TURSO_DATABASE_URL"] = TEST_URL
    os.environ["TURSO_AUTH_TOKEN"] = TEST_TOKEN
    os.environ["RATE_LIMIT_PER_MINUTE"] = "0"
    os.environ["AUTH_RATE_LIMIT_PER_MINUTE"] = "0"
    os.environ.setdefault("ENVIRONMENT", "test")
    from app.core.config import get_settings
    from app.database.session import get_engine, get_sessionmaker

    get_settings.cache_clear()
    get_engine.cache_clear()
    get_sessionmaker.cache_clear()
    return get_engine()


@pytest.fixture()
def seeded(test_engine):
    """Fresh schema + demonstration dataset for each test that needs it."""
    from sqlalchemy.orm import Session

    from app.models import OrderDependency
    from scripts.init_db import init_schema
    from scripts.seed import demo_dataset

    init_schema(test_engine, drop=True)
    with Session(test_engine) as db:
        settings, machines, tariffs, orders, deps = demo_dataset(date.today() + timedelta(days=1))
        db.add(settings)
        db.add_all(machines)
        db.add_all(tariffs)
        db.add_all(orders.values())
        db.flush()
        for code, pred in deps:
            db.add(OrderDependency(order_id=orders[code].id, predecessor_id=orders[pred].id))
        db.commit()
        horizon = settings.horizon_start
    return {"horizon_start": horizon}


@pytest.fixture()
def client(seeded):
    from fastapi.testclient import TestClient

    from app.main import create_app

    with TestClient(create_app()) as c:
        response = c.post("/api/auth/register", json={
            "full_name": "GRIDPLAN Test User",
            "email": "test-user@gridplan.example",
            "company": "GRIDPLAN Test Company",
            "role": "planner",
            "password": "Gridplan-Test-Password-2026",
            "accept_terms": True,
        })
        assert response.status_code == 201, response.text
        yield c
