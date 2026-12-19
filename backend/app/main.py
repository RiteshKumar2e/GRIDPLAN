"""GRIDPLAN FastAPI application."""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import admin, auth, catalog, planning
from app.api.routes.auth import get_current_user
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging, get_logger
from app.middleware.http import RateLimitMiddleware, RequestContextMiddleware, SecurityHeadersMiddleware

log = get_logger("gridplan")


def create_app() -> FastAPI:
    settings = get_settings()  # raises ConfigurationError when Turso settings are missing
    configure_logging("INFO")

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        log.info("GRIDPLAN API starting", extra={"environment": settings.environment})
        yield

    app = FastAPI(
        title=f"{settings.app_name} API",
        version="1.0.0",
        description="Energy-aware production scheduling (HackDay 2.0 · IND03). "
                    "Optimization uses Google OR-Tools CP-SAT; data is stored in Turso (libSQL).",
        lifespan=lifespan,
        docs_url="/api/docs",
        redoc_url="/api/redoc",
        openapi_url="/api/openapi.json",
    )
    register_exception_handlers(app)

    @app.get("/", include_in_schema=False)
    def root():
        return {"service": f"{settings.app_name} API", "health_check": "/api/health"}

    app.add_middleware(
        RateLimitMiddleware,
        per_minute=settings.rate_limit_per_minute,
        auth_per_minute=settings.auth_rate_limit_per_minute,
    )
    app.add_middleware(SecurityHeadersMiddleware, enforce_https=settings.enforce_https)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Request-ID"],
        expose_headers=["X-Request-ID", "Content-Disposition"],
    )
    app.add_middleware(RequestContextMiddleware)

    api = APIRouter(prefix="/api")
    api.include_router(auth.router)
    api.include_router(admin.auth_router)
    api.include_router(admin.router)
    api.include_router(planning.health)
    for router in (catalog.orders, catalog.machines, catalog.tariffs, catalog.settings, planning.schedules,
                   planning.optimization, planning.rescheduling, planning.scenarios, planning.dashboard,
                   planning.reports):
        api.include_router(router, dependencies=[Depends(get_current_user)])
    app.include_router(api)
    return app


app = create_app()
