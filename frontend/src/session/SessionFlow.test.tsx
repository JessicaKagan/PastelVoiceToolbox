// Session flow tests (M3 ticket §10): mock capture/upload → verify the
// per-trial sequence, self-rating, and analyze trigger.
// I51 (§3) adds tests for functionality in the RecordingReview subcomponent.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { listGoals } from '../api/goals';
import { createSession, submitRatings, triggerAnalysis, uploadRecording } from '../api/sessions';
import { listStimuli } from '../api/stimuli';
import { requestMicrophone, startRecording } from '../audio/capture';
import { SessionFlow } from './SessionFlow';

vi.mock('../api/goals', () => ({
    listGoals: vi.fn(),
}));
vi.mock('../api/sessions', () => ({
    createSession: vi.fn(),
    uploadRecording: vi.fn(),
    submitRatings: vi.fn(),
    triggerAnalysis: vi.fn(),
}));
vi.mock('../api/stimuli', () => ({
    listStimuli: vi.fn(),
}));
vi.mock('../audio/capture', () => ({
    requestMicrophone: vi.fn(),
    startRecording: vi.fn(),
}));

const mockListGoals = vi.mocked(listGoals);
const mockCreateSession = vi.mocked(createSession);
const mockUploadRecording = vi.mocked(uploadRecording);
const mockSubmitRatings = vi.mocked(submitRatings);
const mockTriggerAnalysis = vi.mocked(triggerAnalysis);
const mockListStimuli = vi.mocked(listStimuli);
const mockRequestMicrophone = vi.mocked(requestMicrophone);
const mockStartRecording = vi.mocked(startRecording);
const mockCreateObjectURL = vi.mocked(URL.createObjectURL);
const mockRevokeObjectURL = vi.mocked(URL.revokeObjectURL);

// The /a/ stimulus with the features it produces (issue #73) — the coupling
// contract the flow compares against the user's goal components.
const A_STIMULUS = {
    id: 1,
    kind: 'vowel',
    prompt_text: 'Sustain /a/',
    text: null,
    version: 1,
    features: [
        'f0_mean_sustained',
        'f1_a',
        'f2_a',
        'f3_a',
        'hnr_a',
        'jitter_a',
        'shimmer_a',
        'spectral_centroid',
    ],
};

// A goal whose f0_target component needs f0_mean_sustained — the feature /a/
// produces, so the flow's allowed-stimuli computation keeps /a/ usable.
const GOAL = {
    id: 1,
    name: 'feminine voice',
    composition: { strategy: 'weighted_sum' },
    status: 'active',
    baseline_session_id: null,
    components: [
        {
            id: 1,
            goal_type: 'f0_target',
            config: { target_f0_range: [180, 220] },
            weight: 1.0,
            required_features: ['f0_mean_sustained'],
        },
    ],
};

const SESSION = {
    id: 1,
    user_session_number: 1,
    stimulus_set_version: 1,
    raw_audio_opt_in: false,
    self_rating: null,
    status: 'pending',
    created_at: '',
};

function makeRecorder(durationSeconds = 2) {
    return {
        stop: () => ({
            samples: new Float32Array(44100 * durationSeconds).fill(0.5),
            sampleRate: 44100,
            durationSeconds,
        }),
    };
}

function renderFlow() {
    const queryClient = new QueryClient();
    // The done phase links to the report/dashboard, so a Router is required.
    render(
        <MemoryRouter>
            <QueryClientProvider client={queryClient}>
                <SessionFlow />
            </QueryClientProvider>
        </MemoryRouter>,
    );
}

