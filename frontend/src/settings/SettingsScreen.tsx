// Settings screen (M5 ticket §5.4): account deletion + raw-audio explanation.
//
// DESIGN NOTES
// ------------
// - Minimal by design: the raw-audio opt-in is explained here (the actual
//   choice is made per-session in the session flow), and account deletion is
//   the one destructive action.
// - Account deletion is irreversible, so it uses an explicit two-step confirm
//   (an inline panel, not window.confirm) — the user must click "Delete
//   account" and then confirm.
// - After deletion the session is gone, so we clear local auth state (logout)
//   and send the user to /login.

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { ApiError } from '../api/client';
import { deleteAccount } from '../api/users';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';

export function SettingsScreen() {
    const navigate = useNavigate();
    const { logout } = useAuth();
    const [confirming, setConfirming] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleDelete = async () => {
        setError(null);
        setIsDeleting(true);
        try {
            await deleteAccount();
            await logout();
            navigate('/login');
        } catch (err) {
            setError(err instanceof ApiError ? err.message : 'Could not delete your account.');
            setIsDeleting(false);
        }
    };

    return (
        <div className="mx-auto flex min-h-svh max-w-2xl flex-col gap-6 p-4">
            <div className="flex items-center justify-between">
                <h1 className="text-2xl font-semibold">Settings</h1>
                <Button asChild variant="outline">
                    <Link to="/dashboard">Back to dashboard</Link>
                </Button>
            </div>

            <Card data-testid="settings-raw-audio">
                <CardHeader>
                    <CardTitle>Recordings and privacy</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-2 text-sm text-muted-foreground">
                    <p>
                        By default we analyze your recordings, keep the measurements, and then
                        delete the audio. When you start a session you can choose to keep a copy of
                        the recordings.
                    </p>
                    <p>
                        Kept recordings are stored encrypted. You can delete an individual recording
                        from a session's report.
                    </p>
                </CardContent>
            </Card>

            <Card data-testid="settings-delete-account">
                <CardHeader>
                    <CardTitle>Delete account</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                    <p className="text-sm text-muted-foreground">
                        Permanently delete your account and all of your data. This cannot be undone.
                    </p>
                    {error && (
                        <p role="alert" aria-live="polite" className="text-sm text-destructive">
                            {error}
                        </p>
                    )}
                    {confirming ? (
                        <div className="flex flex-col gap-3">
                            <p className="text-sm font-medium">
                                Are you sure? This permanently deletes your account and data.
                            </p>
                            <div className="flex gap-3">
                                <Button
                                    variant="destructive"
                                    onClick={handleDelete}
                                    disabled={isDeleting}
                                >
                                    {isDeleting ? 'Deleting…' : 'Yes, delete my account'}
                                </Button>
                                <Button
                                    variant="outline"
                                    onClick={() => setConfirming(false)}
                                    disabled={isDeleting}
                                >
                                    Cancel
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <Button variant="destructive" onClick={() => setConfirming(true)}>
                            Delete account
                        </Button>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
