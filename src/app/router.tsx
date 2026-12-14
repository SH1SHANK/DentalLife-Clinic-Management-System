import { lazy, Suspense, type ReactNode } from "react"
import { createBrowserRouter, Navigate, type RouteObject } from "react-router"
import { useAuth, type Capability } from "@/features/auth"
import { useWorkspacePreferences } from "@/shared/lib/preferences"
import { RouteErrorFallback } from "./ErrorBoundary"
import { FullPageLoading, NotFoundPage, RequireAuthentication, RequireCapability } from "./guards"
import { showcaseRoute } from "./showcase/showcase-route"
import {
  AccountSetupRoute,
  CalendarPage,
  DashboardPage,
  HomePage,
  InviteAcceptPage,
  PageLoading,
  PatientFormPage,
  PatientRecordPage,
  PatientsPage,
  PrivacyPage,
  ProfilePage,
  TeamPage,
  TermsPage,
} from "./RoutePages"

const AppLayout = lazy(() =>
  import("./layout/AppLayout").then(({ AppLayout }) => ({ default: AppLayout }))
)


/** Post-sign-in landing: the user's workspace preference, capability-gated. */
function LandingRedirect() {
  const { can } = useAuth()
  const prefs = useWorkspacePreferences()
  const target =
    prefs.landingPage === "patients" && can("patients.view")
      ? "/patients"
      : prefs.landingPage === "calendar" && can("appointments.view")
        ? "/calendar"
        : "/today"
  return <Navigate to={target} replace />
}

function page(element: ReactNode) {
  return <Suspense fallback={<PageLoading />}>{element}</Suspense>
}

function guardedPage(path: string, capability: Capability, element: ReactNode): RouteObject {
  return {
    element: <RequireCapability capability={capability} />,
    children: [{ path, element: page(element) }],
  }
}

const routes: RouteObject[] = [
  // Development-only primitive showcase (Phase 11.2); see showcase-route.ts.
  ...(showcaseRoute ? [showcaseRoute] : []),
  {
    errorElement: <RouteErrorFallback />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/home", element: <Navigate to="/" replace /> },
      { path: "/privacy", element: <PrivacyPage /> },
      { path: "/terms", element: <TermsPage /> },
      { path: "/create-account", element: <AccountSetupRoute /> },
      { path: "/invite/accept", element: page(<InviteAcceptPage />) },
      {
        element: <RequireAuthentication />,
        children: [
          {
            element: (
              <Suspense fallback={<FullPageLoading />}>
                <AppLayout />
              </Suspense>
            ),
            children: [
              guardedPage("/today", "dashboard.view", <DashboardPage />),
              guardedPage("/overview", "dashboard.view", <DashboardPage />),
              guardedPage("/patients", "patients.view", <PatientsPage />),
              guardedPage("/patients/new", "patients.manage", <PatientFormPage />),
              guardedPage("/patients/:id", "patients.view", <PatientRecordPage />),
              guardedPage("/patients/:id/edit", "patients.manage", <PatientFormPage />),
              guardedPage("/calendar", "appointments.view", <CalendarPage />),
              guardedPage("/profile", "profile.view", <ProfilePage />),
              guardedPage("/team", "team.view", <TeamPage />),
              { path: "/settings", element: <Navigate to="/profile?tab=administration" replace /> },
              { path: "/login", element: <LandingRedirect /> },
              {
                // Password-recovery emails land here; while in `recovery`
                // state the guard renders the update form for any path.
                // Once authorized, send the user to their landing page.
                path: "/reset-password",
                element: <LandingRedirect />,
              },
              { path: "*", element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)
