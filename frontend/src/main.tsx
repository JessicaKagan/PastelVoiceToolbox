// App entry: mounts the query client, router, and the app (M3 ticket §5).
//
// DESIGN NOTES
// ------------
// - `QueryClientProvider` wraps everything so TanStack Query hooks work in any
//   screen (onboarding state, goals, sessions). The client is module-level so
//   it's created once per app load.
// - `BrowserRouter` lives here (the entry) so `App` stays focused on routes
//   and providers. This matches the M3 package structure where main.tsx is
//   "app entry, router".

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
// M6 rebrand (plans/m6-rebranding.md §5.3): actually load Inter so the
// --font-sans stack in index.css resolves (it was declared but never loaded).
import '@fontsource-variable/inter';
import './index.css';
import App from './App.tsx';

const queryClient = new QueryClient();

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <QueryClientProvider client={queryClient}>
            <BrowserRouter>
                <App />
            </BrowserRouter>
        </QueryClientProvider>
    </StrictMode>,
);
