// Zone target component editor (issue #9): edits the target_zone range + weight
// and preserves the component's feature_id (what the zone scores). F2 (Hz) and
// variability (F0 SD) need wider bounds than the F0 editor's 50–400 Hz schema,
// so this editor has its own.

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
// (plans/issue-82-toggletip.md §3.3): a zone defines a target range for one
// feature (pitch, resonance, or pitch variability) to converge into; used for
// androgynous-voice goals to reach a perceptual middle rather than
// maximize/minimize; Zone min/max = that range.
const ZONE_HELP =
    'TODO(owner): explain what a zone target is (a range for one feature to converge into, e.g. for androgynous voice goals).';

const zoneSchema = z
    .object({
        zoneMin: z.coerce.number().min(0, 'Min ≥ 0').max(5000, 'Min ≤ 5000'),
        zoneMax: z.coerce.number().min(0, 'Max ≥ 0').max(5000, 'Max ≤ 5000'),
        weight: z.coerce.number().min(0, 'Weight ≥ 0').max(10, 'Weight ≤ 10'),
    })
    .refine((values) => values.zoneMin < values.zoneMax, {
        message: 'Min must be below max',
        path: ['zoneMax'],
    });

// Plain-language labels for the features a zone_target component can target,
// matching the wizard's androgyny direction (issue #9).
const ZONE_FEATURE_LABELS: Record<string, string> = {
    f0_mean_sustained: 'Pitch (F0)',
    f2_a: 'Resonance (F2)',
    f0_sd_speech: 'Pitch variability',
};

const DEFAULT_ZONE = [150, 190] as const;

export function ZoneComponentEditor({ component, onSave, onRemove, isSaving }: EditorProps) {
    const zone = (component.config.target_zone as [number, number] | undefined) ?? DEFAULT_ZONE;
    const featureId = (component.config.feature_id as string | undefined) ?? 'f0_mean_sustained';
    const { form, submit } = useComponentEditor({
        resolver: zodResolver(zoneSchema),
        defaultValues: { zoneMin: zone[0], zoneMax: zone[1], weight: component.weight },
        buildConfig: (values) => ({
            // The feature defines what the zone scores; the editor doesn't
            // change it, only the range and weight.
            feature_id: featureId,
            target_zone: [values.zoneMin, values.zoneMax],
        }),
        goalType: 'zone_target',
        onSave,
    });
    const { register, formState } = form;

    return (
        <form onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-3" noValidate>
            <p className="text-sm font-medium">
                Zone target (zone_target · {ZONE_FEATURE_LABELS[featureId] ?? featureId})
            </p>
            <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-1">
                        <Label htmlFor={`zoneMin-${component.id}`}>Zone min</Label>
                        <Toggletip label="What does Zone min mean?" content={ZONE_HELP} />
                    </div>
                    <Input
                        id={`zoneMin-${component.id}`}
                        type="number"
                        className="w-24"
                        {...register('zoneMin')}
                    />
                    {formState.errors.zoneMin && (
                        <p className="text-xs text-destructive">
                            {formState.errors.zoneMin.message}
                        </p>
                    )}
                </div>
                <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-1">
                        <Label htmlFor={`zoneMax-${component.id}`}>Zone max</Label>
                        <Toggletip label="What does Zone max mean?" content={ZONE_HELP} />
                    </div>
                    <Input
                        id={`zoneMax-${component.id}`}
                        type="number"
                        className="w-24"
                        {...register('zoneMax')}
                    />
                    {formState.errors.zoneMax && (
                        <p className="text-xs text-destructive">
                            {formState.errors.zoneMax.message}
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
