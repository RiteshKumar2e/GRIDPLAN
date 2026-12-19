"""Application settings loaded from environment variables (and backend/.env).

The backend refuses to start without a hosted Turso/libSQL database URL.
Local files, ``:memory:`` and ``file:`` URLs are rejected on purpose: GRIDPLAN
has no local or in-memory database fallback.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from urllib.parse import urlparse

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]

ALLOWED_DB_SCHEMES = {"libsql", "https", "wss", "http", "ws"}


class ConfigurationError(RuntimeError):
    """Raised when required environment configuration is missing or invalid."""


def validate_database_url(url: str) -> str:
    url = (url or "").strip()
    if not url:
        raise ConfigurationError(
            "TURSO_DATABASE_URL is not set. Create a Turso database and put its URL "
            "(libsql://<db>-<org>.turso.io) in backend/.env."
        )
    lowered = url.lower()
    if lowered.startswith("file:") or ":memory:" in lowered or lowered.endswith((".db", ".sqlite", ".sqlite3")):
        raise ConfigurationError(
            "TURSO_DATABASE_URL points to a local SQLite file or in-memory database. "
            "GRIDPLAN only supports a hosted Turso/libSQL database."
        )
    parsed = urlparse(url)
    if parsed.scheme not in ALLOWED_DB_SCHEMES or not parsed.hostname:
        raise ConfigurationError(
            f"TURSO_DATABASE_URL must be a remote libSQL URL (libsql://, https:// or wss://), got '{url}'."
        )
    return url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "GRIDPLAN"
    environment: str = Field(default="development", pattern="^(development|staging|production|test)$")
    api_host: str = "127.0.0.1"
    api_port: int = 8000
    frontend_url: str = "https://gridplan-eight.vercel.app"
    additional_cors_origins: str = "http://localhost:5173"
    turso_database_url: str = ""
    turso_auth_token: str = ""
    # Optional hardening switches (see README > Security).
    enforce_https: bool = False
    rate_limit_per_minute: int = 240
    # Authentication
    auth_rate_limit_per_minute: int = 10
    session_cookie_name: str = "gridplan_session"
    session_hours: int = 12
    remember_days: int = 30
    cookie_secure: bool | None = None  # default: on when ENFORCE_HTTPS or ENVIRONMENT=production
    cookie_samesite: str = Field(default="lax", pattern="^(lax|strict|none)$")
    password_reset_minutes: int = 30
    admin_email: str = "riteshgridplan@gmail.com"
    admin_password_hash: str = ""
    # Alternative to ADMIN_PASSWORD_HASH: the admin password itself. It stays server-side;
    # the database still stores only a scrypt hash of it.
    admin_password: str = ""
    admin_name: str = "Ritesh"
    # Outgoing e-mail for password resets (SMTP). Without SMTP_HOST, reset links are only
    # written to the server log in development; other environments refuse to issue them.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_starttls: bool = True

    @property
    def admin_configured(self) -> bool:
        return bool(self.admin_password or self.admin_password_hash.strip())

    @field_validator("frontend_url")
    @classmethod
    def _strip_slash(cls, v: str) -> str:
        return v.rstrip("/")

    @field_validator("admin_email")
    @classmethod
    def _normalise_admin_email(cls, v: str) -> str:
        from app.core.security import normalise_email
        return normalise_email(v)

    @model_validator(mode="after")
    def _check_database(self) -> "Settings":
        self.turso_database_url = validate_database_url(self.turso_database_url)
        host = urlparse(self.turso_database_url).hostname or ""
        if host.endswith("turso.io") and not self.turso_auth_token.strip():
            raise ConfigurationError(
                "TURSO_AUTH_TOKEN is required for Turso hosted databases. "
                "Create one with: turso db tokens create <database-name>"
            )
        return self

    @property
    def secure_cookies(self) -> bool:
        if self.cookie_secure is not None:
            return self.cookie_secure
        return self.enforce_https or self.environment == "production"

    @property
    def smtp_configured(self) -> bool:
        return bool(self.smtp_host.strip() and self.smtp_from.strip())

    @property
    def cors_origins(self) -> list[str]:
        origins = {self.frontend_url}
        origins.update(
            origin.strip().rstrip("/")
            for origin in self.additional_cors_origins.split(",")
            if origin.strip()
        )
        if self.environment == "development":
            origins |= {"http://127.0.0.1:5173", "http://localhost:4173"}
        return sorted(origins)


@lru_cache
def get_settings() -> Settings:
    try:
        return Settings()
    except ConfigurationError:
        raise
    except Exception as exc:  # pydantic wraps validator errors
        cause = exc
        for err in getattr(exc, "errors", lambda: [])():
            ctx = err.get("ctx") or {}
            if isinstance(ctx.get("error"), ConfigurationError):
                cause = ctx["error"]
                break
        raise ConfigurationError(str(cause)) from exc
