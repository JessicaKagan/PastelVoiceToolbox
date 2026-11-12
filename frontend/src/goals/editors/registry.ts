// Goal-component editor registry (issue #9 refactor).
//
// Adding a goal type is one editor file plus one entry here — no if/else
// chain in the screen. Kept out of index.tsx so the index file only exports
// the ComponentEditor component (react-refresh fast refresh).

import type { ComponentType } from 'react';

import { F0ComponentEditor } from './F0ComponentEditor';
import { ResonanceComponentEditor } from './ResonanceComponentEditor';
import { ZoneComponentEditor } from './ZoneComponentEditor';
import type { EditorProps } from './useComponentEditor';

export const COMPONENT_EDITORS: Record<string, ComponentType<EditorProps>> = {
    f0_target: F0ComponentEditor,
    resonance_trend: ResonanceComponentEditor,
    zone_target: ZoneComponentEditor,
};
