"""HTTP middleware: request ids + access logs, security headers, HTTPS, rate limiting."""
from __future__ import annotations

import os

import threading
import time
import uuid
from collections import defaultdict, deque

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, RedirectResponse, Response

from app.core.logging import get_logger

log = get_logger("gridplan.http")



# On Vercel the app sits behind Vercel's proxy (and, for browser traffic, the frontend's
# /api rewrite), so request.client is not the visitor. Vercel sets x-vercel-forwarded-for /
# x-real-ip at its edge and clients cannot spoof them there. Elsewhere these headers are only
# trusted when TRUST_PROXY_HEADERS=true (i.e. behind your own reverse proxy).
_TRUST_PROXY = bool(os.environ.get("VERCEL")) or os.environ.get("TRUST_PROXY_HEADERS", "").lower() in ("1", "true", "yes")


def client_ip(request: Request) -> str:
    if _TRUST_PROXY:
        for header in ("x-vercel-forwarded-for", "x-real-ip", "x-forwarded-for"):
            value = request.headers.get(header)
            if value:
                return value.split(",")[0].strip()
    return request.client.host if request.client else "unknown"

class RequestContextMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
        request.state.request_id = rid
        t0 = time.perf_counter()
        response = await call_next(request)
        ms = round((time.perf_counter() - t0) * 1000, 1)
        response.headers["X-Request-ID"] = rid
        if request.url.path != "/api/health":
            log.info("request", extra={"rid": rid, "method": request.method, "path": request.url.path,
                                       "status": response.status_code, "ms": ms})
        return response


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, enforce_https: bool = False):
        super().__init__(app)
        self.enforce_https = enforce_https

    async def dispatch(self, request: Request, call_next) -> Response:
        if self.enforce_https:
            proto = request.headers.get("x-forwarded-proto", request.url.scheme)
            if proto == "http":
                return RedirectResponse(str(request.url.replace(scheme="https")), status_code=308)
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        if self.enforce_https:
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Sliding-window limits per client IP for auth and mutating requests.

    Optimization, rescheduling and scenario endpoints are CPU-heavy and get a
    stricter budget. Authentication endpoints (including GET token checks) use
    their own stricter budget; other read-only requests are not limited.
    """

    HEAVY_PREFIXES = ("/api/optimization/run", "/api/rescheduling/run", "/api/scenarios")

    def __init__(self, app, per_minute: int = 240, heavy_per_minute: int = 20, auth_per_minute: int = 10):
        super().__init__(app)
        self.per_minute = per_minute
        self.heavy_per_minute = heavy_per_minute
        self.auth_per_minute = auth_per_minute
        self.hits: dict[tuple[str, str], deque] = defaultdict(deque)
        self.lock = threading.Lock()

    async def dispatch(self, request: Request, call_next) -> Response:
        if request.method == "OPTIONS":
            return await call_next(request)
        auth_request = request.url.path.startswith(("/api/auth/", "/api/admin/auth/"))
        if auth_request:
            if self.auth_per_minute <= 0:
                return await call_next(request)
            bucket = "auth"
            limit = self.auth_per_minute
        else:
            if request.method in ("GET", "HEAD") or self.per_minute <= 0:
                return await call_next(request)
            bucket = "heavy" if request.url.path.startswith(self.HEAVY_PREFIXES) else "general"
            limit = self.heavy_per_minute if bucket == "heavy" else self.per_minute
        ip = client_ip(request)
        now = time.monotonic()
        with self.lock:
            q = self.hits[(ip, bucket)]
            while q and now - q[0] > 60:
                q.popleft()
            if len(q) >= limit:
                retry = int(60 - (now - q[0])) + 1
                return JSONResponse(status_code=429, headers={"Retry-After": str(retry)}, content={"error": {
                    "code": "rate_limited", "message": f"Too many requests. Try again in {retry} s.",
                    "details": None, "request_id": getattr(request.state, "request_id", None)}})
            q.append(now)
        return await call_next(request)
