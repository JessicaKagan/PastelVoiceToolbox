// App shell: routing + auth provider (M3 ticket §5, §7).
//
// DESIGN NOTES
// ------------
// - `AuthProvider` wraps the routes so every screen can call `useAuth()`
//   without prop drilling.
// - `PublicOnly` (in auth/guards.tsx) redirects already-authenticated users
//   away from the login/register screens. The inverse (`RequireAuth`) will
//   protect onboarding/session routes in Unit 5; the home screen here is a
//   placeholder until the onboarding unit lands.
// - The home screen is intentionally minimal: it exists so the auth flow has
//   a destination and a logout affordance. Onboarding (consent + goal wizard)
//   replaces it in the next unit.

import { Navigate, Route, Routes } from 'react-router-dom'

import { AuthProvider, useAuth } from './auth/AuthContext'
import { PublicOnly } from './auth/guards'
import { LoginScreen } from './auth/LoginScreen'
import { RegisterScreen } from './auth/RegisterScreen'
import { Button } from './components/ui/button'

function HomeScreen() {
  const { token, logout } = useAuth()

  if (token === null) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-6 p-4 text-center">
        <div>
          <h1 className="text-2xl font-semibold">Voice Toolbox</h1>
          <p className="mt-2 text-muted-foreground">
            Practice your voice goals with guided recordings and objective feedback.
          </p>
        </div>
        <div className="flex gap-3">
          <Button asChild>
            <a href="/register">Get started</a>
          </Button>
          <Button asChild variant="outline">
            <a href="/login">Log in</a>
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 p-4 text-center">
      <div>
        <h1 className="text-2xl font-semibold">You're logged in</h1>
        <p className="mt-2 text-muted-foreground">
          Onboarding (privacy consent + goal setup) is the next step.
        </p>
      </div>
      <Button variant="outline" onClick={logout}>
        Log out
      </Button>
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<HomeScreen />} />
        <Route element={<PublicOnly />}>
          <Route path="/login" element={<LoginScreen />} />
          <Route path="/register" element={<RegisterScreen />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  )
}
