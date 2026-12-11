// Session API calls (M3 ticket §9, M4 ticket §4.2, M5 ticket §5.2, §5.4).
//
// DESIGN NOTES
// ------------
// - Each trial is a separate upload (the backend expects one recording per
//   stimulus trial), so `uploadRecording` takes the stimulus id and the WAV
//   Blob and builds the multipart form.
// - `submitRatings` sends the comfort Likert value under the `self_rating`
//   key, matching the backend's free-form dict storage (test_sessions.py uses
//   the same shape).
// - `getReport` + `getContour` back the M4 report screen: the report has
//   aggregated features + quality. For MVP, the contour is the per-frame F0 for one
//   recording, fetched on demand. When new contours are added, we'll remove the default
//   feature fallback.

import { api } from './client';

export interface Session {
    id: number;
    // Per-user session number (assigned at creation). The global `id` is
    // meaningless to a user, so the UI displays this instead.
    user_session_number: number;
    stimulus_set_version: number;
    // Whether raw audio is retained for this session (M5 §5.2).
    raw_audio_opt_in: boolean;
    self_rating: Record<string, number> | null;
    status: string;
    created_at: string;
}

export interface CreateSessionInput {
    // Raw-audio opt-in (M5 §5.2): default off — the backend deletes the audio
    // at the session's terminal state unless the user opted in.
    rawAudioOptIn?: boolean;
    stimulusSetVersion?: number;
}

export function createSession({
    rawAudioOptIn = false,
    stimulusSetVersion = 1,
}: CreateSessionInput = {}): Promise<Session> {
    return api.post<Session>('/sessions', {
        stimulus_set_version: stimulusSetVersion,
        raw_audio_opt_in: rawAudioOptIn,
    });
}

export function uploadRecording(
    sessionId: number,
    stimulusId: number,
    wavBlob: Blob,
): Promise<{ id: number; audio_ref: string }> {
    const formData = new FormData();
    formData.append('file', wavBlob, 'recording.wav');
    return api.upload<{ id: number; audio_ref: string }>(
        `/sessions/${sessionId}/recordings?stimulus_id=${stimulusId}`,
        formData,
    );
}

// Soft-delete a recording (M5 §5.4): undo-friendly — the row and audio stay
// until the grace period elapses, so `undeleteRecording` can restore it.
export function deleteRecording(recordingId: number): Promise<void> {
    return api.delete<void>(`/recordings/${recordingId}`);
}

export function undeleteRecording(recordingId: number): Promise<void> {
    return api.post<void>(`/recordings/${recordingId}/undelete`);
}

export function submitRatings(
    sessionId: number,
    selfRating: Record<string, number>,
): Promise<Session> {
    return api.post<Session>(`/sessions/${sessionId}/ratings`, {
        self_rating: selfRating,
    });
}

export function triggerAnalysis(sessionId: number): Promise<Session> {
    return api.post<Session>(`/sessions/${sessionId}/analyze`);
}

// Resume-as-restart (issue #79): discard a pending session's prior trials and
// audio, keeping its session number, so the user re-records all three trials
// under the same session. Rejects (409) if the session is not pending.
export function resetSession(sessionId: number): Promise<Session> {
    return api.post<Session>(`/sessions/${sessionId}/reset`);
}

// Cancel an abandoned pending session (issue #79): hard-deletes it (row +
// audio) so it vanishes from "Recent sessions". Rejects (409) if not pending.
export function cancelSession(sessionId: number): Promise<void> {
    return api.post<void>(`/sessions/${sessionId}/cancel`);
}

export interface ReportRecording {
    id: number;
    stimulus_id: number;
    quality: Record<string, unknown>;
    features: Record<string, number> | null;
    extractor_version: string | null;
}

export interface SessionReport {
    session_id: number;
    user_session_number: number;
    status: string;
    recordings: ReportRecording[];
}

export interface Contour {
    recording_id: number;
    feature: string;
    times: number[];
    values: number[];
}

export function getReport(sessionId: number): Promise<SessionReport> {
    return api.get<SessionReport>(`/sessions/${sessionId}/report`);
}

export function getContour(
    sessionId: number,
    recordingId: number,
    feature = 'f0',
): Promise<Contour> {
    return api.get<Contour>(
        `/sessions/${sessionId}/contour?recording_id=${recordingId}&feature=${feature}`,
    );
}
