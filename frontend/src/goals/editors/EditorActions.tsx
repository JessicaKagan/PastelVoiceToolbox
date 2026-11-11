// Shared Save/Remove buttons for the goal-component editors (issue #9 refactor).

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
