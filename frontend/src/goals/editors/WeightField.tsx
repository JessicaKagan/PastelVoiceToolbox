// Shared weight input for the goal-component editors (issue #9 refactor).
//
// DESIGN NOTES
// ------------
// - A single weight field reused by every per-type component editor so the
//   weight UI (label, toggletip, number input, error) lives in one place.
// - Generic over the editor's RHF form (T extends FieldValues) and takes only
//   the loosely-typed error object ({ message? }) so each editor can pass its
//   own form state without coupling this component to a specific schema
//   (handles RHF's Merge variant shapes).

import type { FieldValues, Path, UseFormRegister } from 'react-hook-form';

import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Toggletip } from '../../components/ui/toggletip';
import { WEIGHT_HELP } from '../../lib/toggletipContent';

interface WeightFieldProps<T extends FieldValues> {
    id: string;
    register: UseFormRegister<T>;
    // Only the message is rendered; typing this loosely keeps the shared
    // component agnostic to each editor's RHF error shape (Merge variants).
    error: { message?: string } | undefined;
}

export function WeightField<T extends FieldValues>({ id, register, error }: WeightFieldProps<T>) {
    return (
        <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1">
                <Label htmlFor={id}>Weight</Label>
                <Toggletip label="What does Weight mean?" content={WEIGHT_HELP} />
            </div>
            <Input
                id={id}
                type="number"
                step="0.1"
                className="w-24"
                {...register('weight' as Path<T>)}
            />
            {error && <p className="text-xs text-destructive">{error.message}</p>}
        </div>
    );
}
