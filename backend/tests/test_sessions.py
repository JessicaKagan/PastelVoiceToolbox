"""Tests for session lifecycle: create, upload, rate, analyze, report."""

from __future__ import annotations

import pytest

from voice_toolbox.db.base import SessionLocal
from voice_toolbox.db.models import Stimulus


def _create_session(client, headers) -> int:
    response = client.post("/api/sessions", headers=headers, json={"stimulus_set_version": 1})
    assert response.status_code == 201
    return response.json()["id"]


def _first_stimulus_id(kind: str = "vowel") -> int:
    db = SessionLocal()
    try:
        stimulus = db.query(Stimulus).filter(Stimulus.kind == kind).first()
        assert stimulus is not None, f"No {kind} stimulus seeded"
        return stimulus.id
    finally:
        db.close()


def _upload_trial(client, headers, session_id, stimulus_id, path):
    with open(path, "rb") as f:
        return client.post(
            f"/api/sessions/{session_id}/recordings?stimulus_id={stimulus_id}",
            headers=headers,
            files={"file": ("trial.wav", f, "audio/wav")},
        )


class TestSessionLifecycle:
    def test_create_session(self, client, auth_headers):
        headers = auth_headers()
        session_id = _create_session(client, headers)
        response = client.get(f"/api/sessions/{session_id}", headers=headers)
        assert response.status_code == 200
        assert response.json()["status"] == "pending"
        assert response.json()["user_session_number"] == 1

    def test_submit_ratings(self, client, auth_headers):
        headers = auth_headers()
        session_id = _create_session(client, headers)
        response = client.post(
            f"/api/sessions/{session_id}/ratings",
            headers=headers,
            json={"self_rating": {"comfort": 4, "satisfaction": 3}},
        )
        assert response.status_code == 200
        assert response.json()["self_rating"]["comfort"] == 4


class TestSessionNumbering:
    def test_user_session_number_increments_per_user(self, client, registered_user):
        alex_headers, _ = registered_user()
        first = _create_session(client, alex_headers)
        second = _create_session(client, alex_headers)

        first_response = client.get(f"/api/sessions/{first}", headers=alex_headers)
        second_response = client.get(f"/api/sessions/{second}", headers=alex_headers)
        assert first_response.json()["user_session_number"] == 1
        assert second_response.json()["user_session_number"] == 2

        # A different user's first session is also #1: numbers are per-user,
        # not global (the bug this fix addresses).
        blair_headers, _ = registered_user()
        blair_session = _create_session(client, blair_headers)
        blair_response = client.get(f"/api/sessions/{blair_session}", headers=blair_headers)
        assert blair_response.json()["user_session_number"] == 1


