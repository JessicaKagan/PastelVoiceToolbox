// Self-rating (M3 ticket §9, §12).
//
// DESIGN NOTES
// ------------
// - Likert 1–7 with comfort anchors (1 = very uncomfortable ↔ 7 = very
//   comfortable), matching "how does your voice feel today?". Goal-alignment
//   anchors are a noted future expansion (M3 §12) for users later in the
//   process with a clearer sense of their target.

import { useState } from 'react';
import { cn } from 'cn';

import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';

const RATING_COUNT = 7;
const LOW_ANCHOR = 'Very uncomfortable';
const HIGH_ANCHOR = 'Very comfortable';

interface SelfRatingProps {
    onSubmit: (rating: number) => void;
    isSubmitting: boolean;
}

export function SelfRating({ onSubmit, isSubmitting }: SelfRatingProps) {
    const [rating, setRating] = useState<number | null>(null);

    return (
        <div className="flex min-h-svh items-center justify-center p-4">
            <Card className="w-full max-w-lg">
                <CardHeader>
                    <CardTitle>How does your voice feel today?</CardTitle>
                    <CardDescription>Rate your comfort with your voice right now</CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="flex flex-col gap-4">
                        {/* The 1–7 Likert scale is an ordered list of options. */}
                        <ol className="flex justify-between gap-1">
                            {Array.from({ length: RATING_COUNT }, (_, index) => index + 1).map(
                                (value) => (
                                    <li key={value}>
                                        <button
                                            type="button"
                                            onClick={() => setRating(value)}
                                            aria-pressed={rating === value}
                                            aria-label={`${value} of ${RATING_COUNT}`}
                                            className={cn(
                                                'h-10 w-10 rounded-full border text-sm font-medium transition-colors',
                                                rating === value
                                                    ? 'border-primary bg-primary text-primary-foreground'
                                                    : 'border-border hover:bg-muted',
                                            )}
                                        >
                                            {value}
                                        </button>
                                    </li>
                                ),
                            )}
                        </ol>
                        <div className="flex justify-between text-xs text-muted-foreground">
                            <span>{LOW_ANCHOR}</span>
                            <span>{HIGH_ANCHOR}</span>
                        </div>
                        <Button
                            onClick={() => rating !== null && onSubmit(rating)}
                            disabled={rating === null || isSubmitting}
                            className="w-full"
                        >
                            {isSubmitting ? 'Saving…' : 'Continue'}
                        </Button>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
