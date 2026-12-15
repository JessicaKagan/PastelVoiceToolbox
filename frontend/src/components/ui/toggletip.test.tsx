// Toggletip tests (issue #82): the trigger is an icon button with an
// accessible name; the content opens/closes via mouse, keyboard, and Escape,
// and closes on outside-click.

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { Toggletip } from './toggletip';

const CONTENT = 'Weight sets how much this component matters.';

function renderToggletip() {
    render(
        <div>
            <Toggletip label="What does Weight mean?" content={CONTENT} />
            <button type="button">Outside</button>
        </div>,
    );
}

describe('Toggletip', () => {
    it('renders an icon trigger with the accessible name', () => {
        renderToggletip();

        expect(
            screen.getByRole('button', { name: 'What does Weight mean?' }),
        ).toBeInTheDocument();
    });

    it('keeps the content hidden until the trigger is clicked', () => {
        renderToggletip();

        expect(screen.queryByText(CONTENT)).not.toBeInTheDocument();
    });

    it('opens on trigger click and closes on a second click', async () => {
        const user = userEvent.setup();
        renderToggletip();

        const trigger = screen.getByRole('button', { name: 'What does Weight mean?' });
        await user.click(trigger);
        expect(screen.getByText(CONTENT)).toBeInTheDocument();

        await user.click(trigger);
        expect(screen.queryByText(CONTENT)).not.toBeInTheDocument();
    });

    it('opens with the keyboard (Enter) and closes with Escape', async () => {
        const user = userEvent.setup();
        renderToggletip();

        const trigger = screen.getByRole('button', { name: 'What does Weight mean?' });
        trigger.focus();
        await user.keyboard('{Enter}');
        expect(screen.getByText(CONTENT)).toBeInTheDocument();

        await user.keyboard('{Escape}');
        expect(screen.queryByText(CONTENT)).not.toBeInTheDocument();
    });

    it('closes on outside-click', async () => {
        const user = userEvent.setup();
        renderToggletip();

        await user.click(screen.getByRole('button', { name: 'What does Weight mean?' }));
        expect(screen.getByText(CONTENT)).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Outside' }));
        expect(screen.queryByText(CONTENT)).not.toBeInTheDocument();
    });
});
