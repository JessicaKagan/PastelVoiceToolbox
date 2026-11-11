// Goal-component editor dispatch (issue #9 refactor).
//
// The screen renders the editor registered for a component's goal_type,
// selected at runtime from the registry map (the Angular `*ngComponentOutlet`
// keyed-component pattern), or an unsupported-type message.

import { COMPONENT_EDITORS } from './registry';
import type { EditorProps } from './useComponentEditor';

export function ComponentEditor(props: EditorProps) {
    const Editor = COMPONENT_EDITORS[props.component.goal_type];
    if (!Editor) {
        return (
            <p className="text-sm text-muted-foreground">
                Unsupported component type: {props.component.goal_type}
            </p>
        );
    }
    return <Editor {...props} />;
}
