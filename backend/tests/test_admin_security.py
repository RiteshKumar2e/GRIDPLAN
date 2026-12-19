from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.api.routes.admin import require_admin
from app.core.config import ConfigurationError
from app.core.exceptions import Forbidden
from app.core.security import hash_password, is_valid_password_hash, verify_password
from app.models import AdminAuditEvent, User
from app.services.admin_bootstrap import bootstrap_admin


class FakeSession:
    def __init__(self, user: User | None = None):
        self.user = user
        self.added: list[object] = []
        self.commits = 0

    def scalar(self, _statement):
        return self.user

    def add(self, item):
        self.added.append(item)
        if isinstance(item, User):
            self.user = item

    def flush(self):
        if self.user is not None and self.user.id is None:
            self.user.id = 1

    def commit(self):
        self.commits += 1


def test_password_hash_validation_accepts_only_expected_scrypt_format():
    password_hash = hash_password("Admin-secret-password-2026")

    assert is_valid_password_hash(password_hash)
    assert verify_password("Admin-secret-password-2026", password_hash)
    assert not is_valid_password_hash("not-a-password-hash")


def test_bootstrap_provisions_and_idempotently_recovers_configured_admin():
    password = "Admin-secret-password-2026"
    password_hash = hash_password(password)
    settings = SimpleNamespace(admin_password_hash=password_hash, admin_email="admin@example.com")
    db = FakeSession(User(
        id=42,
        email="admin@example.com",
        full_name="Administrator",
        company="GRIDPLAN",
        role="other",
        password_hash="old-hash",
        is_admin=True,
        is_active=False,
    ))

    assert bootstrap_admin(db, settings)
    assert db.user is not None
    assert db.user.is_admin and db.user.is_active
    assert db.user.password_hash == password_hash
    assert verify_password(password, db.user.password_hash)
    assert any(isinstance(item, AdminAuditEvent) for item in db.added)
    assert db.commits == 1

    assert not bootstrap_admin(db, settings)
    assert db.commits == 1


def test_bootstrap_rejects_malformed_password_hash():
    db = FakeSession()
    settings = SimpleNamespace(admin_password_hash="bad", admin_email="admin@example.com")

    with pytest.raises(ConfigurationError, match="ADMIN_PASSWORD_HASH"):
        bootstrap_admin(db, settings)


def test_regular_user_is_forbidden_from_admin_routes():
    user = User(
        id=7,
        email="user@example.com",
        full_name="Regular User",
        company="Example",
        role="planner",
        password_hash="unused",
        is_admin=False,
        is_active=True,
    )
    settings = SimpleNamespace(admin_email="admin@example.com", admin_password_hash="configured")

    with pytest.raises(Forbidden):
        require_admin(user, settings)
