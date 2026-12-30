// Shared Save/Remove buttons for the goal-component editors (issue #9 refactor).
//
// DESIGN NOTES
// ------------
// - The actions row reused by every per-type component editor: a submit "Save"
//   button (disabled while saving) and a "Remove" button. It is a fragment
//   (not a wrapper) so the buttons slot into each editor's flex row layout
//   directly, keeping the row's gap/spacing consistent.

import { Button } from '../../components/ui/button';

interface EditorActionsProps {
    isSaving: boolean;
    onRemove: () => void;
}

export function EditorActions({ isSaving, onRemove }: EditorActionsProps) {
    return (
        <>
            <Button type="submit" size="sm" disabled={isSaving}>
                Save
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={onRemove}>
                Remove
            </Button>
        </>
    );
}
