// Session flow tests (M3 ticket §10; issue #72 stimulus selection): mock
// capture/upload → verify the per-trial sequence, self-rating, and analyze
// trigger, plus the config-phase stimulus selection.
// I51 (§3) adds tests for functionality in the RecordingReview subcomponent.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { listGoals } from '../api/goals';
import {
    createSession,
    resetSession,
    submitRatings,
    triggerAnalysis,
    uploadRecording,
    type Session,
} from '../api/sessions';
import { listStimuli } from '../api/stimuli';
import { requestMicrophone, startRecording } from '../audio/capture';
import { SessionFlow } from './SessionFlow';

vi.mock('../api/goals', () => ({
    listGoals: vi.fn(),
}));
vi.mock('../api/sessions', () => ({
    createSession: vi.fn(),
    resetSession: vi.fn(),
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
const mockResetSession = vi.mocked(resetSession);
const mockUploadRecording = vi.mocked(uploadRecording);
const mockSubmitRatings = vi.mocked(submitRatings);
const mockTriggerAnalysis = vi.mocked(triggerAnalysis);
const mockListStimuli = vi.mocked(listStimuli);
const mockRequestMicrophone = vi.mocked(requestMicrophone);
const mockStartRecording = vi.mocked(startRecording);
const mockCreateObjectURL = vi.mocked(URL.createObjectURL);
const mockRevokeObjectURL = vi.mocked(URL.revokeObjectURL);

// The onLevel callback passed to startRecording (issue #16), captured by the
// mock so tests can drive the level meter.
let onLevel: ((rms: number) => void) | null = null;

// The V2 stimulus set (issue #71/#72). Each stimulus carries the features it
// produces (issue #73) — the coupling contract the flow compares against the
// user's goal components.
const A_STIMULUS = {
    id: 1,
    kind: 'vowel',
    prompt_text: 'Sustain /a/',
    text: null,
    version: 2,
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

const I_STIMULUS = {
    id: 2,
    kind: 'vowel',
    prompt_text: 'Sustain /i/',
    text: null,
    version: 2,
    features: ['f1_i', 'f2_i', 'f3_i'],
};

const SENTENCE_STIMULUS = {
    id: 3,
    kind: 'sentence',
    prompt_text: 'Read the following sentence.',
    text: 'The blue spot is on the key again.',
    version: 2,
    features: ['f0_mean_speech', 'f0_sd_speech', 'intensity_mean'],
};

const PASSAGE_STIMULUS = {
    id: 4,
    kind: 'passage',
    prompt_text: 'Read the following passage.',
    text: 'When the sunlight strikes raindrops in the air, they act like a prism and form a rainbow. The rainbow is a division of white light into many beautiful colors. These take the shape of a long round arch, with its path high above, and its two ends apparently beyond the horizon. There is, according to legend, a boiling pot of gold at one end. People look, but no one ever finds it. When a man looks for something beyond his reach, his friends say he is looking for the pot of gold at the end of the rainbow.',
    version: 2,
    features: ['f0_mean_speech', 'f0_sd_speech', 'intensity_mean'],
};

// A goal whose f0_target component needs pitch features — /a/ produces
// f0_mean_sustained and sentences/passages produce the speech pitch features,
// so the flow's allowed-stimuli computation keeps the vowel and speech kinds
// usable (issue #72).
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
            required_features: ['f0_mean_sustained', 'f0_mean_speech', 'f0_sd_speech'],
        },
    ],
};

// A zone_target goal whose scored feature is f0_sd_speech — produced by
// sentences/passages, so those kinds become selectable.
const ZONE_GOAL = {
    id: 2,
    name: 'androgyny',
    composition: { strategy: 'weighted_sum' },
    status: 'active',
    baseline_session_id: null,
    components: [
        {
            id: 2,
            goal_type: 'zone_target',
            config: { feature_id: 'f0_sd_speech' },
            weight: 1.0,
            required_features: ['f0_sd_speech'],
        },
    ],
};

// A goal with both components: allows /a/ (vowel) and sentences/passages.
const MULTI_GOAL = {
    id: 3,
    name: 'multi',
    composition: { strategy: 'weighted_sum' },
    status: 'active',
    baseline_session_id: null,
    components: [
        {
            id: 1,
            goal_type: 'f0_target',
            config: { target_f0_range: [180, 220] },
            weight: 1.0,
            required_features: ['f0_mean_sustained', 'f0_mean_speech', 'f0_sd_speech'],
        },
        {
            id: 2,
            goal_type: 'zone_target',
            config: { feature_id: 'f0_sd_speech' },
            weight: 1.0,
            required_features: ['f0_sd_speech'],
        },
    ],
};

// A resonance_trend goal needs f1_a/f2_a/f3_a — formants are vowel-only, so
// only the vowel kind is selectable.
const RESONANCE_GOAL = {
    id: 4,
    name: 'bright resonance',
    composition: { strategy: 'weighted_sum' },
    status: 'active',
    baseline_session_id: null,
    components: [
        {
            id: 4,
            goal_type: 'resonance_trend',
            config: { direction: 'brighter' },
            weight: 1.0,
            required_features: ['f1_a', 'f2_a', 'f3_a'],
        },
    ],
};

const SESSION = {
    id: 1,
    user_session_number: 1,
    stimulus_set_version: 2,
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

// Emit a level through the captured onLevel callback, as capture.ts would.
// Wrapped in act() because the callback drives React state (setLevel).
function emitLevel(rmsValue: number) {
    act(() => {
        onLevel?.(rmsValue);
    });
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

// Issue #79: render the flow as if arriving via the resume route
// (/session?resume=<id>), which SessionFlow reads via useSearchParams.
function renderFlowResuming(sessionId: number) {
    const queryClient = new QueryClient();
    render(
        <MemoryRouter initialEntries={[`/session?resume=${sessionId}`]}>
            <QueryClientProvider client={queryClient}>
                <SessionFlow />
            </QueryClientProvider>
        </MemoryRouter>,
    );
}

// Mic gate → config: pick a kind, then a stimulus card, then start the session.
async function selectStimulusAndStart(
    user: ReturnType<typeof userEvent.setup>,
    kind: string,
    prompt: RegExp,
) {
    await user.click(screen.getByRole('button', { name: /allow microphone/i }));
    await waitFor(() =>
        expect(screen.getByRole('button', { name: new RegExp(kind, 'i') })).toBeInTheDocument(),
    );
    await user.click(screen.getByRole('button', { name: new RegExp(kind, 'i') }));
    await user.click(screen.getByRole('radio', { name: prompt }));
    await user.click(screen.getByRole('button', { name: /start session/i }));
    await waitFor(() => expect(screen.getByText(/trial 1 of 3/i)).toBeInTheDocument());
}

// Runs the full recording sequence through the self-rating screen.
async function runToRating(user: ReturnType<typeof userEvent.setup>) {
    await selectStimulusAndStart(user, 'vowel', /sustain \/a\//i);
    for (let trial = 1; trial <= 3; trial++) {
        await user.click(screen.getByRole('button', { name: /start recording/i }));
        await user.click(screen.getByRole('button', { name: /stop recording/i }));
        await user.click(screen.getByRole('button', { name: /use this recording/i }));
        await waitFor(() => expect(mockUploadRecording).toHaveBeenCalledTimes(trial));
    }
    await waitFor(() =>
        expect(screen.getByText(/how does your voice feel today/i)).toBeInTheDocument(),
    );
}

describe('SessionFlow', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        onLevel = null;
        mockListGoals.mockResolvedValue([GOAL]);
        mockCreateSession.mockResolvedValue(SESSION);
        mockResetSession.mockResolvedValue(SESSION);
        mockListStimuli.mockResolvedValue([A_STIMULUS]);
        mockUploadRecording.mockResolvedValue({ id: 1, audio_ref: 'ref' });
        mockSubmitRatings.mockResolvedValue({ ...SESSION, self_rating: { comfort: 5 } });
        mockTriggerAnalysis.mockResolvedValue({ ...SESSION, status: 'analyzing' });
        mockRequestMicrophone.mockResolvedValue({
            getTracks: () => [],
        } as unknown as MediaStream);
        mockStartRecording.mockImplementation(
            (_stream: MediaStream, callback: (rms: number) => void) => {
                onLevel = callback;
                return makeRecorder();
            },
        );
    });

    it('resumes a pending session by resetting it instead of creating a new one', async () => {
        // Issue #79 resume-as-restart: with ?resume=<id>, starting the session
        // resets the pending session (discarding prior trials) rather than
        // creating a fresh one, and keeps the resumed session id.
        const user = userEvent.setup();
        renderFlowResuming(5);

        await user.click(screen.getByRole('button', { name: /allow microphone/i }));
        await waitFor(() =>
            expect(screen.getByRole('button', { name: /vowel/i })).toBeInTheDocument(),
        );
        await user.click(screen.getByRole('button', { name: /vowel/i }));
        await user.click(screen.getByRole('radio', { name: /sustain \/a\//i }));
        await user.click(screen.getByRole('button', { name: /start session/i }));

        await waitFor(() => expect(mockResetSession).toHaveBeenCalledWith(5));
        expect(mockCreateSession).not.toHaveBeenCalled();
        await waitFor(() => expect(screen.getByText(/trial 1 of 3/i)).toBeInTheDocument());
    });

    it('runs three trials of the selected stimulus, then self-rating, then analysis', async () => {
        const user = userEvent.setup();
        renderFlow();

        // Mic gate → config (choose kind + stimulus) → trials
        await selectStimulusAndStart(user, 'vowel', /sustain \/a\//i);

        // The flow requests the current stimulus set (V2, issue #72).
        expect(mockListStimuli).toHaveBeenCalledWith(2);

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

        await selectStimulusAndStart(user, 'vowel', /sustain \/a\//i);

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
        await user.click(screen.getByRole('button', { name: /vowel/i }));
        await user.click(screen.getByRole('radio', { name: /sustain \/a\//i }));
        await user.click(screen.getByRole('button', { name: /start session/i }));

        await waitFor(() =>
            expect(mockCreateSession).toHaveBeenCalledWith({
                rawAudioOptIn: true,
                stimulusSetVersion: 2,
            }),
        );
    });

    it('defaults the raw-audio opt-in to off and records the selected stimulus version', async () => {
        const user = userEvent.setup();
        renderFlow();

        await selectStimulusAndStart(user, 'vowel', /sustain \/a\//i);

        await waitFor(() =>
            expect(mockCreateSession).toHaveBeenCalledWith({
                rawAudioOptIn: false,
                stimulusSetVersion: 2,
            }),
        );
    });

    it('gates "Start session" on a stimulus selection', async () => {
        const user = userEvent.setup();
        renderFlow();

        await user.click(screen.getByRole('button', { name: /allow microphone/i }));
        await waitFor(() =>
            expect(screen.getByRole('button', { name: /start session/i })).toBeInTheDocument(),
        );

        // No kind selected yet → no cards, no start.
        expect(screen.getByRole('button', { name: /start session/i })).toBeDisabled();

        // Kind selected but no stimulus → still disabled.
        await user.click(screen.getByRole('button', { name: /vowel/i }));
        expect(screen.getByRole('button', { name: /start session/i })).toBeDisabled();

        // Stimulus selected → enabled.
        await user.click(screen.getByRole('radio', { name: /sustain \/a\//i }));
        expect(screen.getByRole('button', { name: /start session/i })).toBeEnabled();
    });

    it('shows only kinds present in the allowed stimuli', async () => {
        // A resonance-only goal allows only /a/ (formants are vowel-only), so
        // sentence/passage kinds must not appear.
        mockListGoals.mockResolvedValue([RESONANCE_GOAL]);
        const user = userEvent.setup();
        renderFlow();

        await user.click(screen.getByRole('button', { name: /allow microphone/i }));
        await waitFor(() =>
            expect(screen.getByRole('button', { name: /vowel/i })).toBeInTheDocument(),
        );

        expect(screen.getByRole('button', { name: /vowel/i })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /sentence/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /passage/i })).not.toBeInTheDocument();
    });

    it('clears the stimulus selection when switching kinds', async () => {
        mockListStimuli.mockResolvedValue([A_STIMULUS, SENTENCE_STIMULUS]);
        mockListGoals.mockResolvedValue([MULTI_GOAL]);
        const user = userEvent.setup();
        renderFlow();

        await user.click(screen.getByRole('button', { name: /allow microphone/i }));
        await waitFor(() =>
            expect(screen.getByRole('button', { name: /vowel/i })).toBeInTheDocument(),
        );

        await user.click(screen.getByRole('button', { name: /vowel/i }));
        await user.click(screen.getByRole('radio', { name: /sustain \/a\//i }));
        expect(screen.getByRole('button', { name: /start session/i })).toBeEnabled();

        // Switching kinds clears the stimulus selection, re-gating start.
        await user.click(screen.getByRole('button', { name: /sentence/i }));
        expect(screen.getByRole('button', { name: /start session/i })).toBeDisabled();
    });

    it('shows only allowed stimuli within a kind', async () => {
        // /i/ produces f1_i/f2_i/f3_i, which no component of MULTI_GOAL needs,
        // so it must not appear in the vowel card list even though it shares
        // the kind with /a/.
        mockListStimuli.mockResolvedValue([A_STIMULUS, I_STIMULUS, SENTENCE_STIMULUS]);
        mockListGoals.mockResolvedValue([MULTI_GOAL]);
        const user = userEvent.setup();
        renderFlow();

        await user.click(screen.getByRole('button', { name: /allow microphone/i }));
        await waitFor(() =>
            expect(screen.getByRole('button', { name: /vowel/i })).toBeInTheDocument(),
        );
        await user.click(screen.getByRole('button', { name: /vowel/i }));

        expect(screen.getByRole('radio', { name: /sustain \/a\//i })).toBeInTheDocument();
        expect(screen.queryByRole('radio', { name: /sustain \/i\//i })).not.toBeInTheDocument();
    });

    it('renders the selected sentence stimulus in the trial phase', async () => {
        mockListStimuli.mockResolvedValue([SENTENCE_STIMULUS]);
        mockListGoals.mockResolvedValue([ZONE_GOAL]);
        const user = userEvent.setup();
        renderFlow();

        await selectStimulusAndStart(user, 'sentence', /read the following sentence/i);

        // The trial renders the prompt + text via StimulusPrompt.
        expect(screen.getByText('Read the following sentence.')).toBeInTheDocument();
        expect(screen.getByText('The blue spot is on the key again.')).toBeInTheDocument();
    });

    it('truncates the passage preview with a read-more affordance', async () => {
        mockListStimuli.mockResolvedValue([PASSAGE_STIMULUS]);
        mockListGoals.mockResolvedValue([ZONE_GOAL]);
        const user = userEvent.setup();
        renderFlow();

        await user.click(screen.getByRole('button', { name: /allow microphone/i }));
        await waitFor(() =>
            expect(screen.getByRole('button', { name: /passage/i })).toBeInTheDocument(),
        );
        await user.click(screen.getByRole('button', { name: /passage/i }));

        // Preview is truncated (ends with …); the tail of the passage is hidden.
        expect(screen.getByText(/…$/)).toBeInTheDocument();
        expect(
            screen.queryByText(/pot of gold at the end of the rainbow/i),
        ).not.toBeInTheDocument();

        // "Read more" expands the full text in place.
        await user.click(screen.getByRole('button', { name: /read more/i }));
        expect(screen.getByText(/pot of gold at the end of the rainbow/i)).toBeInTheDocument();
    });

    it('shows a best-practices blurb on the mic gate', () => {
        renderFlow();

        expect(screen.getByText(/find a quiet space/i)).toBeInTheDocument();
        expect(screen.queryByText(/you'll sustain \/a\/ three times/i)).not.toBeInTheDocument();
    });

    it('shows generic analyzing copy', async () => {
        let resolveAnalysis!: (value: Session) => void;
        mockTriggerAnalysis.mockReturnValue(
            new Promise<Session>((resolve) => {
                resolveAnalysis = resolve;
            }),
        );
        const user = userEvent.setup();
        renderFlow();

        await runToRating(user);
        await user.click(screen.getByRole('button', { name: /5 of 7/i }));
        await user.click(screen.getByRole('button', { name: /continue/i }));

        await waitFor(() =>
            expect(screen.getByText(/analyzing your recording/i)).toBeInTheDocument(),
        );
        expect(
            screen.queryByText(/measuring pitch, resonance, and quality/i),
        ).not.toBeInTheDocument();

        resolveAnalysis({ ...SESSION, status: 'analyzing' });
        await waitFor(() => expect(screen.getByText(/session complete/i)).toBeInTheDocument());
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

    /** Tests for the live level meter (issue #16). */
    describe('when recording', () => {
        it('shows a level meter that reflects the onLevel callback', async () => {
            const user = userEvent.setup();
            renderFlow();

            await selectStimulusAndStart(user, 'vowel', /sustain \/a\//i);
            await user.click(screen.getByRole('button', { name: /start recording/i }));

            // The meter starts at zero and updates from capture.ts's onLevel callback.
            const meter = screen.getByRole('meter', { name: /recording level/i });
            expect(meter).toHaveAttribute('aria-valuenow', '0');

            // RMS 0.1 → −20 dB → 0.75 → 75 (curve point also unit-tested in stats.test.ts).
            emitLevel(0.1);
            expect(meter).toHaveAttribute('aria-valuenow', '75');

            // RMS 0.01 (MIN_RMS) → −40 dB → 0.25 → 25.
            emitLevel(0.01);
            expect(meter).toHaveAttribute('aria-valuenow', '25');
        });

        it('passes an onLevel callback to startRecording', async () => {
            const user = userEvent.setup();
            renderFlow();

            await selectStimulusAndStart(user, 'vowel', /sustain \/a\//i);
            await user.click(screen.getByRole('button', { name: /start recording/i }));

            expect(mockStartRecording).toHaveBeenCalledWith(
                expect.anything(),
                expect.any(Function),
            );
        });

        it('starts each recording with the meter at zero', async () => {
            const user = userEvent.setup();
            renderFlow();

            await selectStimulusAndStart(user, 'vowel', /sustain \/a\//i);

            // First take: the meter moves off zero.
            await user.click(screen.getByRole('button', { name: /start recording/i }));
            emitLevel(0.1);
            expect(screen.getByRole('meter', { name: /recording level/i })).toHaveAttribute(
                'aria-valuenow',
                '75',
            );
            await user.click(screen.getByRole('button', { name: /stop recording/i }));

            // Re-record: the meter is back at zero for the new take.
            await user.click(screen.getByRole('button', { name: /re-record/i }));
            await user.click(screen.getByRole('button', { name: /start recording/i }));
            expect(screen.getByRole('meter', { name: /recording level/i })).toHaveAttribute(
                'aria-valuenow',
                '0',
            );
        });
    });

    /** Tests for functionality in the RecordingReview subcomponent. */
    describe('when reviewing recordings', async () => {
        it(`doesn't increment the trial count when the user re-records`, async () => {
            const user = userEvent.setup();
            renderFlow();

            await selectStimulusAndStart(user, 'vowel', /sustain \/a\//i);

            // Record a trial, but don't upload it.
            await user.click(screen.getByRole('button', { name: /start recording/i }));
            await user.click(screen.getByRole('button', { name: /stop recording/i }));

            await user.click(screen.getByRole('button', { name: /re-record/i }));
            await waitFor(() => expect(screen.getByText(/trial 1 of 3/i)).toBeInTheDocument());
        });

        it(`discards the previous take when the user re-records`, async () => {
            const user = userEvent.setup();
            renderFlow();

            await selectStimulusAndStart(user, 'vowel', /sustain \/a\//i);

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
            await user.click(screen.getByRole('button', { name: /vowel/i }));
            await user.click(screen.getByRole('radio', { name: /sustain \/a\//i }));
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

            await selectStimulusAndStart(user, 'vowel', /sustain \/a\//i);

            // Record a trial and upload it.
            await user.click(screen.getByRole('button', { name: /start recording/i }));
            await user.click(screen.getByRole('button', { name: /stop recording/i }));
            await user.click(screen.getByRole('button', { name: /use this recording/i }));

            const alert = await screen.getByTestId('upload-error');
            expect(alert).toBeDefined();
        });
    });
});
