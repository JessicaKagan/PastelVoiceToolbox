// Stimuli API (M3 ticket §4.1).
//
// DESIGN NOTES
// ------------
// - Stimulus IDs depend on DB seeding order — never hardcode them. The
//   session flow finds the /a/ stimulus by kind + prompt text instead.
// - `listStimuli(version)` filters to one stimulus set version (issue #71).
//   The session flow explicitly requests V1 during dev so a newly seeded set
//   doesn't leak into the flow; the new-stimuli UX is #66 work.

import { api } from './client';

export interface Stimulus {
    id: number;
    kind: string;
    prompt_text: string;
    // Content to read for sentence/passage stimuli; null for vowels.
    text: string | null;
    version: number;
}

export function listStimuli(version?: number): Promise<Stimulus[]> {
    const query = version === undefined ? '' : `?version=${version}`;
    return api.get<Stimulus[]>(`/stimuli${query}`);
}
