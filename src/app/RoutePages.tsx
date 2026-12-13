import { lazy, Suspense } from "react"
import { useNavigate } from "react-router"
import { useAuth } from "@/features/auth"
import { notifyError } from "@/shared/lib/toast"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { FullPageLoading } from "./guards"
import { useDelayedFlag } from "@/shared/lib/useDelayedFlag"

export function PageLoading() {
  const show = useDelayedFlag()
  return (
    <div className="flex min-h-48 items-center justify-center gap-3 text-base text-muted-foreground">
      {show && (
        <>
          <Spinner aria-hidden="true" />
          <span>Loading page…</span>
        </>
      )}
    </div>
  )
}

const CreateAccountPage = lazy(() =>
  import("@/features/auth/pages/CreateAccountPage").then(({ CreateAccountPage }) => ({
    default: CreateAccountPage,
  })),
)
export const DashboardPage = lazy(() =>
  import("@/features/dashboard/pages/DashboardPage").then(({ DashboardPage }) => ({
    default: DashboardPage,
  })),
)
export const PatientsPage = lazy(() =>
  import("@/features/patients/pages/PatientsPage").then(({ PatientsPage }) => ({
    default: PatientsPage,
  })),
)
export const PatientFormPage = lazy(() =>
  import("@/features/patients/pages/PatientFormPage").then(({ PatientFormPage }) => ({
    default: PatientFormPage,
  })),
)
export const PatientRecordPage = lazy(() =>
  import("@/features/patients/pages/PatientRecordPage").then(({ PatientRecordPage }) => ({
    default: PatientRecordPage,
  })),
)
export const CalendarPage = lazy(() =>
  import("@/features/appointments/pages/CalendarPage").then(({ CalendarPage }) => ({
    default: CalendarPage,
  })),
)
export const ProfilePage = lazy(() =>
  import("@/features/profile/pages/ProfilePage").then(({ ProfilePage }) => ({
    default: ProfilePage,
  })),
)
export const TeamPage = lazy(() =>
  import("@/features/team/pages/TeamPage").then(({ TeamPage }) => ({
    default: TeamPage,
  })),
)
export const SettingsPage = lazy(() =>
  import("@/features/settings/pages/SettingsPage").then(({ SettingsPage }) => ({
    default: SettingsPage,
  })),
)
export { HomePage, PrivacyPage, TermsPage } from "@/features/public"

const ROUTE_CHUNKS: Record<string, () => Promise<unknown>> = {
  today: () => import("@/features/dashboard/pages/DashboardPage"),
  overview: () => import("@/features/dashboard/pages/DashboardPage"),
  patients: () => import("@/features/patients/pages/PatientsPage"),
  calendar: () => import("@/features/appointments/pages/CalendarPage"),
  profile: () => import("@/features/profile/pages/ProfilePage"),
  team: () => import("@/features/team/pages/TeamPage"),
  settings: () => import("@/features/settings/pages/SettingsPage"),
}

/** Intent-based route-chunk prefetch (hover/focus on primary navigation). */
export function prefetchRouteChunk(id: string): void {
  void ROUTE_CHUNKS[id]?.().catch(() => undefined)
}

export function AccountSetupRoute() {
  const { state, email, refreshAccess, signOut } = useAuth()
  const access = state.status === "ready" ? state.access : null
  const navigate = useNavigate()

  return (
    <Suspense fallback={<FullPageLoading />}>
      <CreateAccountPage
        userEmail={email}
        initialFullName={access?.fullName}
        initialDesignation={access?.designation}
        assignedRole={access?.role}
        onCompleted={() => {
          // Commit the auth handoff before the lazy workspace loads.
          void navigate("/patients", { replace: true, flushSync: true })
          void refreshAccess()
        }}
        onBackToLogin={() => {
          void signOut().then(() => navigate("/login", { replace: true, flushSync: true })).catch(() =>
            notifyError("Could not sign out. Please try again."),
          )
        }}
      />
    </Suspense>
  )
}
