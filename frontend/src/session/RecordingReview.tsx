import { Button } from '../components/ui/button';

interface RecordingReviewProps {
    objectUrl: string;
    isUploading: boolean;
    flowError: string | null;
    onReRecord: () => void;
    onUse: () => void;
}

export function RecordingReview({
    objectUrl,
    isUploading,
    flowError,
    onReRecord,
    onUse,
}: RecordingReviewProps) {
    return (
        <div>
            <p className="mb-8">Check your recording</p>
            {flowError && (
                <p role="alert" aria-live="polite" data-testid='upload-error' className="text-sm text-destructive">
                    {flowError}
                </p>
            )}
            <audio className="mb-8" controls data-testid='check-recording' src={objectUrl} />
            <div className='flex justify-between mb-8'>
                <Button onClick={onReRecord} disabled={isUploading} variant="outline">
                    Re-record
                </Button>
                <Button onClick={onUse} disabled={isUploading} variant="default">
                    {isUploading ? 'Uploading' : 'Use this recording'}
                </Button>
            </div>
        </div>
    );
}
