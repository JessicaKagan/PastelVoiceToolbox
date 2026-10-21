#!/bin/sh
# Container entrypoint (M7 ticket §5.5 / §5.2).
#
# Runs `alembic upgrade head` before starting the app. On DO App Platform a
# container start happens on deploy, so this is the explicit migration step —
# production schema changes are applied in a controlled deploy, never lazily
# at runtime (the app's own `ensure_schema()` is a no-op when env=prod).
set -e

echo "Running database migrations (alembic upgrade head)..."
alembic upgrade head
echo "Migrations complete. Starting: $*"

exec "$@"
