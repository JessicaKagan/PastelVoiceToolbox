// Live recording level meter (issue #16).
//
// DESIGN NOTES
// ------------
// - Presentational only: `SessionFlow` owns the level state and passes the
//   0–1 display value down, matching the RecordingReview/SelfRating pattern.
// - The bar is the informative element (`role="meter"` with `aria-valuenow`);
//   the pulsing dot is decorative (`aria-hidden`) and disabled under
//   prefers-reduced-motion via Tailwind's `motion-reduce:` variant.
// - The fill width transitions smoothly to hide the ~10.7 Hz callback cadence
//   of the ScriptProcessor (capture.ts).

export function LevelMeter({ level }: { level: number }) {
    const percent = Math.round(level * 100);
    return (
        <div className="flex items-center gap-3">
            <div
                role="meter"
                aria-label="Recording level"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
            >
                <div
                    className="h-full rounded-full bg-primary transition-[width] duration-150 ease-out"
                    style={{ width: `${percent}%` }}
                />
            </div>
            <span
                aria-hidden="true"
                className="size-3 shrink-0 animate-pulse rounded-full bg-destructive motion-reduce:animate-none"
            />
        </div>
    );
}
