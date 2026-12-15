import { lazy, Suspense, type ReactNode } from "react"
import { createBrowserRouter, Navigate, type RouteObject } from "react-router"
import { useAuth, type Capability } from "@/features/auth"
import { useWorkspacePreferences } from "@/shared/lib/preferences"
import { ErrorBoundary, RouteErrorFallback } from "./ErrorBoundary"
import { FullPageLoading, NotFoundPage, RequireAuthentication, RequireCapability } from "./guards"
import { showcaseRoute } from "./showcase/showcase-route"
import {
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

const OnboardingPage = lazy(() =>
  import("@/features/onboarding").then(({ OnboardingPage }) => ({ default: OnboardingPage }))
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

function page(element: ReactNode, loadingLabel?: string) {
  return (
    <Suspense fallback={<PageLoading label={loadingLabel} />}>{element}</Suspense>
  )
}

function guardedPage(path: string, capability: Capability, element: ReactNode, loadingLabel?: string): RouteObject {
  return {
    element: <RequireCapability capability={capability} />,
    children: [{ path, element: page(element, loadingLabel) }],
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
      { path: "/invite/accept", element: page(<InviteAcceptPage />, "Checking your invitation…") },
      {
        element: <RequireAuthentication />,
        children: [
          // First-run welcome tour: OUTSIDE the AppLayout shell, any
          // ready (authenticated, active-member) user, no capability
          // guard beyond RequireAuthentication itself.
          { path: "/welcome", element: page(<OnboardingPage />, "Getting your welcome tour ready…") },
          {
            element: (
              <ErrorBoundary>
                <Suspense fallback={<FullPageLoading label="Getting your workspace ready…" />}>
                  <AppLayout />
                </Suspense>
              </ErrorBoundary>
            ),
            children: [
              guardedPage("/today", "dashboard.view", <DashboardPage />, "Getting your workspace ready…"),
              guardedPage("/overview", "dashboard.view", <DashboardPage />, "Getting your workspace ready…"),
              guardedPage("/patients", "patients.view", <PatientsPage />, "Opening the patient directory…"),
              guardedPage("/patients/new", "patients.manage", <PatientFormPage />, "Opening the patient form…"),
              guardedPage("/patients/:id", "patients.view", <PatientRecordPage />, "Retrieving patient history…"),
              guardedPage("/patients/:id/edit", "patients.manage", <PatientFormPage />, "Opening the patient form…"),
              guardedPage("/calendar", "appointments.view", <CalendarPage />, "Getting your schedule ready…"),
              guardedPage("/profile", "profile.view", <ProfilePage />, "Opening your profile…"),
              guardedPage("/team", "team.view", <TeamPage />, "Opening Team & Access…"),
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
