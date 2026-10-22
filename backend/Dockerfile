# Backend image: API and analysis worker (M7 ticket §5.2).
#
# Single image, two run commands (selected per DO App Platform component):
#   - api:    docker-entrypoint.sh uvicorn voice_toolbox.api.app:app ...
#   - worker: docker-entrypoint.sh /usr/local/bin/python3 -m voice_toolbox.workers.rq_worker
#
# IMPORTANT: App Platform's run_command OVERRIDES the Dockerfile ENTRYPOINT,
# so the app-spec run commands must invoke docker-entrypoint.sh EXPLICITLY
# (see infra/app-spec.yml). The entrypoint runs `alembic upgrade head` before
# starting, but ONLY when VOICE_TOOLBOX_RUN_MIGRATIONS=true (set on the api
# component; the worker sets it false so it can start without a DB
# connection). Container start happens on deploy — this is the
# explicit-at-deploy migration mechanism on App Platform, which has no
# separate job runner.

FROM python:3.14-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    VOICE_TOOLBOX_ENV=prod

WORKDIR /app

# Install the package (pulls praat-parselmouth, fastapi, sqlalchemy, boto3,
# rq, alembic, ... from pyproject.toml). Parselmouth ships manylinux wheels —
# if a future Python bumps ahead of the wheel releases, add a build stage with
# gcc + libsndfile before this RUN.
COPY pyproject.toml README.md ./
COPY src/ ./src/
RUN pip install .

# Migration runtime files (used by the entrypoint at deploy).
COPY alembic.ini ./
COPY alembic/ ./alembic/

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 8000
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["uvicorn", "voice_toolbox.api.app:app", "--host", "0.0.0.0", "--port", "8000"]
