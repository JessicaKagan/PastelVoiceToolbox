// Shared goal-component editor wiring (issue #9 refactor).
//
// DESIGN NOTES
// ------------
// - Each component editor repeats the same lifecycle: React Hook Form setup,
//   submit -> PATCH payload mapping, and a goal_type/config/weight shape. This
//   hook is that lifecycle in one place — the Angular equivalent of a form
//   factory (FormBuilder + a submit helper). Each editor supplies its own
//   zodResolver (its concrete schema), defaults, and config builder; the hook
//   infers TInput/TOutput from the resolver.
// - `weight` is part of every editor schema, so the hook extracts it from the
//   validated values when building the PATCH payload.

import { useForm } from 'react-hook-form';
import type { DefaultValues, FieldValues, Resolver, UseFormReturn } from 'react-hook-form';

import type { GoalComponent, UpdateGoalComponentInput } from '../../api/goals';

export interface EditorProps {
    component: GoalComponent;
    onSave: (input: UpdateGoalComponentInput) => void;
    onRemove: () => void;
    isSaving: boolean;
}

interface UseComponentEditorOptions<
    TInput extends FieldValues,
    TOutput extends FieldValues & { weight: number },
> {
    resolver: Resolver<TInput, unknown, TOutput>;
    defaultValues: DefaultValues<TInput>;
    // Build the component config from the validated form values.
    buildConfig: (values: TOutput) => Record<string, unknown>;
    goalType: string;
    onSave: (input: UpdateGoalComponentInput) => void;
}

export function useComponentEditor<
    TInput extends FieldValues,
    TOutput extends FieldValues & { weight: number },
>({
    resolver,
    defaultValues,
    buildConfig,
    goalType,
    onSave,
}: UseComponentEditorOptions<TInput, TOutput>): {
    form: UseFormReturn<TInput, unknown, TOutput>;
    submit: (values: TOutput) => void;
} {
    const form = useForm<TInput, unknown, TOutput>({
        resolver,
        defaultValues,
    });

    const submit = (values: TOutput) =>
        onSave({
            goal_type: goalType,
            config: buildConfig(values),
            weight: values.weight,
        });

    return { form, submit };
}