describe('SessionFlow', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockListGoals.mockResolvedValue([GOAL]);
        mockCreateSession.mockResolvedValue(SESSION);
        mockListStimuli.mockResolvedValue([A_STIMULUS]);
        mockUploadRecording.mockResolvedValue({ id: 1, audio_ref: 'ref' });
        mockSubmitRatings.mockResolvedValue({ ...SESSION, self_rating: { comfort: 5 } });
        mockTriggerAnalysis.mockResolvedValue({ ...SESSION, status: 'analyzing' });
        mockRequestMicrophone.mockResolvedValue({
            getTracks: () => [],
        } as unknown as MediaStream);
        mockStartRecording.mockReturnValue(makeRecorder());
    });

    it('runs three /a/ trials, then self-rating, then analysis', async () => {
        const user = userEvent.setup();
        renderFlow();

        // Mic gate → raw-audio consent (default off) → trials
        await user.click(screen.getByRole('button', { name: /allow microphone/i }));
        await waitFor(() =>
            expect(screen.getByRole('button', { name: /start session/i })).toBeInTheDocument(),
        );
        await user.click(screen.getByRole('button', { name: /start session/i }));
        await waitFor(() => expect(screen.getByText(/trial 1 of 3/i)).toBeInTheDocument());

        // The flow explicitly requests V1 during dev (issue #71).
        expect(mockListStimuli).toHaveBeenCalledWith(1);

        // Three trials, each a separate upload
        for (let trial = 1; trial <= 3; trial++) {
            await user.click(screen.getByRole('button', { name: /start recording/i }));
            await user.click(screen.getByRole('button', { name: /stop recording/i }));
            await user.click(screen.getByRole('button', { name: /use this recording/i }));
            await waitFor(() => expect(mockUploadRecording).toHaveBeenCalledTimes(trial));
            if (trial < 3) {
                await waitFor(() =>
                    expect(
                        screen.getByText(new RegExp(`trial ${trial + 1} of 3`, 'i')),
                    ).toBeInTheDocument(),
                );
            }
        }

        // Each successful trial creates a blob and URL, and then cleans it up after the upload.
        await waitFor(() => {
            expect(mockCreateObjectURL).toHaveBeenCalledTimes(3);
            expect(mockRevokeObjectURL).toHaveBeenCalledTimes(3);
        });

        // Self-rating → comfort 5 → analyze
        await waitFor(() =>
            expect(screen.getByText(/how does your voice feel today/i)).toBeInTheDocument(),
        );
        await user.click(screen.getByRole('button', { name: /5 of 7/i }));
        await user.click(screen.getByRole('button', { name: /continue/i }));

        await waitFor(() => expect(mockSubmitRatings).toHaveBeenCalledWith(1, { comfort: 5 }));
        await waitFor(() => expect(mockTriggerAnalysis).toHaveBeenCalledWith(1));
        await waitFor(() => expect(screen.getByText(/session complete/i)).toBeInTheDocument());
    });

    it('re-records the same trial when the recording is too short', async () => {
        const user = userEvent.setup();
        mockStartRecording.mockReturnValue(makeRecorder(1)); // 1 s < 1.5 s minimum
        renderFlow();

        await user.click(screen.getByRole('button', { name: /allow microphone/i }));
        await waitFor(() =>
            expect(screen.getByRole('button', { name: /start session/i })).toBeInTheDocument(),
        );
        await user.click(screen.getByRole('button', { name: /start session/i }));
        await waitFor(() => expect(screen.getByText(/trial 1 of 3/i)).toBeInTheDocument());

        await user.click(screen.getByRole('button', { name: /start recording/i }));
        await user.click(screen.getByRole('button', { name: /stop recording/i }));

        await waitFor(() => expect(screen.getByText(/too short/i)).toBeInTheDocument());
        expect(mockUploadRecording).not.toHaveBeenCalled();
        expect(screen.getByText(/trial 1 of 3/i)).toBeInTheDocument();
    });

    it('creates the session with the raw-audio opt-in from the toggle', async () => {
        const user = userEvent.setup();
        renderFlow();

        await user.click(screen.getByRole('button', { name: /allow microphone/i }));
        const toggle = await screen.findByRole('checkbox', {
            name: /keep a copy of my recordings/i,
        });
        await user.click(toggle);
        await user.click(screen.getByRole('button', { name: /start session/i }));

        await waitFor(() =>
            expect(mockCreateSession).toHaveBeenCalledWith({ rawAudioOptIn: true }),
        );
    });

    it('defaults the raw-audio opt-in to off', async () => {
        const user = userEvent.setup();
        renderFlow();

        await user.click(screen.getByRole('button', { name: /allow microphone/i }));
        await waitFor(() =>
            expect(screen.getByRole('button', { name: /start session/i })).toBeInTheDocument(),
        );
        await user.click(screen.getByRole('button', { name: /start session/i }));

        await waitFor(() =>
            expect(mockCreateSession).toHaveBeenCalledWith({ rawAudioOptIn: false }),
        );
    });

    it('shows a graceful denial message when mic access is refused', async () => {
        const user = userEvent.setup();
        mockRequestMicrophone.mockRejectedValue(new Error('denied'));
        renderFlow();

        await user.click(screen.getByRole('button', { name: /allow microphone/i }));

        await waitFor(() =>
            expect(screen.getByText(/microphone access was denied/i)).toBeInTheDocument(),
        );
        expect(mockCreateSession).not.toHaveBeenCalled();
    });

    /** Tests for functionality in the RecordingReview subcomponent. */
    describe('when reviewing recordings', async () => {
        it(`doesn't increment the trial count when the user re-records`, async () => {
            const user = userEvent.setup();
            renderFlow();

            await user.click(screen.getByRole('button', { name: /allow microphone/i }));
            await waitFor(() =>
                expect(screen.getByRole('button', { name: /start session/i })).toBeInTheDocument(),
            );
            await user.click(screen.getByRole('button', { name: /start session/i }));
            await waitFor(() => expect(screen.getByText(/trial 1 of 3/i)).toBeInTheDocument());

            // Record a trial, but don't upload it.
            await user.click(screen.getByRole('button', { name: /start recording/i }));
            await user.click(screen.getByRole('button', { name: /stop recording/i }));
            
            await user.click(screen.getByRole('button', { name: /re-record/i }));
            await waitFor(() => expect(screen.getByText(/trial 1 of 3/i)).toBeInTheDocument());
        });

        it(`discards the previous take when the user re-records`, async () => {
            const user = userEvent.setup();
            renderFlow();

            await user.click(screen.getByRole('button', { name: /allow microphone/i }));
            await waitFor(() =>
                expect(screen.getByRole('button', { name: /start session/i })).toBeInTheDocument(),
            );
            await user.click(screen.getByRole('button', { name: /start session/i }));
            await waitFor(() => expect(screen.getByText(/trial 1 of 3/i)).toBeInTheDocument());

            // Record a trial, then re-record it.
            await user.click(screen.getByRole('button', { name: /start recording/i }));
            await user.click(screen.getByRole('button', { name: /stop recording/i }));
            await user.click(screen.getByRole('button', { name: /re-record/i }));

            await user.click(screen.getByRole('button', { name: /start recording/i }));
            await user.click(screen.getByRole('button', { name: /stop recording/i }));

            // mockRevokeObjectURL lets go of the URL when called. Checking pendingRecording
            // as well would make this test too dependent on the component's internal state.
            expect(mockCreateObjectURL).toHaveBeenCalledTimes(2);
            expect(mockRevokeObjectURL).toHaveBeenCalledTimes(1);
        });

        it(`allows users to listen to recordings regardless of audio opt-in status`, async () => {
            const user = userEvent.setup();
            renderFlow();

            // Tests default to not opting in by default, so this test checks what happens
            // if the user does in fact opt in to keep recordings on the server.
            await user.click(screen.getByRole('button', { name: /allow microphone/i }));
            const toggle = await screen.findByRole('checkbox', {
                name: /keep a copy of my recordings/i,
            });
            await user.click(toggle);
            await waitFor(() =>
                expect(screen.getByRole('button', { name: /start session/i })).toBeInTheDocument(),
            );
            await user.click(screen.getByRole('button', { name: /start session/i }));
            await waitFor(() => expect(screen.getByText(/trial 1 of 3/i)).toBeInTheDocument());

            await user.click(screen.getByRole('button', { name: /start recording/i }));
            await user.click(screen.getByRole('button', { name: /stop recording/i }));

            const audio = await screen.getByTestId('check-recording');
            expect(audio).toBeDefined();
        });

        it(`gracefully recovers from audio upload failures`, async () => {
            mockUploadRecording.mockRejectedValue(new Error('generic error'));

            const user = userEvent.setup();
            renderFlow();

            await user.click(screen.getByRole('button', { name: /allow microphone/i }));
            await waitFor(() =>
                expect(screen.getByRole('button', { name: /start session/i })).toBeInTheDocument(),
            );
            await user.click(screen.getByRole('button', { name: /start session/i }));
            await waitFor(() => expect(screen.getByText(/trial 1 of 3/i)).toBeInTheDocument());

            // Record a trial and upload it.
            await user.click(screen.getByRole('button', { name: /start recording/i }));
            await user.click(screen.getByRole('button', { name: /stop recording/i }));
            await user.click(screen.getByRole('button', { name: /use this recording/i }));

            const alert = await screen.getByTestId('upload-error');
            expect(alert).toBeDefined();
        });
    });
});
