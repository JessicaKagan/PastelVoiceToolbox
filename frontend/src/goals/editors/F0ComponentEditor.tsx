// F0 target component editor (moved from GoalManagementScreen, issue #9
// refactor). Unchanged behavior: min/max range + weight, direction preserved.

import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Toggletip } from '../../components/ui/toggletip';
import { EditorActions } from './EditorActions';
import { useComponentEditor } from './useComponentEditor';
import type { EditorProps } from './useComponentEditor';
import { WeightField } from './WeightField';

// TODO(owner): replace with final tooltip copy. Key points to convey
// (plans/issue-82-toggletip.md §3.3): F0 = fundamental frequency, perceived
// as pitch, in Hz; Min/Max define the target pitch range; higher Hz = higher
// pitch, lower Hz = lower pitch; the range is a placeholder, not clinically
// validated, adjust to your voice.
const F0_HELP =
    'TODO(owner): explain what F0 / the pitch target range means (Hz, higher = higher pitch, placeholder range).';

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
                            content={F0_HELP}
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
                            content={F0_HELP}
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
