"""SQLAlchemy engine, session factory, and the per-request session dependency.

DESIGN NOTE: per-request sessions
---------------------------------
Each request gets its own short-lived session (a unit of work), opened and
closed by the ``get_db`` generator dependency. A shared session would leak
state across requests (stale reads, cross-user data, mis-timed commits).
The underlying connection comes from the engine's pool, which is shared
safely.
"""

from __future__ import annotations

from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from voice_toolbox.config import settings

# Short connect timeout so a missing/unreachable Postgres fails fast with a
# clear error instead of hanging silently at import (see backend/README.md).
# Implemented for issue #56 (https://github.com/JessicaKagan/PastelVoiceToolbox/issues/56)
engine = create_engine(
    settings.database_url,
    connect_args={"connect_timeout": 5},
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency: yield a session, commit/rollback/close on exit."""
    db = SessionLocal()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()