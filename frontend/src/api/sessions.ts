// Session API calls (M3 ticket §9).
//
// DESIGN NOTES
// ------------
// - Each trial is a separate upload (the backend expects one recording per
//   stimulus trial), so `uploadRecording` takes the stimulus id and the WAV
//   Blob and builds the multipart form.
// - `submitRatings` sends the comfort Likert value under the `self_rating`
//   key, matching the backend's free-form dict storage (test_sessions.py uses
//   the same shape).

import { api } from './client';

export interface Session {
    id: number;
    stimulus_set_version: number;
    self_rating: Record<string, number> | null;
    status: string;
    created_at: string;
}

export function createSession(stimulusSetVersion = 1): Promise<Session> {
    return api.post<Session>('/sessions', { stimulus_set_version: stimulusSetVersion });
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
