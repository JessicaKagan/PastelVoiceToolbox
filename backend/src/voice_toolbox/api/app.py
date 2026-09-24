"""FastAPI app factory: create tables, seed reference data, mount routers."""

from __future__ import annotations

from fastapi import FastAPI

from voice_toolbox.api import auth, dashboard, goals, sessions
from voice_toolbox.db.base import Base, SessionLocal, engine
from voice_toolbox.db.seed import seed_reference_data


def create_app() -> FastAPI:
    """Build the application. Call once at startup."""
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    try:
        seed_reference_data(db)
    finally:
        db.close()

    app = FastAPI(title="Voice Toolbox API", version="0.1.0")
    app.include_router(auth.router)
    app.include_router(goals.router)
    app.include_router(sessions.router)
    app.include_router(dashboard.router)
    return app


app = create_app()