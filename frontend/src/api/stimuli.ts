// Stimuli API (M3 ticket §4.1).
//
// DESIGN NOTES
// ------------
// - Stimulus IDs depend on DB seeding order — never hardcode them. The
//   session flow finds the /a/ stimulus by kind + prompt text instead.

import { api } from './client';

export interface Stimulus {
    id: number;
    kind: string;
    prompt_text: string;
    version: number;
}

export function listStimuli(): Promise<Stimulus[]> {
    return api.get<Stimulus[]>('/stimuli');
}
