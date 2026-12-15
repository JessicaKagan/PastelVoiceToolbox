// Resonance direction component editor (moved from GoalManagementScreen,
// issue #9 refactor). Unchanged behavior: direction select + weight.

import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { Label } from '../../components/ui/label';
import { Toggletip } from '../../components/ui/toggletip';
import { EditorActions } from './EditorActions';
import { useComponentEditor } from './useComponentEditor';
import type { EditorProps } from './useComponentEditor';
import { WeightField } from './WeightField';

const RESONANCE_HELP =
    `Resonance is responsible for your voice sounding different than that of another person's, even if both of you speak or sing the same pitch. When you're training resonance, we measure the second formant (F2), which rises if your voice gets brighter, and falls if your voice gets darker.`;

const resonanceSchema = z.object({
    direction: z.enum(['brighter', 'darker']),
    weight: z.coerce.number().min(0, 'Weight ≥ 0').max(10, 'Weight ≤ 10'),
});

export function ResonanceComponentEditor({ component, onSave, onRemove, isSaving }: EditorProps) {
    const direction = (component.config.direction as 'brighter' | 'darker' | undefined) ?? 'brighter';
    const { form, submit } = useComponentEditor({
        resolver: zodResolver(resonanceSchema),
        defaultValues: { direction, weight: component.weight },
        buildConfig: (values) => ({ direction: values.direction }),
        goalType: 'resonance_trend',
        onSave,
    });
    const { register, formState } = form;

    return (
        <form onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-3" noValidate>
            <p className="text-sm font-medium">Resonance direction (resonance_trend)</p>
            <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-1">
                        <Label htmlFor={`direction-${component.id}`}>Direction</Label>
                        <Toggletip
                            label="What does resonance direction mean?"
                            content={RESONANCE_HELP}
                        />
                    </div>
                    <select
                        id={`direction-${component.id}`}
                        className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                        {...register('direction')}
                    >
                        <option value="brighter">Brighter (F2 up)</option>
                        <option value="darker">Darker (F2 down)</option>
                    </select>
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
