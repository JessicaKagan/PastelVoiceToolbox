// Consent screen (M3 ticket §7.3, spec §9).
//
// DESIGN NOTES
// ------------
// - Layered-notice pattern (M3 §12): this is the high-level privacy summary
//   shown at onboarding. Specific consents appear contextually later — mic
//   permission before recording, raw-audio opt-in at session time (M5).
// - The accept call is idempotent server-side (re-accepting refreshes the
//   timestamp), so the button can be pressed once and the flow moves on.
// - `onAccepted` receives the updated profile so the parent can update the
//   TanStack Query cache synchronously — no refetch flicker between screens.

import { useState } from 'react';

import { ApiError } from '../api/client';
import { acceptConsent } from '../api/users';
import type { UserProfile } from '../api/users';
import { Button } from '../components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from '../components/ui/card';

interface ConsentScreenProps {
    onAccepted: (profile: UserProfile) => void;
}

export function ConsentScreen({ onAccepted }: ConsentScreenProps) {
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleAccept = async () => {
        setIsSubmitting(true);
        setError(null);
        try {
            const profile = await acceptConsent();
            onAccepted(profile);
        } catch (err) {
            setError(
                err instanceof ApiError ? err.message : 'Something went wrong. Please try again.',
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="flex min-h-svh items-center justify-center p-4">
            <Card className="w-full max-w-lg">
                <CardHeader>
                    <CardTitle>Your voice data is private</CardTitle>
                    <CardDescription>
                        A quick summary of how we handle your voice data
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="flex flex-col gap-4 text-sm">
                        <section className="flex flex-col gap-1">
                            <h2 className="font-medium">What we store</h2>
                            <ul className="list-disc pl-5 text-muted-foreground">
                                <li>
                                    Acoustic measurements (like pitch and resonance) — these are the
                                    product and are always stored.
                                </li>
                                <li>
                                    Your raw recordings are analyzed and then discarded by default.
                                    Keeping raw audio is an opt-in you'll control later.
                                </li>
                            </ul>
                        </section>
                        <section className="flex flex-col gap-1">
                            <h2 className="font-medium">What we don't do</h2>
                            <ul className="list-disc pl-5 text-muted-foreground">
                                <li>We don't share your data with third parties.</li>
                                <li>
                                    We run our own login system — no third-party identity providers.
                                </li>
                            </ul>
                        </section>
                        <section className="flex flex-col gap-1">
                            <h2 className="font-medium">Your control</h2>
                            <ul className="list-disc pl-5 text-muted-foreground">
                                <li>You can delete recordings at any time.</li>
                                <li>Deleting your account removes everything, including audio.</li>
                            </ul>
                        </section>
                        {error && (
                            <p role="alert" aria-live="polite" className="text-sm text-destructive">
                                {error}
                            </p>
                        )}
                    </div>
                </CardContent>
                <CardFooter>
                    <Button onClick={handleAccept} disabled={isSubmitting} className="w-full">
                        {isSubmitting ? 'Saving…' : 'I understand — continue'}
                    </Button>
                </CardFooter>
            </Card>
        </div>
    );
}
