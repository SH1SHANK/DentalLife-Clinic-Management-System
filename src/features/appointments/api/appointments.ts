import { logTelemetry } from "@/infrastructure/posthog"
import { invokeFunction } from "@/infrastructure/supabase/functions"
import type { TablesInsert, TablesUpdate } from "../../../infrastructure/supabase/database.types.ts"
import { isValidEmail } from "../../../shared/lib/email.ts"
import {
  OPD_END_HOUR,
  OPD_START_HOUR,
  SLOT_GRANULARITY_MINUTES,
  formatTime12h,
  getCurrentTimeInKolkata,
  getTodayInKolkata,
  isoToKolkataParts,
  isValidDateKey,
  kolkataDateTimeToIso,
  parseTimeToMinutes,
} from "../../../shared/lib/date.ts"
import { supabase } from "../../../infrastructure/supabase/client.ts"

export type AppointmentStatus = "scheduled" | "completed" | "cancelled" | "no_show"
export type InvitationStatus = "not_sent" | "pending" | "sent" | "failed" | "cancelled"
type InvitationOutcome = Exclude<InvitationStatus, "pending"> | "busy" | "stale"

export interface CalendarApptRow {
  id: string
  updated_at: string
  patient_id: string
  start_at: string
  end_at: string
  status: AppointmentStatus
  reason: string | null
  notes: string | null
  invitation_status: InvitationStatus
  invitation_sent_at: string | null
  invitation_error: string | null
  patients:
    | {
        full_name: string
        op_number: string
        email: string | null
        phone?: string | null
        medical_alerts?: string | null
      }
    | {
        full_name: string
        op_number: string
        email: string | null
        phone?: string | null
        medical_alerts?: string | null
      }[]
    | null
  visits?: Array<{ id: string }> | null
}

export interface NormalizedAppointment {
  id: string
  updated_at: string
  patient_id: string
  patient_name: string
  patient_op: string
  patient_email: string | null
  patient_phone?: string | null
  patient_medical_alerts?: string | null
  start_at: string
  end_at: string
  reason: string | null
  notes: string | null
  status: AppointmentStatus
  invitation_status: InvitationStatus
  invitation_sent_at: string | null
  invitation_error: string | null
  visit_id: string | null
  date: string
  timeLabel: string
  endLabel: string
}

export interface OverlapConflictRow {
  id: string
  start_at: string
  end_at: string
  patients: { full_name: string } | { full_name: string }[] | null
}

export interface AppointmentSaveDraft {
  patientId: string
  date: string
  time24: string
  endTime24: string
  reason: string
  notes: string
  editing?: AppointmentVersion | null
}

type AppointmentVersion = Pick<CalendarApptRow, "id" | "updated_at">
type SavedAppointment = Pick<CalendarApptRow, "id" | "updated_at" | "invitation_status">
type AppointmentWrite = {
  data: SavedAppointment | null
  error: { code?: string; message: string } | null
}

export type SaveAppointmentResult =
  | { ok: true; invitationFailed: boolean; appointmentId: string }
  | { ok: false; message: string; stale?: boolean }

export interface AppointmentAdapter {
  listInRange: (startIso: string, endIso: string) => Promise<CalendarApptRow[]>
  listStartAtsInRange: (startIso: string, endIso: string) => Promise<string[]>
  findOverlaps: (
    startIso: string,
    endIso: string,
    excludeId?: string
  ) => Promise<OverlapConflictRow[]>
  insertAppointment: (payload: TablesInsert<"appointments">) => Promise<AppointmentWrite>
  updateScheduledAppointment: (
    appointment: AppointmentVersion,
    payload: TablesUpdate<"appointments">
  ) => Promise<AppointmentWrite>
  invokeCalendarRetry: (appointment: AppointmentVersion) => Promise<InvitationOutcome>
}

