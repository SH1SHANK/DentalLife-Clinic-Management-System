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
  week: NormalizedAppointment[]
  upcomingCount: number
  activePatients: number
  registeredThisWeek: number
  recentRegistrations: RecentPatientRegistration[]
  pendingAccess: PendingAccessRequest[] | null
  pendingAccessCount: number
}

export const UPCOMING_DISPLAY_LIMIT = 5

type DashboardAppointmentRow = CalendarApptRow

type DashboardRows = {
  todayRows: DashboardAppointmentRow[]
  upcomingRows: DashboardAppointmentRow[]
  weekRows?: DashboardAppointmentRow[]
  upcomingCount?: number
  activePatients: number
  registeredThisWeek: number
  recentRegistrations: RecentPatientRegistration[]
  pendingAccess: PendingAccessRequest[] | null
  pendingAccessCount: number
}

function normalizeDashboardAppointment(row: DashboardAppointmentRow): NormalizedAppointment {
  return normalizeAppointmentRow(row)
}

export function assembleDashboardSnapshot(params: DashboardRows): DashboardSnapshot {
  const upcomingNormalized = params.upcomingRows
    .filter((row) => row.status === "scheduled")
    .map(normalizeDashboardAppointment)

  return {
    today: params.todayRows.map(normalizeDashboardAppointment),
    upcoming: upcomingNormalized.slice(0, UPCOMING_DISPLAY_LIMIT),
    week: (params.weekRows ?? []).map(normalizeDashboardAppointment),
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

  const appointmentSelect =
    "id, updated_at, patient_id, start_at, end_at, status, reason, notes, invitation_status, invitation_sent_at, invitation_error, patients(full_name, op_number, email)"

  const [todayResult, upcomingResult, upcomingCountResult, activeResult, registeredResult, recentResult, weekResult] =
    await Promise.all([
      supabase
        .from("appointments")
        .select(appointmentSelect)
        .gte("start_at", todayStart)
        .lt("start_at", tomorrowStart)
        .order("start_at", { ascending: true })
        .order("id", { ascending: true }),
      supabase
        .from("appointments")
        .select(appointmentSelect)
        .gte("start_at", tomorrowStart)
        .lt("start_at", weekEnd)
        .eq("status", "scheduled")
        .order("start_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(UPCOMING_DISPLAY_LIMIT),
      supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .gte("start_at", tomorrowStart)
        .lt("start_at", weekEnd)
        .eq("status", "scheduled"),
      supabase
        .from("patients")
        .select("id", { count: "exact", head: true })
        .is("archived_at", null),
      supabase
        .from("patients")
        .select("id", { count: "exact", head: true })
        .is("archived_at", null)
        .gte("created_at", weekStart),
      supabase
        .from("patients")
        .select("id, full_name, op_number, created_at")
        .is("archived_at", null)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(5),
      supabase
        .from("appointments")
        .select(appointmentSelect)
        .gte("start_at", tomorrowStart)
        .lt("start_at", weekEnd)
        .eq("status", "scheduled")
        .order("start_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(50),
    ])

  let pendingAccess: PendingAccessRequest[] | null = null
  let pendingAccessCount = 0
  if (options.includeAccessRequests) {
    const [pendingResult, pendingCountResult] = await Promise.all([
      supabase
        .from("access_requests")
        .select("id, full_name, designation, requested_at")
        .eq("status", "pending")
        .order("requested_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(3),
      supabase
        .from("access_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
    ])
    if (pendingResult.error) throw new Error(pendingResult.error.message)
    if (pendingCountResult.error) throw new Error(pendingCountResult.error.message)
    pendingAccess = (pendingResult.data ?? []) as PendingAccessRequest[]
    pendingAccessCount = pendingCountResult.count ?? 0
  }

  for (const result of [todayResult, upcomingResult, upcomingCountResult, activeResult, registeredResult, recentResult, weekResult]) {
    if (result.error) throw new Error(result.error.message)
  }

  return assembleDashboardSnapshot({
    todayRows: (todayResult.data ?? []) as unknown as DashboardAppointmentRow[],
    upcomingRows: (upcomingResult.data ?? []) as unknown as DashboardAppointmentRow[],
    weekRows: (weekResult.data ?? []) as unknown as DashboardAppointmentRow[],
    upcomingCount: upcomingCountResult.count ?? 0,
    activePatients: activeResult.count ?? 0,
    registeredThisWeek: registeredResult.count ?? 0,
    recentRegistrations: (recentResult.data ?? []) as RecentPatientRegistration[],
    pendingAccess,
    pendingAccessCount,
  })
}
