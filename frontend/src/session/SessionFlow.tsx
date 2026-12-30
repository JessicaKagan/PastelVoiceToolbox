// Session flow (M3 ticket §9; issue #72 stimulus selection).
//
// DESIGN NOTES
// ------------
// - The frontend guides and captures; the backend measures. Client-side
//   checks are basic only (duration ≥ 1.5 s, not silent) — the authoritative
//   quality assessment is server-side (M4 report).
// - The user picks which stimulus to record before starting (issue #72): the
//   `config` phase (formerly `consent`) hosts a two-step selection — first a
//   kind (vowel / sentence / passage), then a specific stimulus within that
//   kind — plus the raw-audio opt-in. The session records 3 trials of the
//   selected stimulus.
// - Goal–stimulus coupling (issue #73): only stimuli that produce the features
//   the user's goals need are allowed. The allowed set is computed from the
//   user's goals (each component's effective required features) and the
//   stimulus list (each stimulus's produced features); the config screen
//   derives the selectable kinds and stimuli from that allowed set. The
//   RequireGoal route guard (auth/guards.tsx) guarantees a goal with
//   components exists before the session screen is reachable, so an empty
//   goals list is an error state.
// - Each trial is a separate upload; a failed client-side check re-records
//   the same trial rather than advancing.
// - The mic stream and recorder are cleaned up on unmount (stop tracks, close
//   the AudioContext) so the mic light turns off when leaving the screen.
// - Live level meter (issue #16): while recording, capture.ts's onLevel
//   callback reports per-chunk RMS; SessionFlow normalizes it to a 0–1 display
//   value and renders LevelMeter. The level resets to 0 when recording stops.
// - Raw-audio opt-in (M5 §5.2): the config screen lets the user choose whether
//   to keep a copy of the recordings (default off). The choice is sent as
//   `raw_audio_opt_in` at session creation.
// - "Stimulus" is code-facing (plans/issue-72-session-stimulus-selection.md
//   §3); user-facing copy uses friendly terms ("practice prompt", "vowel /
//   sentence / passage").

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { cn } from 'cn';

import { ApiError } from '../api/client';
import { listGoals } from '../api/goals';
import {
    createSession,
    resetSession,
    submitRatings,
    triggerAnalysis,
    uploadRecording,
} from '../api/sessions';
import { listStimuli, type Stimulus } from '../api/stimuli';
import { requestMicrophone, startRecording } from '../audio/capture';
import type { Recorder } from '../audio/capture';
import { encodeWav } from '../audio/wav';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { allowedStimuli } from '../lib/allowedStimuli';
import { levelToDisplay, rms } from '../lib/stats';
import { LevelMeter } from './LevelMeter';
import { SelfRating } from './SelfRating';
import { RecordingReview } from './RecordingReview';
import { StimulusPrompt } from './StimulusPrompt';

const TRIAL_COUNT = 3;
// Mirrors backend MIN_DURATION_SECONDS["vowel"] (quality/checks.py).
const MIN_DURATION_SECONDS = 1.5;
// Below this RMS the recording is effectively silent.
const MIN_RMS = 0.01;
// The current stimulus set (V2, issue #71): the config screen needs the full
// current set so the user can pick any allowed stimulus, not just /a/.
const CURRENT_STIMULUS_SET_VERSION = 2;
// Passage cards preview the first N characters, with a "read more" affordance
// that expands the full text in place (issue #72 §3).
const PASSAGE_PREVIEW_LENGTH = 120;

// Friendly labels for the code-facing kind values (issue #72 §3).
const KIND_LABELS: Record<string, string> = {
    vowel: 'Vowel',
    sentence: 'Sentence',
    passage: 'Passage',
};

/** Each stage of the user's session workflow. */
type SessionPhase = 'mic' | 'config' | 'trials' | 'rating' | 'analyzing' | 'done';

/** Substages of the trial phase of a session, as implemented in https://github.com/JessicaKagan/PastelVoiceToolbox/issues/51. */
type TrialPhase = 'idle' | 'recording' | 'review';
type PendingRecording = { blob: Blob; url: string };

