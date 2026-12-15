// Shared weight input for the goal-component editors (issue #9 refactor).

import type { FieldValues, Path, UseFormRegister } from 'react-hook-form';

import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Toggletip } from '../../components/ui/toggletip';

// TODO(owner): replace with final tooltip copy. Key points to convey
// (plans/issue-82-toggletip.md §3.3): weight is a 0–10 number; how much this
// component matters relative to the goal's other components when overall
// progress is computed; higher = counts more; default 1.
const WEIGHT_HELP =
    'TODO(owner): explain what a component weight means (0–10, relative importance in the goal score).';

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
