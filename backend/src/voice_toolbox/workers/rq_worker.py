"""RQ worker entrypoint (M7 ticket §5.4).

Runs as the separate ``worker`` component on DO App Platform (or any host):
``python -m voice_toolbox.workers.rq_worker``. Consumes the analysis queue;
:func:`voice_toolbox.workers.analysis.run_analysis` is the job target. Scales
independently of the API.
"""

from __future__ import annotations

from rq import Worker

from voice_toolbox.workers.queue import ANALYSIS_QUEUE_NAME, _get_connection


def main() -> None:
    worker = Worker([ANALYSIS_QUEUE_NAME], connection=_get_connection())
    worker.work()


if __name__ == "__main__":
    main()
