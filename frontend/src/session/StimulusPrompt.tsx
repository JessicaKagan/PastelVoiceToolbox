// Stimulus prompt registry (issue #44, folded into #72).
//
// DESIGN NOTES
// ------------
// - A kind→component registry: the trial phase renders the selected stimulus's
//   prompt (and text as appropriate) through this component instead of
//   hardcoding /a/ copy. This is the seam for future kinds (e.g. the optional
//   /m/+vowel from #66).
// - Vowels: the prompt *is* the instruction ("Sustain /a/"), so only the prompt
//   is rendered. Sentences/passages: the prompt is the instruction ("Read the
//   following sentence.") and the text is the content to read.
// - "Stimulus" is code-facing (plans/issue-72-session-stimulus-selection.md
//   §3); the prompt/text fields are already written in friendly, user-facing
//   terms.

import type { Stimulus } from '../api/stimuli';

export function StimulusPrompt({ stimulus }: { stimulus: Stimulus }) {
    if (stimulus.kind === 'vowel') {
        return <p className="text-base font-medium">{stimulus.prompt_text}</p>;
    }
    return (
        <div className="flex flex-col gap-2">
            <p className="text-base font-medium">{stimulus.prompt_text}</p>
            {stimulus.text !== null && (
                <p className="text-sm text-muted-foreground">{stimulus.text}</p>
            )}
        </div>
    );
}
