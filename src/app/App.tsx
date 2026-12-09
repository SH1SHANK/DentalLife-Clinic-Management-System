import * as React from "react"
import type { Session } from "@supabase/supabase-js"
import { createBrowserRouter, Navigate, RouterProvider } from "react-router"
import {
  AccessStatusScreen,
  type BlockedAccessReason,
} from "@/features/auth"
import { ErrorBoundary, RouteErrorFallback } from "@/app/ErrorBoundary"
import { LoginCard } from "@/features/auth"
import { ShellLayout } from "@/app/layout/ShellLayout"
import { Toaster } from "@/shared/ui/primitives/sonner"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { resolveClinicAccess, type ClinicAccessState } from "@/features/auth"
import { isSupabaseConfigured, supabase } from "@/infrastructure/supabase/client"

const CalendarPage = React.lazy(() =>
  import("@/features/appointments/pages/CalendarPage").then((module) => ({
    default: module.CalendarPage,
  })),
)
const PatientFormPage = React.lazy(() =>
  import("@/features/patients/pages/PatientFormPage").then((module) => ({
    default: module.PatientFormPage,
  })),
)
const PatientsPage = React.lazy(() =>
  import("@/features/patients/pages/PatientsPage").then((module) => ({
    default: module.PatientsPage,
  })),
)
const CreateAccountPage = React.lazy(() =>
  import("@/features/auth/pages/CreateAccountPage").then((module) => ({
    default: module.CreateAccountPage,
  })),
)
const ProfilePage = React.lazy(() =>
  import("@/features/profile/pages/ProfilePage").then((module) => ({
    default: module.ProfilePage,
  })),
)
const SettingsPage = React.lazy(() =>
  import("@/features/settings/pages/SettingsPage").then((module) => ({
    default: module.SettingsPage,
  })),
)
const TeamPage = React.lazy(() =>
  import("@/features/team/pages/TeamPage").then((module) => ({ default: module.TeamPage })),
)
const DashboardPage = React.lazy(() =>
  import("@/features/dashboard/pages/DashboardPage").then((module) => ({
    default: module.DashboardPage,
  })),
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
  const [accessLoading, setAccessLoading] = React.useState(false)
  const [access, setAccess] = React.useState<ClinicAccessState | null>(null)
  const [isRecovery, setIsRecovery] = React.useState(false)

  const resolveAccess = React.useCallback(
    async (nextSession: Session | null) => {
      if (!isSupabaseConfigured || !nextSession) {
        setAccess(null)
        setAccessLoading(false)
        return
      }
      setAccessLoading(true)
      try {
        setAccess(await resolveClinicAccess(nextSession.user.email ?? null))
      } catch {
        setAccess(null)
      } finally {
        setAccessLoading(false)
      }
    },
    [],
  )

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
      void resolveAccess(data.session)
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
        setAccess(null)
      }
      setAuthLoading(false)
      void resolveAccess(nextSession)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [resolveAccess])

  React.useEffect(() => {
    if (!session) return
    const onFocus = () => void resolveAccess(session)
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [session, resolveAccess])

  const handleSignOut = async () => {
    if (!supabase) return
    await supabase.auth.signOut()
  }

  const userRole = access?.role ?? "staff"
  const isAdminOrAbove = userRole === "super_admin" || userRole === "admin"

  const router = React.useMemo(
    () =>
      createBrowserRouter([
        {
          errorElement: <RouteErrorFallback />,
          element: (
            <ShellLayout
              userEmail={session?.user.email}
              userFullName={access?.full_name ?? undefined}
              userRole={userRole}
              onSignOut={handleSignOut}
            />
          ),
          children: [
            {
              index: true,
              element: (
                <React.Suspense fallback={<PageLoading />}>
                  <DashboardPage />
                </React.Suspense>
              ),
            },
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
              path: "/profile",
              element: (
                <React.Suspense fallback={<PageLoading />}>
                  <ProfilePage />
                </React.Suspense>
              ),
            },
            ...(isAdminOrAbove
              ? [
                  {
                    path: "/team",
                    element: (
                      <React.Suspense fallback={<PageLoading />}>
                        <TeamPage currentUserRole={userRole} />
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
                ]
              : []),
            { path: "*", element: <Navigate to="/patients" replace /> },
          ],
        },
      ]),
    [isAdminOrAbove, session?.user.email, userRole],
  )

  if (authLoading || (session && accessLoading && !access)) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <div className="flex items-center gap-3 text-sm font-medium text-muted-foreground">
          <Spinner aria-hidden="true" />
          <span>Loading DentalLife...</span>
        </div>
      </div>
    )
  }

  if (window.location.pathname === "/create-account") {
    return (
      <React.Suspense fallback={<PageLoading />}>
        <CreateAccountPage
          userEmail={session?.user.email}
          initialFullName={access?.full_name}
          initialDesignation={access?.designation}
          assignedRole={access?.role}
          onCompleted={() => {
            window.history.replaceState({}, "", "/patients")
            void resolveAccess(session)
          }}
          onBackToLogin={() => {
            window.history.replaceState({}, "", "/login")
            void handleSignOut()
          }}
        />
      </React.Suspense>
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
    const initialMode =
      window.location.pathname === "/request-access"
        ? "request_access"
        : "sign_in"
    return <LoginCard initialMode={initialMode} />
  }

  if (!access || access.member_status !== "active" || !access.role) {
    const reason: BlockedAccessReason =
      access?.member_status === "deactivated"
        ? "deactivated"
        : access?.access_request_status === "pending"
          ? "pending"
          : access?.access_request_status === "rejected"
            ? "rejected"
            : "unauthorized"
    return (
      <AccessStatusScreen
        reason={reason}
        userEmail={session.user.email}
        refreshing={accessLoading}
        onRefreshStatus={() => void resolveAccess(session)}
        onSignOut={handleSignOut}
      />
    )
  }

  return (
    <ErrorBoundary>
      <RouterProvider router={router} />
      <Toaster />
    </ErrorBoundary>
  )
}

export default App
