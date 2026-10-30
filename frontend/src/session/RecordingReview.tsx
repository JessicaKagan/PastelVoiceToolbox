import { Button } from '../components/ui/button';

interface RecordingReviewProps {
    objectUrl: string, 
    isUploading: boolean,
    flowError: string | null,
    onReRecord: () => void,
    onUse: () => void
}

export function RecordingReview({objectUrl, isUploading, flowError, onReRecord, onUse}: RecordingReviewProps) {
    return (
        <div>
            <p>Check your recording</p>
            {flowError && (
                <p role="alert" aria-live="polite" className="text-sm text-destructive">
                    {flowError}
                </p>
            )}
            <audio controls src={objectUrl} />
            <Button 
                onClick={onReRecord}
                disabled={isUploading}
                variant="outline"
            >
                Re-record
            </Button>
            <Button 
                onClick={onUse}
                disabled={isUploading}
                variant="default"
            >
                {isUploading ? 'Uploading' : 'Use this recording'}
            </Button>
        </div>
    );
}
