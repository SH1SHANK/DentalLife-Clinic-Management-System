import {
  normalizeAppointmentRow,
  type CalendarApptRow,
  type NormalizedAppointment,
} from "../../appointments/index.ts"
import type { RecentPatientRegistration } from "../../patients/index.ts"
import type { PendingAccessRequest } from "../../team/index.ts"
import { supabase } from "../../../infrastructure/supabase/client.ts"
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

type DashboardAppointmentRow = Pick<CalendarApptRow, "id" | "patient_id" | "start_at" | "end_at" | "status" | "reason"> & {
  patients: { full_name: string; op_number: string } | null
}

type DashboardRows = {
  todayRows: DashboardAppointmentRow[]
  upcomingRows: DashboardAppointmentRow[]
  upcomingCount?: number
  activePatients: number
  registeredThisWeek: number
  recentRegistrations: RecentPatientRegistration[]
  pendingAccess: PendingAccessRequest[] | null
  pendingAccessCount: number
}

function normalizeDashboardAppointment(row: DashboardAppointmentRow): NormalizedAppointment {
  return normalizeAppointmentRow({
    ...row,
    patients: row.patients && { ...row.patients, email: null },
    notes: null,
    google_sync_status: null,
    google_synced_at: null,
    google_sync_error: null,
  })
}

export function assembleDashboardSnapshot(params: DashboardRows): DashboardSnapshot {
  const upcomingNormalized = params.upcomingRows
    .filter((row) => row.status === "scheduled")
    .map(normalizeDashboardAppointment)

  return {
    today: params.todayRows.map(normalizeDashboardAppointment),
    upcoming: upcomingNormalized.slice(0, UPCOMING_DISPLAY_LIMIT),
    upcomingCount: params.upcomingCount ?? upcomingNormalized.length,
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
  if (!supabase) throw new Error("Database client is not configured.")
  const todayKey = getTodayInKolkata()
  const todayStart = kolkataDateTimeToIso(todayKey, "00:00")
  const tomorrowStart = kolkataDateTimeToIso(addDaysToKey(todayKey, 1), "00:00")
  const weekEnd = kolkataDateTimeToIso(addDaysToKey(todayKey, 8), "00:00")
  const weekStart = kolkataDateTimeToIso(addDaysToKey(todayKey, -7), "00:00")

  const { data, error } = await supabase.rpc("get_dashboard_snapshot", {
    p_today_start: todayStart,
    p_tomorrow_start: tomorrowStart,
    p_week_end: weekEnd,
    p_registered_since: weekStart,
    p_include_access_requests: options.includeAccessRequests,
  })
  if (error) throw new Error(error.message)
  return assembleDashboardSnapshot(data as unknown as DashboardRows)
}