// A selectable card for one stimulus in the config phase (issue #72 §3):
// title = prompt, body = text (sentence/passage), selected state = primary
// border + check indicator, whole card clickable. The card is a <label>
// wrapping a visually-hidden native radio (real radio semantics, no nested
// interactive elements); the passage "read more" button is a DOM sibling of
// the label, so expanding the text never toggles the selection.
function StimulusCard({
    stimulus,
    selected,
    onSelect,
}: {
    stimulus: Stimulus;
    selected: boolean;
    onSelect: () => void;
}) {
    const [expanded, setExpanded] = useState(false);
    const text = stimulus.text;
    const isPassage = stimulus.kind === 'passage';
    const showReadMore = isPassage && text !== null && text.length > PASSAGE_PREVIEW_LENGTH;
    const body = showReadMore && !expanded ? `${text!.slice(0, PASSAGE_PREVIEW_LENGTH)}…` : text;

    return (
        <div
            className={cn(
                'flex flex-col gap-1 rounded-lg border p-3 transition-colors hover:bg-muted',
                selected ? 'border-primary ring-1 ring-primary' : 'border-border',
            )}
        >
            <label className="flex cursor-pointer items-start gap-2 text-sm">
                <input
                    type="radio"
                    name="stimulus"
                    className="sr-only"
                    checked={selected}
                    onChange={onSelect}
                />
                <span
                    aria-hidden="true"
                    className={cn(
                        'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border',
                        selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border',
                    )}
                >
                    {selected && (
                        <svg viewBox="0 0 16 16" fill="none" className="size-3">
                            <path
                                d="M3.5 8.5l3 3 6-6"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </svg>
                    )}
                </span>
                <span className="flex flex-col gap-1">
                    <span className="font-medium">{stimulus.prompt_text}</span>
                    {text !== null && (
                        <span className="text-muted-foreground">{body}</span>
                    )}
                </span>
            </label>
            {showReadMore && (
                <button
                    type="button"
                    className="self-start pl-6 text-left text-xs text-primary hover:underline"
                    onClick={() => setExpanded((value) => !value)}
                >
                    {expanded ? 'Read less' : 'Read more'}
                </button>
            )}
        </div>
    );
}

