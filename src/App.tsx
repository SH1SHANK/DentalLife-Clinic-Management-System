import * as React from "react"
import type { Session } from "@supabase/supabase-js"
import {
  createBrowserRouter,
  Navigate,
  RouterProvider,
} from "react-router"
import { LoginCard } from "@/components/auth/LoginCard"
import { ShellLayout } from "@/components/layout/ShellLayout"
import { Toaster } from "@/components/ui/sonner"
import { Spinner } from "@/components/ui/spinner"
import { isSupabaseConfigured, supabase } from "@/lib/supabase"

const CalendarPage = React.lazy(() =>
  import("@/pages/CalendarPage").then((module) => ({ default: module.CalendarPage }))
)
const PatientFormPage = React.lazy(() =>
  import("@/pages/PatientFormPage").then((module) => ({ default: module.PatientFormPage }))
)
const PatientsPage = React.lazy(() =>
  import("@/pages/PatientsPage").then((module) => ({ default: module.PatientsPage }))
)
const SettingsPage = React.lazy(() =>
  import("@/pages/SettingsPage").then((module) => ({ default: module.SettingsPage }))
)

function PageLoading() {
  return (
    <div className="flex min-h-48 items-center justify-center gap-3 text-base text-muted-foreground">
      <Spinner aria-hidden="true" />
      <span>Loading page…</span>
    </div>
  )
}

export function App() {
  const [session, setSession] = React.useState<Session | null>(null)
  const [authLoading, setAuthLoading] = React.useState(isSupabaseConfigured)
  const [isRecovery, setIsRecovery] = React.useState(false)

  React.useEffect(() => {
    if (!supabase) {
      setAuthLoading(false)
      return
    }

    let mounted = true

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setSession(data.session)
      setAuthLoading(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return
      setSession(nextSession)
      if (event === "PASSWORD_RECOVERY") {
        setIsRecovery(true)
      } else if (event === "SIGNED_OUT") {
        setIsRecovery(false)
      }
      setAuthLoading(false)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  const handleSignOut = async () => {
    if (!supabase) return
    await supabase.auth.signOut()
  }

  const router = React.useMemo(
    () =>
      createBrowserRouter([
        {
          element: (
            <ShellLayout
              userEmail={session?.user.email}
              onSignOut={handleSignOut}
            />
          ),
          children: [
            {
              path: "/patients",
              element: (
                <React.Suspense fallback={<PageLoading />}>
                  <PatientsPage />
                </React.Suspense>
              ),
            },
            {
              path: "/patients/new",
              element: (
                <React.Suspense fallback={<PageLoading />}>
                  <PatientFormPage />
                </React.Suspense>
              ),
            },
            {
              path: "/patients/:id",
              element: (
                <React.Suspense fallback={<PageLoading />}>
                  <PatientFormPage />
                </React.Suspense>
              ),
            },
            {
              path: "/calendar",
              element: (
                <React.Suspense fallback={<PageLoading />}>
                  <CalendarPage />
                </React.Suspense>
              ),
            },
            {
              path: "/settings",
              element: (
                <React.Suspense fallback={<PageLoading />}>
                  <SettingsPage />
                </React.Suspense>
              ),
            },
            { path: "*", element: <Navigate to="/patients" replace /> },
          ],
        },
      ]),
    [session?.user.email]
  )

  if (authLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <div className="flex items-center gap-3 text-sm font-medium text-muted-foreground">
          <Spinner aria-hidden="true" />
          <span>Loading DentalLife...</span>
        </div>
      </div>
    )
  }

  if (isRecovery) {
    return (
      <LoginCard
        initialMode="update_password"
        onPasswordUpdated={() => setIsRecovery(false)}
      />
    )
  }

  if (!session) {
    return <LoginCard initialMode="sign_in" />
  }

  return (
    <>
      <RouterProvider router={router} />
      <Toaster />
    </>
  )
}

export default App