export const supabaseAppointmentAdapter: AppointmentAdapter = {
  async listInRange(startIso, endIso) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase
      .from("appointments")
      .select(
        "id, updated_at, patient_id, start_at, end_at, status, reason, notes, invitation_status, invitation_sent_at, invitation_error, patients(full_name, op_number, email, phone, medical_alerts), visits(id)"
      )
      .gte("start_at", startIso)
      .lt("start_at", endIso)
      .order("start_at", { ascending: true })
    if (error) throw new Error(error.message)
    return (data ?? []) as CalendarApptRow[]
  },

  async listStartAtsInRange(startIso, endIso) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase
      .from("appointments")
      .select("start_at")
      .gte("start_at", startIso)
      .lt("start_at", endIso)
    if (error) throw new Error(error.message)
    return ((data ?? []) as Array<{ start_at: string }>).map((r) => r.start_at)
  },

  async findOverlaps(startIso, endIso, excludeId) {
    if (!supabase) throw new Error("Database client is not configured.")
    let req = supabase
      .from("appointments")
      .select("id, start_at, end_at, patients(full_name)")
      .eq("status", "scheduled")
      .lt("start_at", endIso)
      .gt("end_at", startIso)
    if (excludeId) {
      req = req.neq("id", excludeId)
    }
    const { data, error } = await req
    if (error) throw new Error(error.message)
    return (data ?? []) as OverlapConflictRow[]
  },

  // Writes go through SECURITY DEFINER RPCs (Phase 13.6.2): direct table
  // INSERT/UPDATE grants were revoked, so revision checks, scheduled-only
  // edits and staff authorization are enforced in the database.
  async insertAppointment(payload) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase.rpc("save_appointment_tx", {
      p_patient_id: payload.patient_id as string,
      p_start_at: payload.start_at as string,
      p_end_at: payload.end_at as string,
      p_reason: (payload.reason as string | null | undefined) ?? null,
      p_notes: (payload.notes as string | null | undefined) ?? null,
    })
    return { data: data as SavedAppointment | null, error }
  },

  async updateScheduledAppointment(appointment, payload) {
    if (!supabase) throw new Error("Database client is not configured.")
    const isStatusOnly =
      payload.status !== undefined && Object.keys(payload).length === 1
    if (isStatusOnly) {
      const { data, error } = await supabase.rpc("transition_appointment_status", {
        p_appointment_id: appointment.id,
        p_expected_updated_at: appointment.updated_at,
        p_status: payload.status as string,
      })
      // PT409 = validation/stale from the RPC; null data signals stale.
      return {
        data: error ? null : (data as SavedAppointment | null),
        error: error?.code === "PT409" ? null : error,
      }
    }
    const { data, error } = await supabase.rpc("save_appointment_tx", {
      p_patient_id: payload.patient_id as string,
      p_start_at: payload.start_at as string,
      p_end_at: payload.end_at as string,
      p_reason: (payload.reason as string | null | undefined) ?? null,
      p_notes: (payload.notes as string | null | undefined) ?? null,
      p_editing_id: appointment.id,
      p_expected_updated_at: appointment.updated_at,
    })
    return {
      data: error ? null : (data as SavedAppointment | null),
      error,
    }
  },

  async invokeCalendarRetry({ id, updated_at }) {
    try {
      const { status } = await invokeFunction<{ status: InvitationOutcome }>("google-calendar", {
        body: { action: "invite", appointmentId: id, updatedAt: updated_at },
      })
      return status
    } catch (error) {
      void import("@/infrastructure/posthog")
        .then((m) => m.captureHandledError(error, "google"))
        .catch(() => undefined)
      throw error
    }
  },
}

export function isValidInviteEmail(email: string | null | undefined): boolean {
  return isValidEmail(email)
}

/** Scheduling rules sourced from database-backed clinic settings. */
export interface AppointmentSlotSettings {
  openingMinutes: number
  closingMinutes: number
  slotIntervalMinutes: number
  /** ISO weekday numbers, 1=Monday .. 7=Sunday. */
  workingDays: number[]
  allowOutOfHours: boolean
}

