import { ResponsiveLogo } from "@/shared/ui/brand"
import { lazy } from "react"
import { LoadingState } from "@/shared/ui/composites/loading-state"

export function PageLoading({ label = "Getting this page ready…" }: { label?: string }) {
  if (label === "Getting your welcome tour ready…") {
    return <div className="grid min-h-dvh place-items-center" role="status">
      <div className="w-[min(90vw,36rem)]"><ResponsiveLogo /><span className="sr-only">{label}</span></div>
    </div>
  }
  return <LoadingState variant="section" label={label} className="min-h-48" />
}

export const InviteAcceptPage = lazy(() =>
  import("@/features/auth/pages/InviteAcceptPage").then(({ InviteAcceptPage }) => ({
    default: InviteAcceptPage,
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
export { HomePage, PrivacyPage, TermsPage } from "@/features/public"

const ROUTE_CHUNKS: Record<string, () => Promise<unknown>> = {
  today: () => import("@/features/dashboard/pages/DashboardPage"),
  overview: () => import("@/features/dashboard/pages/DashboardPage"),
  patients: () => import("@/features/patients/pages/PatientsPage"),
  calendar: () => import("@/features/appointments/pages/CalendarPage"),
  profile: () => import("@/features/profile/pages/ProfilePage"),
  team: () => import("@/features/team/pages/TeamPage"),
}

/** Intent-based route-chunk prefetch (hover/focus on primary navigation). */
export function prefetchRouteChunk(id: string): void {
  void ROUTE_CHUNKS[id]?.().catch(() => undefined)
}

