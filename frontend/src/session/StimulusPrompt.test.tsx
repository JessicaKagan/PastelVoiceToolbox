// StimulusPrompt tests (issue #44, folded into #72): the kind→component
// registry renders the prompt only for vowels and prompt + text for
// sentences/passages.

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { Stimulus } from '../api/stimuli';
import { StimulusPrompt } from './StimulusPrompt';

const VOWEL: Stimulus = {
    id: 1,
    kind: 'vowel',
    prompt_text: 'Sustain /a/',
    text: null,
    version: 2,
    features: [],
};

const SENTENCE: Stimulus = {
    id: 2,
    kind: 'sentence',
    prompt_text: 'Read the following sentence.',
    text: 'The blue spot is on the key again.',
    version: 2,
    features: [],
};

const PASSAGE: Stimulus = {
    id: 3,
    kind: 'passage',
    prompt_text: 'Read the following passage.',
    text: 'When the sunlight strikes raindrops in the air, they act like a prism and form a rainbow.',
    version: 2,
    features: [],
};

describe('StimulusPrompt', () => {
    it('renders the prompt only for a vowel', () => {
        render(<StimulusPrompt stimulus={VOWEL} />);

        expect(screen.getByText('Sustain /a/')).toBeInTheDocument();
        expect(screen.queryByText(/the blue spot/i)).not.toBeInTheDocument();
    });

    it('renders the prompt and text for a sentence', () => {
        render(<StimulusPrompt stimulus={SENTENCE} />);

        expect(screen.getByText('Read the following sentence.')).toBeInTheDocument();
        expect(screen.getByText('The blue spot is on the key again.')).toBeInTheDocument();
    });

    it('renders the prompt and text for a passage', () => {
        render(<StimulusPrompt stimulus={PASSAGE} />);

        expect(screen.getByText('Read the following passage.')).toBeInTheDocument();
        expect(
            screen.getByText(/they act like a prism and form a rainbow/i),
        ).toBeInTheDocument();
    });
});
