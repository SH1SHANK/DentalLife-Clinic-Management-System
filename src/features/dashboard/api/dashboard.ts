import {
  supabaseAppointmentAdapter,
  type CalendarApptRow,
  type NormalizedAppointment,
} from "../../appointments/index.ts"
import {
  getTodayInKolkata,
  isoToKolkataParts,
  kolkataDateTimeToIso,
} from "../../../shared/lib/date.ts"
import { supabase } from "../../../infrastructure/supabase/client.ts"

export interface PendingAccessRow {
  id: string
  full_name: string
  designation: string | null
  requested_at: string
}

export interface RecentRegistrationRow {
  id: string
  full_name: string
  op_number: string
  created_at: string
}

export interface DashboardSnapshot {
  today: NormalizedAppointment[]
  upcoming: NormalizedAppointment[]
  upcomingCount: number
  activePatients: number
  registeredThisWeek: number
  recentRegistrations: RecentRegistrationRow[]
  pendingAccess: PendingAccessRow[] | null
  pendingAccessCount: number
}

function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10)
}

function normalizeAppointment(row: CalendarApptRow): NormalizedAppointment {
  const patient = Array.isArray(row.patients) ? row.patients[0] : row.patients
  const start = isoToKolkataParts(row.start_at)
  const end = isoToKolkataParts(row.end_at)
  return {
    id: row.id,
    patient_id: row.patient_id,
    patient_name: patient?.full_name ?? "Unknown patient",
    patient_op: patient?.op_number ?? "—",
    patient_email: patient?.email ?? null,
    start_at: row.start_at,
    end_at: row.end_at,
    reason: row.reason,
    notes: row.notes,
    status: row.status,
    google_sync_status: row.google_sync_status,
    google_synced_at: row.google_synced_at,
    google_sync_error: row.google_sync_error,
    date: start.date,
    timeLabel: start.timeLabel,
    endLabel: end.timeLabel,
  }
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

  const [todayRows, upcomingRows, activePatients, registeredThisWeek, recent] =
    await Promise.all([
      supabaseAppointmentAdapter.listInRange(todayStart, tomorrowStart),
      supabaseAppointmentAdapter.listInRange(tomorrowStart, weekEnd),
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
        .limit(5),
    ])

  for (const result of [activePatients, registeredThisWeek, recent]) {
    if (result.error) throw new Error(result.error.message)
  }

  let pendingAccess: PendingAccessRow[] | null = null
  let pendingAccessCount = 0
  if (options.includeAccessRequests) {
    const pending = await supabase
      .from("access_requests")
      .select("id, full_name, designation, requested_at", { count: "exact" })
      .eq("status", "pending")
      .order("requested_at", { ascending: true })
      .limit(3)
    if (pending.error) throw new Error(pending.error.message)
    pendingAccess = (pending.data ?? []) as PendingAccessRow[]
    pendingAccessCount = pending.count ?? pendingAccess.length
  }

  const upcomingNormalized = upcomingRows
    .filter((row) => row.status === "scheduled")
    .map(normalizeAppointment)

  return {
    today: todayRows.map(normalizeAppointment),
    upcoming: upcomingNormalized.slice(0, 5),
    upcomingCount: upcomingNormalized.length,
    activePatients: activePatients.count ?? 0,
    registeredThisWeek: registeredThisWeek.count ?? 0,
    recentRegistrations: (recent.data ?? []) as RecentRegistrationRow[],
    pendingAccess,
    pendingAccessCount,
  }
}