class TestUpload:
    def test_upload_recording(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        session_id = _create_session(client, headers)
        response = _upload_trial(client, headers, session_id, _first_stimulus_id(), sine_wav(200.0))
        assert response.status_code == 201
        assert "audio_ref" in response.json()

    def test_upload_transcodes_wav_to_flac(self, client, auth_headers, sine_wav):
        """A WAV upload is stored as FLAC (M3 decision, spec §11.3)."""
        from voice_toolbox.storage import get_storage

        headers = auth_headers()
        session_id = _create_session(client, headers)
        response = _upload_trial(client, headers, session_id, _first_stimulus_id(), sine_wav(200.0))
        assert response.status_code == 201

        audio_ref = response.json()["audio_ref"]
        assert audio_ref.endswith(".flac")
        stored = get_storage().load(audio_ref)
        assert stored[:4] == b"fLaC"  # FLAC magic bytes

    def test_upload_rejects_bad_extension(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        session_id = _create_session(client, headers)
        with open(sine_wav(200.0), "rb") as f:
            response = client.post(
                f"/api/sessions/{session_id}/recordings?stimulus_id={_first_stimulus_id()}",
                headers=headers,
                files={"file": ("trial.txt", f, "text/plain")},
            )
        assert response.status_code == 400


class TestAnalysis:
    def test_analyze_flow(self, client, auth_headers, sine_wav):
        """End-to-end: upload → analyze → poll → analyzed."""
        headers = auth_headers()
        session_id = _create_session(client, headers)
        _upload_trial(client, headers, session_id, _first_stimulus_id(), sine_wav(200.0))

        response = client.post(f"/api/sessions/{session_id}/analyze", headers=headers)
        assert response.status_code == 200
        assert response.json()["status"] == "analyzing"

        # BackgroundTasks run synchronously in TestClient, so it should be done.
        final = client.get(f"/api/sessions/{session_id}", headers=headers)
        assert final.json()["status"] == "analyzed"

    def test_analyze_failure_is_logged(
        self, client, auth_headers, sine_wav, caplog, monkeypatch
    ):
        """Issue #39: a failed analysis logs the exception before marking failed.

        The worker catches the exception internally, so neither RQ's nor
        Starlette's failure logging sees it — the explicit logger.exception in
        run_analysis is the only record. Assert it fires and the session is
        still marked failed.
        """
        import voice_toolbox.workers.analysis as analysis_module

        headers = auth_headers()
        session_id = _create_session(client, headers)
        _upload_trial(client, headers, session_id, _first_stimulus_id(), sine_wav(200.0))

        def _boom(*args, **kwargs):
            raise RuntimeError("synthetic analysis failure")

        monkeypatch.setattr(analysis_module, "analyze_recording", _boom)

        with caplog.at_level("ERROR", logger="voice_toolbox.workers.analysis"):
            response = client.post(f"/api/sessions/{session_id}/analyze", headers=headers)
            assert response.status_code == 200

        final = client.get(f"/api/sessions/{session_id}", headers=headers)
        assert final.json()["status"] == "failed"

        records = [
            r
            for r in caplog.records
            if r.name == "voice_toolbox.workers.analysis" and r.levelname == "ERROR"
        ]
        assert records, "expected an ERROR log record from the analysis worker"
        assert "Analysis failed" in records[0].getMessage()
        assert str(session_id) in records[0].getMessage()


class TestReport:
    def test_report_contains_features(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        session_id = _create_session(client, headers)
        _upload_trial(client, headers, session_id, _first_stimulus_id(), sine_wav(200.0))
        client.post(f"/api/sessions/{session_id}/analyze", headers=headers)

        report = client.get(f"/api/sessions/{session_id}/report", headers=headers)
        assert report.status_code == 200
        assert report.json()["status"] == "analyzed"
        assert len(report.json()["recordings"]) == 1
        features = report.json()["recordings"][0]["features"]
        assert "f0_mean_sustained" in features


class TestRawAudioOptIn:
    """Raw-audio opt-in (M5 ticket §4.2): audio is deleted at the session's
    terminal state when not opted in; feature vectors remain."""

    def _analyzed_session(self, client, headers, sine_wav, opt_in: bool) -> tuple[int, str]:
        """Create (with the opt-in flag), upload one trial, analyze; return
        (session_id, audio_ref)."""
        response = client.post(
            "/api/sessions",
            headers=headers,
            json={"stimulus_set_version": 1, "raw_audio_opt_in": opt_in},
        )
        assert response.status_code == 201
        session_id = response.json()["id"]
        upload = _upload_trial(
            client, headers, session_id, _first_stimulus_id(), sine_wav(200.0)
        )
        assert upload.status_code == 201
        audio_ref = upload.json()["audio_ref"]
        assert (
            client.post(f"/api/sessions/{session_id}/analyze", headers=headers).status_code
            == 200
        )
        return session_id, audio_ref

    def test_create_session_defaults_opt_out(self, client, auth_headers):
        headers = auth_headers()
        response = client.post("/api/sessions", headers=headers, json={"stimulus_set_version": 1})
        assert response.status_code == 201
        assert response.json()["raw_audio_opt_in"] is False

    def test_create_session_with_opt_in(self, client, auth_headers):
        headers = auth_headers()
        response = client.post(
            "/api/sessions",
            headers=headers,
            json={"stimulus_set_version": 1, "raw_audio_opt_in": True},
        )
        assert response.status_code == 201
        assert response.json()["raw_audio_opt_in"] is True

    def test_not_opted_in_deletes_audio_after_analysis(self, client, auth_headers, sine_wav):
        from voice_toolbox.storage import get_storage

        headers = auth_headers()
        session_id, audio_ref = self._analyzed_session(client, headers, sine_wav, opt_in=False)

        # Audio is gone, but the feature vector remains (report still works).
        with pytest.raises(FileNotFoundError):
            get_storage().load(audio_ref)
        report = client.get(f"/api/sessions/{session_id}/report", headers=headers)
        assert report.status_code == 200
        assert "f0_mean_sustained" in report.json()["recordings"][0]["features"]

    def test_opted_in_keeps_audio_after_analysis(self, client, auth_headers, sine_wav):
        from voice_toolbox.storage import get_storage

        headers = auth_headers()
        _, audio_ref = self._analyzed_session(client, headers, sine_wav, opt_in=True)
        assert get_storage().load(audio_ref)[:4] == b"fLaC"  # FLAC still present


class TestPendingSessionLifecycle:
    """Resume-as-restart + cancel for pending sessions (issue #79)."""

    def _analyzed_session(self, client, headers, sine_wav) -> int:
        """Create + upload one trial + analyze; return the (now analyzed) session id."""
        session_id = _create_session(client, headers)
        assert (
            _upload_trial(client, headers, session_id, _first_stimulus_id(), sine_wav(200.0)).status_code
            == 201
        )
        assert (
            client.post(f"/api/sessions/{session_id}/analyze", headers=headers).status_code
            == 200
        )
        return session_id

    def test_upload_rejected_when_session_not_pending(self, client, auth_headers, sine_wav):
        """Upload guard: a non-pending session rejects further trials with 409."""
        headers = auth_headers()
        session_id = self._analyzed_session(client, headers, sine_wav)
        response = _upload_trial(
            client, headers, session_id, _first_stimulus_id(), sine_wav(200.0)
        )
        assert response.status_code == 409

    def test_reset_discards_trials_and_keeps_number(self, client, auth_headers, sine_wav):
        """Reset removes recordings + audio but keeps the session number."""
        from voice_toolbox.storage import get_storage

        headers = auth_headers()
        session_id = _create_session(client, headers)
        upload = _upload_trial(
            client, headers, session_id, _first_stimulus_id(), sine_wav(200.0)
        )
        assert upload.status_code == 201
        audio_ref = upload.json()["audio_ref"]

        before = client.get(f"/api/sessions/{session_id}", headers=headers).json()
        assert before["status"] == "pending"
        assert before["user_session_number"] == 1

        response = client.post(f"/api/sessions/{session_id}/reset", headers=headers)
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "pending"
        assert data["user_session_number"] == 1  # retained

        # The stored audio is gone and the trial set is empty.
        with pytest.raises(FileNotFoundError):
            get_storage().load(audio_ref)
        report = client.get(f"/api/sessions/{session_id}/report", headers=headers).json()
        assert report["recordings"] == []

    def test_reset_rejected_when_not_pending(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        session_id = self._analyzed_session(client, headers, sine_wav)
        response = client.post(f"/api/sessions/{session_id}/reset", headers=headers)
        assert response.status_code == 409

    def test_cancel_hard_deletes_session_and_audio(self, client, auth_headers, sine_wav):
        from voice_toolbox.storage import get_storage

        headers = auth_headers()
        session_id = _create_session(client, headers)
        upload = _upload_trial(
            client, headers, session_id, _first_stimulus_id(), sine_wav(200.0)
        )
        assert upload.status_code == 201
        audio_ref = upload.json()["audio_ref"]

        assert (
            client.post(f"/api/sessions/{session_id}/cancel", headers=headers).status_code
            == 204
        )
        # The row is gone (404) and so is the audio.
        assert client.get(f"/api/sessions/{session_id}", headers=headers).status_code == 404
        with pytest.raises(FileNotFoundError):
            get_storage().load(audio_ref)

    def test_cancel_rejected_when_not_pending(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        session_id = self._analyzed_session(client, headers, sine_wav)
        response = client.post(f"/api/sessions/{session_id}/cancel", headers=headers)
        assert response.status_code == 409