"""RQ worker entrypoint (M7 ticket §5.4).

Runs as the separate ``worker`` component on DO App Platform (or any host):
``python -m voice_toolbox.workers.rq_worker``. Consumes the analysis queue;
:func:`voice_toolbox.workers.analysis.run_analysis` is the job target. Scales
independently of the API.

Also hosts the **scheduled purge sweep** (issue #33): an APScheduler
``BackgroundScheduler`` runs :func:`voice_toolbox.workers.purge.run_purge_sweep`
on an interval, so soft-deleted recordings past the grace period are purged
even when never accessed again. The scheduler runs in a background thread
alongside the RQ worker.
"""

from __future__ import annotations

from apscheduler.schedulers.background import BackgroundScheduler
from rq import Worker

from voice_toolbox.config import settings
from voice_toolbox.workers.purge import run_purge_sweep
from voice_toolbox.workers.queue import ANALYSIS_QUEUE_NAME, _get_connection


def build_scheduler() -> BackgroundScheduler:
    """Build (but do not start) the purge-sweep scheduler.

    Exposed separately so tests can assert the job registration without
    starting any threads.
    """
    scheduler = BackgroundScheduler()
    scheduler.add_job(
        run_purge_sweep,
        trigger="interval",
        minutes=settings.purge_sweep_interval_minutes,
        id="purge_sweep",
        replace_existing=True,
    )
    return scheduler


def main() -> None:
    scheduler = build_scheduler()
    scheduler.start()
    try:
        worker = Worker([ANALYSIS_QUEUE_NAME], connection=_get_connection())
        worker.work()
    finally:
        scheduler.shutdown(wait=False)


if __name__ == "__main__":
    main()
