#!/bin/sh
# Container entrypoint (M7 ticket §5.5 / §5.2).
#
# Runs `alembic upgrade head` BEFORE starting the app, but ONLY when
# VOICE_TOOLBOX_RUN_MIGRATIONS is set to "true". The api component sets it;
# the worker does NOT — it must not require a DB connection just to start
# (a DB hiccup would crash the worker before RQ ever connects). Migrations
# are the api's job; on App Platform they are applied at deploy when the api
# container starts (the explicit-at-deploy migration step — the app's own
# `ensure_schema()` is a no-op in prod).
set -e

if [ "${VOICE_TOOLBOX_RUN_MIGRATIONS:-false}" = "true" ]; then
  echo "Running database migrations (alembic upgrade head)..."
  alembic upgrade head
  echo "Migrations complete."
else
  echo "Skipping migrations (VOICE_TOOLBOX_RUN_MIGRATIONS != true)."
fi

echo "Starting: $*"
exec "$@"
