"""Alembic migration environment (M7 ticket §5.5).

The database URL always comes from :mod:`voice_toolbox.config`
(``settings.database_url``) — the placeholder in alembic.ini is never used.
Models are imported so every table registers on ``Base.metadata`` for
autogenerate.
"""

from __future__ import annotations

from alembic import context
from sqlalchemy import engine_from_config, pool

from voice_toolbox.config import settings as app_settings
from voice_toolbox.db.base import Base

# Import the models module so all tables register on Base.metadata.
import voice_toolbox.db.models  # noqa: F401

config = context.config
config.set_main_option("sqlalchemy.url", app_settings.database_url)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode (emit SQL without a DB connection)."""
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode (with a DB connection)."""
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