function minutesToTime24(totalMinutes: number): string {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440
  return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`
}

export function validateAppointmentSlot(params: {
  hasPatient: boolean
  date: string
  time24: string
  endTime24: string
  today?: string
  nowTime?: string
  settings?: AppointmentSlotSettings
}): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!params.hasPatient) {
    errors.patient = "Select a patient."
  }

  const today = params.today ?? getTodayInKolkata()
  const nowTime = params.nowTime ?? getCurrentTimeInKolkata()
  const settings = params.settings
  const openingMinutes = settings?.openingMinutes ?? OPD_START_HOUR * 60
  const closingMinutes = settings?.closingMinutes ?? OPD_END_HOUR * 60
  const intervalMinutes =
    settings?.slotIntervalMinutes ?? SLOT_GRANULARITY_MINUTES
  const allowOutOfHours = settings?.allowOutOfHours ?? false

  if (!params.date || !isValidDateKey(params.date)) {
    errors.date = "Select a date."
  } else if (params.date < today) {
    errors.date = "Date cannot be in the past."
  } else if (settings) {
    const [y, m, d] = params.date.split("-").map(Number)
    const utc = new Date(Date.UTC(y, m - 1, d, 12))
    const isoDay = ((utc.getUTCDay() + 6) % 7) + 1
    if (!settings.workingDays.includes(isoDay)) {
      const weekday = new Intl.DateTimeFormat("en-IN", {
        timeZone: "UTC",
        weekday: "long",
      }).format(utc)
      errors.date = `Clinic is closed on ${weekday}s.`
    }
  }

  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(params.time24)) {
    errors.time24 = "Select a time."
  } else {
    const mins = parseTimeToMinutes(params.time24)
    if (!allowOutOfHours && (mins < openingMinutes || mins > closingMinutes)) {
      errors.time24 = `Time must be between ${formatTime12h(minutesToTime24(openingMinutes))} and ${formatTime12h(minutesToTime24(closingMinutes))}.`
    } else if (mins % intervalMinutes !== 0) {
      errors.time24 = `Use ${intervalMinutes}-minute slot intervals.`
    } else if (params.date === today && params.time24 < nowTime) {
      errors.time24 = "Time cannot be in the past for today."
    }
  }

  const startMinutes = parseTimeToMinutes(params.time24)
  const endMinutes = parseTimeToMinutes(params.endTime24)
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(params.endTime24)) {
    errors.endTime24 = "Select an end time."
  } else if (endMinutes <= startMinutes) {
    errors.endTime24 = "End time must be later than start time."
  } else if (!allowOutOfHours && endMinutes > closingMinutes) {
    errors.endTime24 = `The appointment must end by ${formatTime12h(minutesToTime24(closingMinutes))}.`
  } else if (endMinutes % intervalMinutes !== 0) {
    errors.endTime24 = `Use ${intervalMinutes}-minute slot intervals.`
  }

  return errors
}

function minutesFromIso(value: string): number {
  const { time24 } = isoToKolkataParts(value)
  const [hours, minutes] = time24.split(":").map(Number)
  return hours * 60 + minutes
}

export function positionAppointments<T extends { start_at: string; end_at: string }>(
  appointments: T[],
  pixelsPerMinute = 1.6,
  openingMinutes: number = OPD_START_HOUR * 60,
  closingMinutes: number = OPD_END_HOUR * 60,
): Array<{
  appointment: T
  top: number
  height: number
  lane: number
  laneCount: number
}> {
  const startLimit = openingMinutes
  const endLimit = closingMinutes
  const events = appointments
    .map((appointment) => ({
      appointment,
      start: Math.max(startLimit, minutesFromIso(appointment.start_at)),
      end: Math.min(endLimit, minutesFromIso(appointment.end_at)),
    }))
    .filter((event) => event.end > event.start)
    .sort((a, b) => a.start - b.start)

  const positioned: Array<{
    appointment: T
    top: number
    height: number
    lane: number
    laneCount: number
  }> = []
  let cluster: typeof events = []
  let clusterEnd = -1

  const placeCluster = () => {
    const laneEnds: number[] = []
    const start = positioned.length
    cluster.forEach((event) => {
      let lane = laneEnds.findIndex((end) => end <= event.start)
      if (lane < 0) lane = laneEnds.length
      laneEnds[lane] = event.end
      positioned.push({
        appointment: event.appointment,
        top: (event.start - startLimit) * pixelsPerMinute + 2,
        height: Math.max(18, (event.end - event.start) * pixelsPerMinute - 4),
        lane,
        laneCount: 0,
      })
    })
    const laneCount = laneEnds.length
    positioned.slice(start).forEach((event) => {
      event.laneCount = laneCount
    })
    cluster = []
  }

  events.forEach((event) => {
    if (cluster.length && event.start >= clusterEnd) placeCluster()
    cluster.push(event)
    clusterEnd = Math.max(clusterEnd, event.end)
  })
  if (cluster.length) placeCluster()
  return positioned
}

export function normalizeAppointmentRow(row: CalendarApptRow): NormalizedAppointment {
  const patient = Array.isArray(row.patients) ? row.patients[0] : row.patients
  const start = isoToKolkataParts(row.start_at)
  const end = isoToKolkataParts(row.end_at)
  return {
    id: row.id,
    updated_at: row.updated_at,
    patient_id: row.patient_id,
    patient_name: patient?.full_name ?? "Patient",
    patient_op: patient?.op_number ?? "",
    patient_email: patient?.email ?? null,
    patient_phone: patient?.phone ?? null,
    patient_medical_alerts: patient?.medical_alerts ?? null,
    start_at: row.start_at,
    end_at: row.end_at,
    reason: row.reason,
    notes: row.notes,
    status: row.status,
    invitation_status: row.invitation_status,
    invitation_sent_at: row.invitation_sent_at,
    invitation_error: row.invitation_error,
    visit_id: row.visits?.[0]?.id ?? null,
    date: start.date,
    timeLabel: start.timeLabel,
    endLabel: end.timeLabel,
  }
}

export async function listAppointmentsInRange(
  rangeStartDate: string,
  rangeEndDate: string,
  adapter: AppointmentAdapter = supabaseAppointmentAdapter
): Promise<NormalizedAppointment[]> {
  const rows = await adapter.listInRange(
    kolkataDateTimeToIso(rangeStartDate, "00:00"),
    kolkataDateTimeToIso(rangeEndDate, "00:00")
  )
  return rows.map(normalizeAppointmentRow)
}

/** Appointment history for one patient (patient record view, Phase 12.3). */
export async function listAppointmentsForPatient(
  patientId: string,
): Promise<NormalizedAppointment[]> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { data, error } = await supabase
    .from("appointments")
    .select(
      "id, updated_at, patient_id, start_at, end_at, status, reason, notes, invitation_status, invitation_sent_at, invitation_error, patients(full_name, op_number, email, phone, medical_alerts), visits(id)",
    )
    .eq("patient_id", patientId)
    .order("start_at", { ascending: false })
    .limit(60)
  if (error) throw new Error(error.message)
  return ((data ?? []) as CalendarApptRow[]).map(normalizeAppointmentRow)
}

export async function listMonthAppointmentDates(
  rangeStartDate: string,
  rangeEndDate: string,
  adapter: AppointmentAdapter = supabaseAppointmentAdapter
): Promise<string[]> {
  const startAts = await adapter.listStartAtsInRange(
    kolkataDateTimeToIso(rangeStartDate, "00:00"),
    kolkataDateTimeToIso(rangeEndDate, "00:00")
  )
  return [...new Set(startAts.map((s) => isoToKolkataParts(s).date))]
}

const STALE_APPOINTMENT_MSG =
  "This appointment changed. Close and reopen it to see the latest details."

// PostgreSQL already committed the booking. Never suggest repeating the
// appointment write just because the separate invitation request failed.
async function invitationFailed(appointment: SavedAppointment, adapter: AppointmentAdapter) {
  if (appointment.invitation_status !== "pending") return appointment.invitation_status === "failed"
  try {
    const status = await adapter.invokeCalendarRetry(appointment)
    return status !== "sent" && status !== "cancelled" && status !== "not_sent"
  } catch {
    return true
  }
}

export async function saveAppointment(
  draft: AppointmentSaveDraft,
  adapter: AppointmentAdapter = supabaseAppointmentAdapter
): Promise<SaveAppointmentResult> {
  const startedAt = performance.now()
  const logSave = (outcome: string, level: "info" | "warn" | "error", errorClass?: string) => {
    void logTelemetry(level, "appointment.save", outcome, {
      duration_ms: performance.now() - startedAt,
      source: "appointments",
      ...(errorClass ? { error_class: errorClass } : {}),
    })
  }
  const startIso = kolkataDateTimeToIso(draft.date, draft.time24)
  const endIso = kolkataDateTimeToIso(draft.date, draft.endTime24)

  const conflicts = await adapter.findOverlaps(startIso, endIso, draft.editing?.id)
  if (conflicts.length > 0) {
    logSave("conflict", "warn")
    const first = conflicts[0]
    const pName = Array.isArray(first.patients)
      ? first.patients[0]?.full_name
      : first.patients?.full_name
    const conflictTime = isoToKolkataParts(first.start_at).timeLabel
    return {
      ok: false,
      message: `Time slot overlaps with ${pName ?? "another patient"} at ${conflictTime}.`,
    }
  }

  const payload = {
    patient_id: draft.patientId,
    start_at: startIso,
    end_at: endIso,
    status: "scheduled",
    reason: draft.reason.trim() || null,
    notes: draft.notes.trim() || null,
  }

  const result = draft.editing
    ? await adapter.updateScheduledAppointment(draft.editing, payload)
    : await adapter.insertAppointment(payload)

  if (result.error) {
    logSave("failure", "error", result.error.code)
    if (result.error.code === "23P01") {
      return {
        ok: false,
        message: `This time slot (${formatTime12h(draft.time24)}) is already booked. Choose another time.`,
      }
    }
    return { ok: false, message: result.error.message }
  }

  if (!result.data) {
    logSave("stale", "warn")
    return {
      ok: false,
      stale: true,
      message: STALE_APPOINTMENT_MSG,
    }
  }

  logSave("success", "info")
  const failed = await invitationFailed(result.data, adapter)
  if (failed) {
    // The booking succeeded but its Google invitation did not;
    // log it separately so sync failures are visible apart from
    // mutation outcomes (no clinical data in the record).
    void logTelemetry("warn", "google.invitation", "invitation_failed", {
      duration_ms: performance.now() - startedAt,
      source: "google",
    })
  }
  return {
    ok: true,
    invitationFailed: failed,
    appointmentId: result.data.id,
  }
}

export async function transitionAppointmentStatus(
  appointment: AppointmentVersion,
  status: AppointmentStatus,
  adapter: AppointmentAdapter = supabaseAppointmentAdapter
): Promise<SaveAppointmentResult> {
  const startedAt = performance.now()
  const logTransition = (outcome: string, level: "info" | "warn" | "error", errorClass?: string) => {
    void logTelemetry(level, "appointment.status_transition", outcome, {
      duration_ms: performance.now() - startedAt,
      source: "appointments",
      ...(errorClass ? { error_class: errorClass } : {}),
    })
  }
  const { data, error } = await adapter.updateScheduledAppointment(appointment, { status })
  if (error) {
    logTransition("failure", "error", error.code)
    return { ok: false, message: error.message }
  }
  if (!data) {
    logTransition("stale", "warn")
    return {
      ok: false,
      stale: true,
      message: STALE_APPOINTMENT_MSG,
    }
  }
  logTransition("success", "info")
  return {
    ok: true,
    invitationFailed: status === "cancelled" && await invitationFailed(data, adapter),
    appointmentId: data.id,
  }
}

export async function retryInvitation(appointment: AppointmentVersion) {
  const startedAt = performance.now()
  try {
    const status = await supabaseAppointmentAdapter.invokeCalendarRetry(appointment)
    // Bucket unknown edge statuses to a fixed outcome so governed
    // failure sets stay enumerable (no free-form passthrough).
    const outcome =
      status === "sent" || status === "cancelled"
        ? "success"
        : status === "busy" ||
            status === "stale" ||
            status === "not_sent" ||
            status === "failed"
          ? status
          : "other_failure"
    void logTelemetry(
      outcome === "success" ? "info" : "warn",
      "google.invitation",
      outcome,
      {
        duration_ms: performance.now() - startedAt,
        source: "google",
      },
    )
    return status
  } catch (error) {
    void logTelemetry("error", "google.invitation", "failure", {
      duration_ms: performance.now() - startedAt,
      source: "google",
      error_class: error instanceof Error ? error.name : undefined,
    })
    throw error
  }
}
