import {
  normalizeAppointmentRow,
  supabaseAppointmentAdapter,
  type CalendarApptRow,
  type NormalizedAppointment,
} from "../../appointments/index.ts"
import {
  countActivePatients,
  countPatientsRegisteredSince,
  listRecentPatientRegistrations,
  type RecentPatientRegistration,
} from "../../patients/index.ts"
import {
  listPendingAccessRequests,
  type PendingAccessRequest,
} from "../../team/index.ts"
import {
  getTodayInKolkata,
  kolkataDateTimeToIso,
} from "../../../shared/lib/date.ts"

export interface DashboardSnapshot {
  today: NormalizedAppointment[]
  upcoming: NormalizedAppointment[]
  upcomingCount: number
  activePatients: number
  registeredThisWeek: number
  recentRegistrations: RecentPatientRegistration[]
  pendingAccess: PendingAccessRequest[] | null
  pendingAccessCount: number
}

export const UPCOMING_DISPLAY_LIMIT = 5

export function assembleDashboardSnapshot(params: {
  todayRows: CalendarApptRow[]
  upcomingRows: CalendarApptRow[]
  activePatients: number
  registeredThisWeek: number
  recentRegistrations: RecentPatientRegistration[]
  pendingAccess: PendingAccessRequest[] | null
  pendingAccessCount: number
}): DashboardSnapshot {
  const upcomingNormalized = params.upcomingRows
    .filter((row) => row.status === "scheduled")
    .map(normalizeAppointmentRow)

  return {
    today: params.todayRows.map(normalizeAppointmentRow),
    upcoming: upcomingNormalized.slice(0, UPCOMING_DISPLAY_LIMIT),
    upcomingCount: upcomingNormalized.length,
    activePatients: params.activePatients,
    registeredThisWeek: params.registeredThisWeek,
    recentRegistrations: params.recentRegistrations,
    pendingAccess: params.pendingAccess,
    pendingAccessCount: params.pendingAccessCount,
  }
}

function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10)
}

export async function loadDashboardSnapshot(options: {
  includeAccessRequests: boolean
}): Promise<DashboardSnapshot> {
  const todayKey = getTodayInKolkata()
  const todayStart = kolkataDateTimeToIso(todayKey, "00:00")
  const tomorrowStart = kolkataDateTimeToIso(addDaysToKey(todayKey, 1), "00:00")
  const weekEnd = kolkataDateTimeToIso(addDaysToKey(todayKey, 8), "00:00")
  const weekStart = kolkataDateTimeToIso(addDaysToKey(todayKey, -7), "00:00")

  const [todayRows, upcomingRows, activePatients, registeredThisWeek, recent] =
    await Promise.all([
      supabaseAppointmentAdapter.listInRange(todayStart, tomorrowStart),
      supabaseAppointmentAdapter.listInRange(tomorrowStart, weekEnd),
      countActivePatients(),
      countPatientsRegisteredSince(weekStart),
      listRecentPatientRegistrations(5),
    ])

  let pendingAccess: PendingAccessRequest[] | null = null
  let pendingAccessCount = 0
  if (options.includeAccessRequests) {
    const pending = await listPendingAccessRequests(3)
    pendingAccess = pending.requests
    pendingAccessCount = pending.count
  }

  return assembleDashboardSnapshot({
    todayRows,
    upcomingRows,
    activePatients,
    registeredThisWeek,
    recentRegistrations: recent,
    pendingAccess,
    pendingAccessCount,
  })
}
