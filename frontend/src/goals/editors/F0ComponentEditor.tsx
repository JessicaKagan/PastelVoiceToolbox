// F0 target component editor (moved from GoalManagementScreen, issue #9
// refactor). Unchanged behavior: min/max range + weight, direction preserved.
//
// DESIGN NOTES
// ------------
// - Edits a goal's `f0_target` component config: the target F0 range (min/max,
//   Hz) and its weight. Validation bounds (50–400 Hz, min < max) mirror the
//   wizard's f0Schema.
// - The goal's `direction` is read-only here but preserved on save (issue #48):
//   editing a lower-pitch goal must not drop the direction metadata. Existing
//   goals without the field default to "raise".

import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Toggletip } from '../../components/ui/toggletip';
import { F0_PITCH_HELP } from '../../lib/toggletipContent';
import { EditorActions } from './EditorActions';
import { useComponentEditor } from './useComponentEditor';
import type { EditorProps } from './useComponentEditor';
import { WeightField } from './WeightField';

const f0Schema = z
    .object({
        f0Min: z.coerce.number().min(50, 'Min ≥ 50 Hz').max(400, 'Min ≤ 400 Hz'),
        f0Max: z.coerce.number().min(50, 'Max ≥ 50 Hz').max(400, 'Max ≤ 400 Hz'),
        weight: z.coerce.number().min(0, 'Weight ≥ 0').max(10, 'Weight ≤ 10'),
    })
    .refine((values) => values.f0Min < values.f0Max, {
        message: 'Min must be below max',
        path: ['f0Max'],
    });

export function F0ComponentEditor({ component, onSave, onRemove, isSaving }: EditorProps) {
    const range = (component.config.target_f0_range as [number, number] | undefined) ?? [180, 220];
    const { form, submit } = useComponentEditor({
        resolver: zodResolver(f0Schema),
        defaultValues: { f0Min: range[0], f0Max: range[1], weight: component.weight },
        buildConfig: (values) => ({
            target_f0_range: [values.f0Min, values.f0Max],
            // Preserve the goal's direction on save (issue #48) so editing
            // a lower-pitch goal doesn't drop the metadata. Existing goals
            // without the field default to "raise".
            direction: (component.config.direction as 'raise' | 'lower' | undefined) ?? 'raise',
        }),
        goalType: 'f0_target',
        onSave,
    });
    const { register, formState } = form;

    return (
        <form onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-3" noValidate>
            <p className="text-sm font-medium">Pitch target (f0_target)</p>
            <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-1">
                        <Label htmlFor={`f0Min-${component.id}`}>Min (Hz)</Label>
                        <Toggletip
                            label="What does the minimum pitch (Hz) mean?"
                            content={F0_PITCH_HELP}
                        />
                    </div>
                    <Input
                        id={`f0Min-${component.id}`}
                        type="number"
                        className="w-24"
                        {...register('f0Min')}
                    />
                    {formState.errors.f0Min && (
                        <p className="text-xs text-destructive">
                            {formState.errors.f0Min.message}
                        </p>
                    )}
                </div>
                <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-1">
                        <Label htmlFor={`f0Max-${component.id}`}>Max (Hz)</Label>
                        <Toggletip
                            label="What does the maximum pitch (Hz) mean?"
                            content={F0_PITCH_HELP}
                        />
                    </div>
                    <Input
                        id={`f0Max-${component.id}`}
                        type="number"
                        className="w-24"
                        {...register('f0Max')}
                    />
                    {formState.errors.f0Max && (
                        <p className="text-xs text-destructive">
                            {formState.errors.f0Max.message}
                        </p>
                    )}
                </div>
                <WeightField
                    id={`weight-${component.id}`}
                    register={register}
                    error={formState.errors.weight}
                />
                <EditorActions isSaving={isSaving} onRemove={onRemove} />
            </div>
        </form>
    );
}
