// Shared weight input for the goal-component editors (issue #9 refactor).

import type { FieldValues, Path, UseFormRegister } from 'react-hook-form';

import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';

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
            <Label htmlFor={id}>Weight</Label>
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
