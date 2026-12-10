import { lazy, Suspense, type ReactNode } from "react"
import { createBrowserRouter, Navigate, type RouteObject } from "react-router"
import type { Capability } from "@/features/auth"
import { RouteErrorFallback } from "./ErrorBoundary"
import { FullPageLoading, RequireAuthentication, RequireCapability } from "./guards"
import {
  AccountSetupRoute,
  CalendarPage,
  DashboardPage,
  PageLoading,
  PatientFormPage,
  PatientsPage,
  ProfilePage,
  SettingsPage,
  TeamPage,
} from "./RoutePages"

const AppLayout = lazy(() =>
  import("./layout/AppLayout").then(({ AppLayout }) => ({ default: AppLayout }))
)

function page(element: ReactNode) {
  return <Suspense fallback={<PageLoading />}>{element}</Suspense>
}

function guardedPage(path: string, capability: Capability, element: ReactNode): RouteObject {
  return {
    element: <RequireCapability capability={capability} />,
    children: [{ path, element: page(element) }],
  }
}

const ShowcasePage = lazy(() =>
  import(/* @vite-ignore */ "./showcase/ShowcasePage").then((m) => ({ default: m.ShowcasePage })),
)

const routes: RouteObject[] = [
  // Development-only primitive showcase (Phase 11.2); never rendered in prod.
  ...(import.meta.env.DEV
    ? [
        {
          path: "/_showcase",
          element: (
            <Suspense fallback={null}>
              <ShowcasePage />
            </Suspense>
          ),
        } as RouteObject,
      ]
    : []),
  {
    errorElement: <RouteErrorFallback />,
    children: [
      { path: "/create-account", element: <AccountSetupRoute /> },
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
              guardedPage("/", "dashboard.view", <DashboardPage />),
              guardedPage("/patients", "patients.view", <PatientsPage />),
              guardedPage("/patients/new", "patients.manage", <PatientFormPage />),
              guardedPage("/patients/:id", "patients.manage", <PatientFormPage />),
              guardedPage("/calendar", "appointments.view", <CalendarPage />),
              guardedPage("/profile", "profile.view", <ProfilePage />),
              guardedPage("/team", "team.view", <TeamPage />),
              guardedPage("/settings", "settings.manage", <SettingsPage />),
              { path: "*", element: <Navigate to="/patients" replace /> },
            ],
          },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)
