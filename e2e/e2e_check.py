"""End-to-end smoke check: walk the full API flow through the Vite proxy.

This is the baseline for future E2E tests (added in M3, expanded in M4). 
It exercises the exact contract the frontend depends on:

    register -> /users/me -> consent -> stimuli -> goal -> session -> upload
    (WAV) -> ratings -> analyze -> status poll

Prerequisites: 

To run the suite locally, the backend (port 8000) and the Vite dev server (port 5173)
must both be running. Run from the repo root:

    python e2e/e2e_check.py

To test against a production backend, point the script at the deployed origin
with the --base-url flag (or the PASTEL_E2E_BASE_URL env var) — no local
backend or frontend is needed:

    python e2e/e2e_check.py --base-url https://<appname>.ondigitalocean.app/api

    # PowerShell equivalent using the env var (session-scoped):
    $env:PASTEL_E2E_BASE_URL="https://<appname>.ondigitalocean.app/api"; python e2e/e2e_check.py

The synthetic WAV includes leading/trailing silence so the SNR quality check
has a measurable noise floor (a bare pure tone is correctly rejected).
"""

from __future__ import annotations

import argparse
import io
import json
import math
import os
import struct
import time
import urllib.error
import urllib.request
import wave
from typing import Any

DEFAULT_BASE_URL = "http://localhost:5173/api"
REQUEST_TIMEOUT = 30  # seconds; fail fast instead of hanging on a dead target


def _resolve_base_url() -> str:
    """Resolve the API base URL: --base-url flag > PASTEL_E2E_BASE_URL env var > localhost default."""
    parser = argparse.ArgumentParser(description="Run the Pastel end-to-end smoke check.")
    parser.add_argument(
        "--base-url",
        help=(
            "API base URL to test, e.g. https://<app>.ondigitalocean.app/api. "
            "Overrides the PASTEL_E2E_BASE_URL env var; defaults to the local Vite proxy "
            f"({DEFAULT_BASE_URL})."
        ),
    )
    args = parser.parse_args()
    return args.base_url or os.environ.get("PASTEL_E2E_BASE_URL", DEFAULT_BASE_URL)


BASE = _resolve_base_url()


def request(
    method: str,
    path: str,
    body: dict | None = None,
    token: str | None = None,
    raw_body: bytes | None = None,
    content_type: str | None = None,
) -> tuple[int, Any]:
    """Send a request and return (status, parsed JSON body).

    On an HTTP error, prints a diagnostic line (method, path, status, base URL)
    before returning so failures are self-explanatory. On a connection error,
    prints a friendly message naming the base URL in use and exits — a bare
    traceback tells you nothing about which target was being tested.
    """
    url = BASE + path
    data = raw_body if raw_body is not None else (json.dumps(body).encode() if body is not None else None)
    headers: dict[str, str] = {}
    if body is not None or content_type:
        headers["Content-Type"] = content_type or "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT) as resp:
            raw = resp.read()
            return resp.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as err:
        raw = err.read()
        try:
            detail = json.loads(raw)
        except Exception:
            detail = {"detail": raw.decode(errors="replace")}
        print(f"  !! {method} {path} -> HTTP {err.code} (base: {BASE}) body={raw[:200]!r}")
        return err.code, detail
    except urllib.error.URLError as err:
        print(
            f"  !! {method} {path} -> could not reach {BASE}: {err.reason}\n"
            f"     Is the target running? For production, pass --base-url or set "
            f"PASTEL_E2E_BASE_URL (e.g. --base-url https://<app>.ondigitalocean.app/api)."
        )
        raise SystemExit(1)


def make_wav(duration: float = 2.0, sample_rate: int = 44100, frequency: float = 200.0) -> bytes:
    """2-second 200 Hz sine WAV with leading/trailing silence (mono, 16-bit)."""
    silence_seconds = 0.5
    silence_samples = int(silence_seconds * sample_rate)
    tone_samples = int(duration * sample_rate)

    def quiet_tone(i: int) -> bytes:
        # ~0.001 amplitude tone: a deterministic stand-in for room noise.
        return struct.pack("<h", int(0.001 * 32767 * math.sin(2 * math.pi * 50 * i / sample_rate)))

    def loud_tone(i: int) -> bytes:
        return struct.pack("<h", int(0.4 * 32767 * math.sin(2 * math.pi * frequency * i / sample_rate)))

    frames = b"".join(
        [quiet_tone(i) for i in range(silence_samples)]
        + [loud_tone(i) for i in range(tone_samples)]
        + [quiet_tone(i) for i in range(silence_samples)]
    )
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        wav.writeframes(frames)
    return buffer.getvalue()


def check(name: str, condition: bool, detail: Any = None) -> None:
    status = "PASS" if condition else "FAIL"
    print(f"[{status}] {name}" + (f" — {detail}" if detail is not None and not condition else ""))
    if not condition:
        raise SystemExit(1)


