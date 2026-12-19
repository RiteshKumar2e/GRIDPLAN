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


TEST_EMAIL = "test-user@gridplan.example"
TEST_PASSWORD = "Gridplan-Test-Password-2026"


@pytest.fixture()
def seeded(test_engine):
    """Fresh schema, one test account, and the sample plant loaded into that account's workspace."""
    from sqlalchemy.orm import Session

    from app.core.security import hash_password
    from app.database.base import now_local
    from app.models import User
    from scripts.init_db import init_schema
    from scripts.seed import load_dataset

    init_schema(test_engine, drop=True)
    with Session(test_engine, expire_on_commit=False) as db:
        user = User(email=TEST_EMAIL, full_name="GRIDPLAN Test User", company="GRIDPLAN Test Company",
                    role="planner", password_hash=hash_password(TEST_PASSWORD), is_active=True,
                    terms_accepted_at=now_local())
        db.add(user)
        db.commit()
        data = load_dataset(db, user.id, date.today() + timedelta(days=1))
        horizon = data["settings"].horizon_start
    return {"horizon_start": horizon, "user_id": user.id}


@pytest.fixture()
def client(seeded):
    from fastapi.testclient import TestClient

    from app.main import create_app

    with TestClient(create_app()) as c:
        response = c.post("/api/auth/login", json={"email": TEST_EMAIL, "password": TEST_PASSWORD})
        assert response.status_code == 200, response.text
        yield c
