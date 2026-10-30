// import { useState } from 'react';
// import { cn } from 'cn';

import { Button } from '../components/ui/button';

interface RecordingReviewProps {
    objectUrl: string | undefined, 
    isUploading: boolean,
    flowError: string | null,
    onReRecord: () => void,
    onUse: () => void
}

export function RecordingReview({objectUrl, isUploading, flowError, onReRecord, onUse}: RecordingReviewProps) {
    return (
        <div>
            {/* TODO: Determine what text to show to the user. */}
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
                className='border-primary bg-primary'
            >
                {isUploading ? 'Uploading' : 'Use this recording'}
            </Button>
        </div>
    );
}
