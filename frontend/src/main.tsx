// App entry: mounts the router and the app (M3 ticket §5).
//
// DESIGN NOTES
// ------------
// - `BrowserRouter` lives here (the entry) so `App` stays focused on routes
//   and providers. This matches the M3 package structure where main.tsx is
//   "app entry, router".

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