export function SessionFlow() {
    const [sessionPhase, setSessionPhase] = useState<SessionPhase>('mic');
    const [trialPhase, setTrialPhase] = useState<TrialPhase>('idle');

    // Issue #79 resume-as-restart: the dashboard links to /session?resume=<id>
    // when a pending session exists. We keep the same session id (and number)
    // but discard its prior trials via resetSession when the session starts.
    const [searchParams] = useSearchParams();
    const resumeParam = searchParams.get('resume');
    const resumingSessionId =
        resumeParam !== null && !Number.isNaN(Number(resumeParam))
            ? Number(resumeParam)
            : null;

    const [micError, setMicError] = useState<string | null>(null);
    const [stream, setStream] = useState<MediaStream | null>(null);
    const [sessionId, setSessionId] = useState<number | null>(null);
    const [trialIndex, setTrialIndex] = useState(0);
    // Live level meter (issue #16): 0–1 display value driven by capture.ts's
    // onLevel callback while recording; reset to 0 when recording stops.
    const [level, setLevel] = useState(0);

    // Two-step selection state (issue #72 §3): the chosen kind reveals the
    // card list; the chosen stimulus is what the session records.
    const [selectedKind, setSelectedKind] = useState<string | null>(null);
    const [selectedStimulus, setSelectedStimulus] = useState<Stimulus | null>(null);

    const [isStartingSession, setIsStartingSession] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [isRatingSubmitting, setIsRatingSubmitting] = useState(false);

    const [pendingRecording, setPendingRecording] = useState<PendingRecording | null>(null);

    const [keepRecordings, setKeepRecordings] = useState(false);
    const [flowError, setFlowError] = useState<string | null>(null);
    const recorderRef = useRef<Recorder | null>(null);

    // The config screen needs goals + stimuli loaded (the allowed-stimuli
    // computation needs both), so the queries are enabled from the config
    // phase onward rather than only at trials (issue #72 §3).
    const stimuliQuery = useQuery({
        queryKey: ['stimuli'],
        queryFn: () => listStimuli(CURRENT_STIMULUS_SET_VERSION),
        enabled: sessionPhase === 'config' || sessionPhase === 'trials',
    });

    const goalsQuery = useQuery({
        queryKey: ['goals'],
        queryFn: listGoals,
        enabled: sessionPhase === 'config' || sessionPhase === 'trials',
    });

    // Issue #73: only stimuli that produce the features the user's goals need
    // are allowed. The RequireGoal route guard guarantees a goal with
    // components exists before the session screen is reachable, so an empty
    // goals list is treated as an error in the config render below.
    const allowedStimuliList = allowedStimuli(goalsQuery.data ?? [], stimuliQuery.data ?? []);
    const kinds = [...new Set(allowedStimuliList.map((stimulus) => stimulus.kind))];
    const kindStimuli =
        selectedKind === null
            ? []
            : allowedStimuliList.filter((stimulus) => stimulus.kind === selectedKind);

    // Cleanup on unmount: stop the recorder and release the mic.
    useEffect(() => {
        return () => {
            recorderRef.current?.stop();
            stream?.getTracks().forEach((track) => track.stop());
        };
    }, [stream]);

    // Revoke the take's object URL whenever it is replaced, or the component unmounts.
    useEffect(() => {
        return () => {
            if (pendingRecording) {
                URL.revokeObjectURL(pendingRecording.url);
            }
        };
    }, [pendingRecording]);

    const handleAllowMicrophone = async () => {
        setMicError(null);
        try {
            const micStream = await requestMicrophone();
            setStream(micStream);
            setSessionPhase('config');
        } catch {
            setMicError(
                'Microphone access was denied. Please allow it in your browser and try again.',
            );
        }
    };

    const handleStartSession = async () => {
        if (selectedStimulus === null) return;
        setFlowError(null);
        setIsStartingSession(true);
        try {
            if (resumingSessionId !== null) {
                // Resume-as-restart (issue #79): discard the pending session's
                // prior trials + audio, keep its session number, and re-record
                // all three trials. The config step still re-picks a stimulus.
                await resetSession(resumingSessionId);
                setSessionId(resumingSessionId);
            } else {
                const session = await createSession({
                    rawAudioOptIn: keepRecordings,
                    stimulusSetVersion: selectedStimulus.version,
                });
                setSessionId(session.id);
            }
            setSessionPhase('trials');
            setTrialPhase('idle');
        } catch (err) {
            setFlowError(
                err instanceof ApiError
                    ? err.message
                    : 'Could not start a session. Please try again.',
            );
        } finally {
            setIsStartingSession(false);
        }
    };

    const handleStartRecording = () => {
        if (stream === null) return;

        setFlowError(null);
        setTrialPhase('recording');
        setLevel(0);
        recorderRef.current = startRecording(stream, (rmsValue) =>
            setLevel(levelToDisplay(rmsValue)),
        );
    };

    const handleStopRecording = async () => {
        const recorder = recorderRef.current;
        if (recorder === null) return;
        const result = recorder.stop();
        recorderRef.current = null;
        setLevel(0);

        // I51 (§3) - prepare the idle fallback, in case we need it. If client-side checks succeed,
        // React will show the review without flickering through idle.
        setTrialPhase('idle');

        // Client-side basics only (M3 §9); the server is authoritative.
        if (result.durationSeconds < MIN_DURATION_SECONDS) {
            setFlowError(
                `Recording was too short (${result.durationSeconds.toFixed(1)} s). ` +
                    `Please sustain the vowel for at least ${MIN_DURATION_SECONDS} s.`,
            );
            return;
        }
        if (rms(result.samples) < MIN_RMS) {
            setFlowError('The recording was too quiet. Please speak up and try again.');
            return;
        }

        if (sessionId === null || selectedStimulus === null) return;

        const wavBlob = encodeWav(result.samples, result.sampleRate);
        const wavURL = URL.createObjectURL(wavBlob);
        setPendingRecording({ blob: wavBlob, url: wavURL });
        setTrialPhase('review');
    };

    const handleRatingSubmit = async (rating: number) => {
        if (sessionId === null) return;
        setFlowError(null);
        setIsRatingSubmitting(true);
        try {
            await submitRatings(sessionId, { comfort: rating });
            setSessionPhase('analyzing');
            await triggerAnalysis(sessionId);
            setSessionPhase('done');
        } catch (err) {
            setFlowError(
                err instanceof ApiError ? err.message : 'Something went wrong. Please try again.',
            );
        } finally {
            setIsRatingSubmitting(false);
        }
    };

    const handleReRecord = () => {
        if (pendingRecording) {
            setPendingRecording(null);
        }

        setTrialPhase('idle'); // The user chose to discard the take; start over.
    };

    const handleUploadFromReview = async () => {
        if (sessionId === null || pendingRecording === null || selectedStimulus === null) return;

        setIsUploading(true);
        try {
            await uploadRecording(sessionId, selectedStimulus.id, pendingRecording.blob);

            if (trialIndex + 1 >= TRIAL_COUNT) {
                setSessionPhase('rating');
            } else {
                setTrialPhase('idle');
                setTrialIndex((index) => index + 1);
            }

            // I51 (§3) - Always discard the pending recording (and unmount its URL via useEffect) if the trial succeeded.
            setPendingRecording(null);
        } catch (err) {
            // I51 (§3) - Only set trialPhase back to idle if the trial succeeded. Server-side errors shouldn't discard trial audio.
            setFlowError(
                err instanceof ApiError ? err.message : 'Upload failed. Please try again.',
            );
        } finally {
            setIsUploading(false);
        }
    };

    // Phase: mic — request permission before any recording can happen.
    if (sessionPhase === 'mic') {
        return (
            <div className="flex min-h-svh items-center justify-center p-4">
                <Card className="w-full max-w-md">
                    <CardHeader>
                        <CardTitle>Microphone access</CardTitle>
                        <CardDescription>
                            We need your microphone to record your voice
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4">
                        <p className="text-sm text-muted-foreground">
                            Find a quiet space and speak at a comfortable volume. Recordings are
                            analyzed and discarded by default.
                        </p>
                        {micError && (
                            <p role="alert" aria-live="polite" className="text-sm text-destructive">
                                {micError}
                            </p>
                        )}
                        <Button onClick={handleAllowMicrophone}>Allow microphone</Button>
                    </CardContent>
                </Card>
            </div>
        );
    }

    // Phase: config — two-step stimulus selection (kind → stimulus) from the
    // allowed set (issue #72/#73) plus the raw-audio opt-in.
    if (sessionPhase === 'config') {
        if (stimuliQuery.isLoading || goalsQuery.isLoading) {
            return (
                <div className="flex min-h-svh items-center justify-center p-4 text-muted-foreground">
                    Loading…
                </div>
            );
        }
        if (goalsQuery.isError || (goalsQuery.data?.length ?? 0) === 0) {
            return (
                <div className="flex min-h-svh items-center justify-center p-4 text-destructive">
                    Couldn't load your goals. Please try again.
                </div>
            );
        }
        if (stimuliQuery.isError || allowedStimuliList.length === 0) {
            return (
                <div className="flex min-h-svh items-center justify-center p-4 text-destructive">
                    Couldn't load the practice prompts. Please try again.
                </div>
            );
        }
        return (
            <div className="flex min-h-svh items-center justify-center p-4">
                <Card className="w-full max-w-md">
                    <CardHeader>
                        <CardTitle>Set up your session</CardTitle>
                        <CardDescription>Choose what you'll record</CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4">
                        <div className="flex flex-col gap-2">
                            <p className="text-sm font-medium">1. Choose a type</p>
                            <div className="flex flex-wrap gap-2">
                                {kinds.map((kind) => (
                                    <Button
                                        key={kind}
                                        variant={selectedKind === kind ? 'default' : 'outline'}
                                        onClick={() => {
                                            setSelectedKind(kind);
                                            // Switching kinds clears the stimulus selection.
                                            setSelectedStimulus(null);
                                        }}
                                    >
                                        {KIND_LABELS[kind] ?? kind}
                                    </Button>
                                ))}
                            </div>
                        </div>

                        {selectedKind !== null && (
                            <div className="flex flex-col gap-2">
                                <p className="text-sm font-medium">2. Choose a prompt</p>
                                <div className="flex flex-col gap-2">
                                    {kindStimuli.map((stimulus) => (
                                        <StimulusCard
                                            key={stimulus.id}
                                            stimulus={stimulus}
                                            selected={selectedStimulus?.id === stimulus.id}
                                            onSelect={() => setSelectedStimulus(stimulus)}
                                        />
                                    ))}
                                </div>
                            </div>
                        )}

                        <label className="flex items-center gap-2 text-sm">
                            <input
                                type="checkbox"
                                checked={keepRecordings}
                                onChange={(event) => setKeepRecordings(event.target.checked)}
                            />
                            Keep a copy of my recordings
                        </label>
                        {flowError && (
                            <p role="alert" aria-live="polite" className="text-sm text-destructive">
                                {flowError}
                            </p>
                        )}
                        <Button
                            onClick={handleStartSession}
                            disabled={isStartingSession || selectedStimulus === null}
                        >
                            {isStartingSession ? 'Starting…' : 'Start session'}
                        </Button>
                    </CardContent>
                </Card>
            </div>
        );
    }

    // Phase: trials — record the selected stimulus TRIAL_COUNT times; each
    // trial goes idle → recording → review (upload / re-record).
    if (sessionPhase === 'trials') {
        if (stimuliQuery.isLoading || goalsQuery.isLoading) {
            return (
                <div className="flex min-h-svh items-center justify-center p-4 text-muted-foreground">
                    Loading…
                </div>
            );
        }
        if (goalsQuery.isError || (goalsQuery.data?.length ?? 0) === 0) {
            return (
                <div className="flex min-h-svh items-center justify-center p-4 text-destructive">
                    Couldn't load your goals. Please try again.
                </div>
            );
        }
        if (stimuliQuery.isError || selectedStimulus === null) {
            return (
                <div className="flex min-h-svh items-center justify-center p-4 text-destructive">
                    Couldn't load the practice prompts. Please try again.
                </div>
            );
        }
        return (
            <div className="flex min-h-svh items-center justify-center p-4">
                <Card className="w-full max-w-md">
                    <CardHeader>
                        <CardTitle>
                            Trial {trialIndex + 1} of {TRIAL_COUNT}
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4">
                        <StimulusPrompt stimulus={selectedStimulus} />
                        {flowError && (
                            <p role="alert" aria-live="polite" className="text-sm text-destructive">
                                {flowError}
                            </p>
                        )}

                        {trialPhase === 'recording' ? (
                            <>
                                <LevelMeter level={level} />
                                <Button onClick={handleStopRecording} variant="destructive">
                                    Stop recording
                                </Button>
                            </>
                        ) : trialPhase === 'review' && pendingRecording !== null ? (
                            <RecordingReview
                                objectUrl={pendingRecording.url}
                                isUploading={isUploading}
                                flowError={flowError}
                                onReRecord={handleReRecord}
                                onUse={handleUploadFromReview}
                            />
                        ) : (
                            // The default state (trialPhase === 'idle')
                            <Button onClick={handleStartRecording}>Start recording</Button>
                        )}
                    </CardContent>
                </Card>
            </div>
        );
    }

    // Phase: rating — capture the user's comfort self-rating (1–7 Likert).
    if (sessionPhase === 'rating') {
        return <SelfRating onSubmit={handleRatingSubmit} isSubmitting={isRatingSubmitting} />;
    }

    // Phase: analyzing — the backend measures the uploads; show a spinner.
    if (sessionPhase === 'analyzing') {
        return (
            <div className="flex min-h-svh items-center justify-center p-4 text-center">
                <div>
                    <h1 className="text-2xl font-semibold">Analyzing…</h1>
                    <p className="mt-2 text-muted-foreground">Analyzing your recording…</p>
                </div>
            </div>
        );
    }

    // Phase: done — session complete; link to the report or the dashboard.
    return (
        <div className="flex min-h-svh flex-col items-center justify-center gap-6 p-4 text-center">
            <div>
                <h1 className="text-2xl font-semibold">Session complete</h1>
                <p className="mt-2 text-muted-foreground">Your measurements are ready to review.</p>
            </div>
            <div className="flex gap-3">
                {sessionId !== null && (
                    <Button asChild>
                        <Link to={`/sessions/${sessionId}/report`}>View report</Link>
                    </Button>
                )}
                <Button asChild variant="outline">
                    <Link to="/dashboard">Go to dashboard</Link>
                </Button>
            </div>
        </div>
    );
}
