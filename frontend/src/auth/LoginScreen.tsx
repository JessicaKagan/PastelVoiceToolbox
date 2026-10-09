// Login screen (M3 ticket §7.2).
//
// DESIGN NOTES
// ------------
// - React Hook Form + Zod: the schema is the single source of truth for
//   validation. The same schema shape could later validate API responses,
//   keeping client and server contracts in sync.
// - The screen calls `useAuth().login`, which owns the API call + localStorage
//   write + state update together (see AuthContext). The screen only handles
//   the form and the error surface.
// - Errors surface the backend's `detail` field (e.g. "Invalid credentials")
//   via ApiError, so the user sees a meaningful message rather than a raw
//   status code.
// - `isSubmitting` from RHF disables the button while the request is in
//   flight, preventing double-submits.

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';

import { ApiError } from '../api/client';
import { useAuth } from './AuthContext';
import { Button } from '../components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';

const loginSchema = z.object({
    email: z.string().email('Enter a valid email address'),
    password: z.string().min(1, 'Password is required'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginScreen() {
    const { login } = useAuth();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    // Set by AuthContext when a 401 expires the session (M4 ticket §5.5).
    const sessionExpired = searchParams.get('expired') === '1';
    const [formError, setFormError] = useState<string | null>(null);

    const {
        register,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<LoginFormValues>({
        resolver: zodResolver(loginSchema),
        defaultValues: { email: '', password: '' },
    });

    const onSubmit = async (values: LoginFormValues) => {
        setFormError(null);
        try {
            await login(values.email, values.password);
            navigate('/');
        } catch (error) {
            setFormError(
                error instanceof ApiError
                    ? error.message
                    : 'Something went wrong. Please try again.',
            );
        }
    };

    return (
        <div className="flex min-h-svh items-center justify-center p-4">
            <Card className="w-full max-w-sm">
                <CardHeader>
                    <CardTitle>Welcome back</CardTitle>
                    <CardDescription>Log in to continue your voice practice</CardDescription>
                </CardHeader>
                <CardContent>
                    <form
                        onSubmit={handleSubmit(onSubmit)}
                        className="flex flex-col gap-4"
                        noValidate
                    >
                        {sessionExpired && (
                            <p
                                role="alert"
                                aria-live="polite"
                                className="text-sm text-destructive"
                            >
                                Your session expired. Please log in again.
                            </p>
                        )}

                        <div className="flex flex-col gap-2">
                            <Label htmlFor="email">Email</Label>
                            <Input
                                id="email"
                                type="email"
                                autoComplete="email"
                                placeholder="you@example.com"
                                aria-invalid={errors.email ? true : undefined}
                                {...register('email')}
                            />
                            {errors.email && (
                                <p className="text-sm text-destructive">{errors.email.message}</p>
                            )}
                        </div>

                        <div className="flex flex-col gap-2">
                            <Label htmlFor="password">Password</Label>
                            <Input
                                id="password"
                                type="password"
                                autoComplete="current-password"
                                aria-invalid={errors.password ? true : undefined}
                                {...register('password')}
                            />
                            {errors.password && (
                                <p className="text-sm text-destructive">
                                    {errors.password.message}
                                </p>
                            )}
                        </div>

                        {formError && (
                            <p role="alert" aria-live="polite" className="text-sm text-destructive">
                                {formError}
                            </p>
                        )}

                        <Button type="submit" disabled={isSubmitting} className="w-full">
                            {isSubmitting ? 'Logging in…' : 'Log in'}
                        </Button>
                    </form>
                </CardContent>
                <CardFooter className="justify-center">
                    <p className="text-sm text-muted-foreground">
                        New here?{' '}
                        <Link
                            to="/register"
                            className="text-primary underline-offset-4 hover:underline"
                        >
                            Create an account
                        </Link>
                    </p>
                </CardFooter>
            </Card>
        </div>
    );
}
