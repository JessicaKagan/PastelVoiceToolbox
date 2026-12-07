// Stimuli API (M3 ticket §4.1).
//
// DESIGN NOTES
// ------------
// - Stimulus IDs depend on DB seeding order — never hardcode them. The
//   session flow finds stimuli by kind + prompt text instead.
// - `listStimuli(version)` filters to one stimulus set version (issue #71).
//   The session flow requests the current set (V2, issue #72) so the new
//   stimuli are selectable.

import { api } from './client';

export interface Stimulus {
    id: number;
    kind: string;
    prompt_text: string;
    // Content to read for sentence/passage stimuli; null for vowels.
    text: string | null;
    version: number;
    // Features this stimulus produces (issue #73) — the coupling contract the
    // frontend compares against a goal component's required features.
    features: string[];
}

export function listStimuli(version?: number): Promise<Stimulus[]> {
    const query = version === undefined ? '' : `?version=${version}`;
    return api.get<Stimulus[]>(`/stimuli${query}`);
}