def main() -> None:
    email = f"e2e-{int(time.time())}@example.com"

    # 1. Register
    status, body = request("POST", "/auth/register", {"email": email, "password": "password123456"})
    check("register returns 201 + token", status == 201 and body.get("access_token"), body)
    token = body["access_token"]

    # 2. Profile (consent not yet accepted): the accepted version is null but
    #    the current code version is exposed (M5 §5.5) for the re-prompt
    #    comparison — bumping CONSENT_VERSION makes the frontend re-prompt.
    status, me = request("GET", "/users/me", token=token)
    check("GET /users/me returns consent_accepted_at=null", status == 200 and me.get("consent_accepted_at") is None, me)
    check(
        "profile exposes current_consent_version before acceptance",
        me.get("consent_version") is None and me.get("current_consent_version") == 1,
        me,
    )

    # 3. Accept consent (records the current version)
    status, me = request("POST", "/users/me/consent", token=token)
    check("consent records a timestamp", status == 200 and me.get("consent_accepted_at") is not None, me)
    check(
        "consent records the accepted version",
        me.get("consent_version") == 1 and me.get("current_consent_version") == 1,
        me,
    )

    # 4. Stimuli
    status, stimuli = request("GET", "/stimuli", token=token)
    check("GET /stimuli returns the seeded set", status == 200 and len(stimuli) >= 1, stimuli)
    a_stimulus = next((s for s in stimuli if s["kind"] == "vowel" and s["prompt_text"] == "Sustain /a/"), None)
    check("stimulus set contains the /a/ vowel", a_stimulus is not None, stimuli)
    assert a_stimulus is not None  # narrows the type for the upload below

    # 5. Create a goal (raise pitch + brighten resonance)
    status, goal = request(
        "POST",
        "/goals",
        {
            "name": "Raise pitch + brighten resonance",
            "composition": {"strategy": "weighted_sum"},
            "components": [
                {"goal_type": "f0_target", "config": {"target_f0_range": [180, 220]}, "weight": 1},
                {"goal_type": "resonance_trend", "config": {"direction": "brighter"}, "weight": 1},
            ],
        },
        token=token,
    )
    check(
        "goal created with f0_target + resonance_trend components",
        status == 201 and len(goal["components"]) == 2,
        goal,
    )

    # 6. Create a session. Opt in to raw audio retention (M5 §4.2): the
    #    contour step below recomputes F0 from the stored FLAC, which is
    #    deleted after analysis for non-opted-in sessions.
    status, session = request(
        "POST",
        "/sessions",
        {"stimulus_set_version": 1, "raw_audio_opt_in": True},
        token=token,
    )
    check("session created", status == 201 and session["status"] == "pending", session)
    session_id = session["id"]

    # 7. Upload a WAV recording (through the proxy, multipart)
    wav_bytes = make_wav()
    boundary = "----e2echeck"
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="file"; filename="recording.wav"\r\n'
        f"Content-Type: audio/wav\r\n\r\n"
    ).encode() + wav_bytes + f"\r\n--{boundary}--\r\n".encode()
    status, recording = request(
        "POST",
        f"/sessions/{session_id}/recordings?stimulus_id={a_stimulus['id']}",
        token=token,
        raw_body=body,
        content_type=f"multipart/form-data; boundary={boundary}",
    )
    check("WAV upload accepted (transcoded to FLAC)", status == 201 and recording.get("audio_ref", "").endswith(".flac"), recording)

    # 8. Self-rating
    status, session = request("POST", f"/sessions/{session_id}/ratings", {"self_rating": {"comfort": 5}}, token=token)
    check("ratings stored", status == 200 and session["self_rating"]["comfort"] == 5, session)

    # 9. Trigger analysis
    status, session = request("POST", f"/sessions/{session_id}/analyze", token=token)
    check("analysis triggered", status == 200 and session["status"] == "analyzing", session)

    # 10. Poll until analyzed (background task)
    analyzed = False
    for _ in range(30):
        time.sleep(0.5)
        status, session = request("GET", f"/sessions/{session_id}", token=token)
        if session.get("status") == "analyzed":
            analyzed = True
            break
    check("session reaches analyzed", analyzed, session)

    # 11. Dashboard summary includes goal components (M4)
    status, dashboard = request("GET", "/dashboard", token=token)
    check(
        "dashboard returns goals with components",
        status == 200 and len(dashboard["goals"][0]["components"]) == 2,
        dashboard,
    )

    # 12. Trends returns the analyzed session's feature medians (M4)
    status, trends = request("GET", "/dashboard/trends", token=token)
    check(
        "trends returns the analyzed session with features",
        status == 200
        and len(trends["sessions"]) == 1
        and "f0_mean_sustained" in trends["sessions"][0]["features"],
        trends,
    )

    # 13. Contour returns per-frame F0 for a recording (M4)
    status, contour = request(
        "GET", f"/sessions/{session_id}/contour?recording_id={recording['id']}", token=token
    )
    check(
        "contour returns per-frame F0",
        status == 200
        and contour["feature"] == "f0"
        and len(contour["times"]) == len(contour["values"]) > 0,
        contour,
    )

    # 14. Update a goal component (direction-aware resonance) (M4)
    resonance_component = next(
        component for component in goal["components"] if component["goal_type"] == "resonance_trend"
    )
    status, updated = request(
        "PATCH",
        f"/goals/{goal['id']}/components/{resonance_component['id']}",
        {"goal_type": "resonance_trend", "config": {"direction": "darker"}, "weight": 1},
        token=token,
    )
    check(
        "goal component update persists the direction",
        status == 200 and updated["config"]["direction"] == "darker",
        updated,
    )

    # 15. Re-baseline to the most recent analyzed session (M4)
    status, rebaselined = request("POST", f"/goals/{goal['id']}/baseline", token=token)
    check(
        "re-baseline sets the baseline session",
        status == 200 and rebaselined["baseline_session_id"] == session_id,
        rebaselined,
    )

    print("\nAll end-to-end checks passed.")


if __name__ == "__main__":
    main()