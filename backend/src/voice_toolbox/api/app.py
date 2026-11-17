"""FastAPI app factory: create tables, seed reference data, mount routers.

All routes live under the ``/api`` prefix (M3 decision) so the Vite dev
proxy can forward ``/api/*`` cleanly and production can use the same path
structure behind a reverse proxy.
"""

from __future__ import annotations

from fastapi import FastAPI

from voice_toolbox.api import auth, dashboard, goals, sessions, stimuli, users
from voice_toolbox.db.base import SessionLocal
from voice_toolbox.db.migrations import ensure_schema
from voice_toolbox.db.seed import seed_reference_data
from voice_toolbox.security.ratelimit import RateLimitMiddleware
from voice_toolbox.workers.queue import recover_stuck_analyses

API_PREFIX = "/api"


def create_app() -> FastAPI:
    """Build the application. Call once at startup."""
    # M7 §5.5: dev auto-migrate hook (Alembic); prod migrations run explicitly
    # at deploy — the app never auto-migrates a production database.
    ensure_schema()

    db = SessionLocal()
    try:
        seed_reference_data(db)
    finally:
        db.close()

    # M7 §5.4 defense-in-depth: re-queue any session stranded in "analyzing"
    # by a container recycle (no-op when none exist).
    recover_stuck_analyses()

    app = FastAPI(title="Pastel Voice Toolbox API", version="0.1.0")

    # Issue #27: per-user rate limiting (specific buckets + general catch-all).
    # Pure ASGI middleware — added before routers so it wraps all routes.
    app.add_middleware(RateLimitMiddleware)

    app.include_router(auth.router, prefix=API_PREFIX)
    app.include_router(goals.router, prefix=API_PREFIX)
    app.include_router(sessions.router, prefix=API_PREFIX)
    app.include_router(dashboard.router, prefix=API_PREFIX)
    app.include_router(stimuli.router, prefix=API_PREFIX)
    app.include_router(users.router, prefix=API_PREFIX)

    # Health probe for platform/deployment checks (M7 ticket §5.1) — returns
    # 200 so DO App Platform / load balancers can health-check the API.
    @app.get(f"{API_PREFIX}/health")
    def health() -> dict:
        return {"status": "ok"}

    return app


app = create_app()