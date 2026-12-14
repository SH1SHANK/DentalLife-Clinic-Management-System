import {
  normalizeAppointmentRow,
  type CalendarApptRow,
  type NormalizedAppointment,
} from "../../appointments/index.ts"
import type { RecentPatientRegistration } from "../../patients/index.ts"
import { supabase } from "../../../infrastructure/supabase/client.ts"
import {
  getTodayInKolkata,
  kolkataDateTimeToIso,
} from "../../../shared/lib/date.ts"

/**
 * Bounded Today snapshot: today's appointments (all statuses), the next
 * seven clinic days of scheduled appointments (capped), the five most
 * recent patient registrations, and which of today's completed
 * appointments already carry a linked visit. No counts or access-request
 * payloads the redesigned dashboard no longer displays.
 */
export interface DashboardSnapshot {
  /** Today appointment IDs that already have a linked clinical visit. */
  visitAppointmentIds: string[]
  today: NormalizedAppointment[]
  upcomingWeek: NormalizedAppointment[]
  recentRegistrations: RecentPatientRegistration[]
}

const UPCOMING_WEEK_CAP = 50

type DashboardAppointmentRow = CalendarApptRow

type DashboardRows = {
  visitAppointmentIds?: string[]
  todayRows: DashboardAppointmentRow[]
  upcomingWeekRows: DashboardAppointmentRow[]
  recentRegistrations: RecentPatientRegistration[]
}

function normalizeDashboardAppointment(row: DashboardAppointmentRow): NormalizedAppointment {
  return normalizeAppointmentRow(row)
}

export function assembleDashboardSnapshot(params: DashboardRows): DashboardSnapshot {
  return {
    visitAppointmentIds: params.visitAppointmentIds ?? [],
    today: params.todayRows.map(normalizeDashboardAppointment),
    upcomingWeek: params.upcomingWeekRows
      .filter((row) => row.status === "scheduled")
      .map(normalizeDashboardAppointment),
    recentRegistrations: params.recentRegistrations,
  }
}

function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10)
}

export async function loadDashboardSnapshot(): Promise<DashboardSnapshot> {
  if (!supabase) throw new Error("Database client is not configured.")
  const todayKey = getTodayInKolkata()
  const todayStart = kolkataDateTimeToIso(todayKey, "00:00")
  const tomorrowStart = kolkataDateTimeToIso(addDaysToKey(todayKey, 1), "00:00")
  const weekEnd = kolkataDateTimeToIso(addDaysToKey(todayKey, 8), "00:00")

  const appointmentSelect =
    "id, updated_at, patient_id, start_at, end_at, status, reason, notes, invitation_status, invitation_sent_at, invitation_error, patients(full_name, op_number, email, phone, medical_alerts)"

  const [todayResult, upcomingWeekResult, recentResult] = await Promise.all([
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
      .limit(UPCOMING_WEEK_CAP),
    supabase
      .from("patients")
      .select("id, full_name, op_number, created_at")
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(5),
  ])

  // Completed today appointments that already carry clinical documentation,
  // so Today can offer "Record visit" only where documentation is missing.
  const completedTodayIds = ((todayResult.data ?? []) as DashboardAppointmentRow[])
    .filter((row) => row.status === "completed")
    .map((row) => row.id)
  const visitsResult =
    completedTodayIds.length > 0
      ? await supabase
          .from("visits")
          .select("appointment_id")
          .in("appointment_id", completedTodayIds)
      : null

  for (const result of [todayResult, upcomingWeekResult, recentResult]) {
    if (result.error) throw new Error(result.error.message)
  }
  if (visitsResult?.error) throw new Error(visitsResult.error.message)

  return assembleDashboardSnapshot({
    visitAppointmentIds: [
      ...new Set(
        ((visitsResult?.data ?? []) as Array<{ appointment_id: string | null }>)
          .map((r) => r.appointment_id)
          .filter((id): id is string => Boolean(id)),
      ),
    ],
    todayRows: (todayResult.data ?? []) as unknown as DashboardAppointmentRow[],
    upcomingWeekRows: (upcomingWeekResult.data ?? []) as unknown as DashboardAppointmentRow[],
    recentRegistrations: (recentResult.data ?? []) as RecentPatientRegistration[],
  })
}
