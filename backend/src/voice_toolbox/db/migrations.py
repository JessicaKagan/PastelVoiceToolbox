"""Schema bootstrap (M7 ticket §5.5): Alembic-managed migrations.

Replaces the old ``Base.metadata.create_all`` bootstrap at app startup with the
dev auto-migrate hook. Production skips this — migrations run **explicitly**
at deploy time (``alembic upgrade head``), never auto-migrate prod.
"""

from __future__ import annotations

from pathlib import Path

from sqlalchemy import inspect

from voice_toolbox.config import settings
from voice_toolbox.db.base import engine

_BACKEND_DIR = Path(__file__).resolve().parents[3]
_ALEMBIC_INI = _BACKEND_DIR / "alembic.ini"


def _run_alembic(command_name: str, *args: object) -> None:
    """Run an alembic command programmatically against our config."""
    from alembic import command
    from alembic.config import Config

    cfg = Config(str(_ALEMBIC_INI))
    cfg.set_main_option("script_location", str(_BACKEND_DIR / "alembic"))
    getattr(command, command_name)(cfg, *args)


def _has_any_tables() -> bool:
    return bool(inspect(engine).get_table_names())


def _has_alembic_version() -> bool:
    return "alembic_version" in inspect(engine).get_table_names()


def ensure_schema() -> None:
    """Bring the schema current at startup (dev auto-migrate hook).

    - **Fresh DB** (no tables): ``alembic upgrade head`` creates the schema.
    - **Pre-alembic DB** (tables exist, no version row): stamp head once — the
      schema came from the old ``create_all`` bootstrap; subsequent starts run
      ``upgrade``.
    - **Alembic-managed DB**: ``alembic upgrade head`` applies pending
      migrations.

    Production (``env != dev``): no-op — the deploy step runs migrations
    explicitly, and the app must never auto-migrate a production database.
    """
    if settings.env != "dev":
        return
    if _has_any_tables() and not _has_alembic_version():
        _run_alembic("stamp", "head")
    else:
        _run_alembic("upgrade", "head")
