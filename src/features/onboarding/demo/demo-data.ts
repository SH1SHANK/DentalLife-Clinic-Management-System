import type { NormalizedAppointment } from "@/features/appointments"
import {
  clampMinutes,
  minutesToTime24,
  slotStartMinutes,
} from "@/features/appointments"
import {
  currentDate,
  formatTime12h,
  getCurrentTimeInKolkata,
  getTodayInKolkata,
  kolkataDateTimeToIso,
  parseTimeToMinutes,
} from "@/shared/lib/date"

/**
 * Fictional practice dataset for first-run onboarding demos.
 *
 * Safety contract: every appointment here is invented sample data with
 * obviously fictional names ("Sample Patient A" …) and DEMO ids. Nothing
 * in this module imports Supabase, a query client, or any mutation; the
 * appointment shape is a type-only import, so this file is structurally
 * incapable of reading or writing real clinic data. Consumers keep all
 * demo state in local component state.
 */

/** Visible practice label (content-agent copy) reused by both demos. */
export const DEMO_LABEL = "Practice appointment — not a real booking"

/** Visible chapter label for the ConnectedDay demo. */
export const DEMO_EXAMPLE_DAY_LABEL = "Example day"

/** Demo day window for the drag demo (practice hours, not clinic settings). */
export const DEMO_DAY_OPEN_MINUTES = 9 * 60
export const DEMO_DAY_CLOSE_MINUTES = 18 * 60
/** 30 minutes mirrors the production TimeGrid SLOT_MINUTES in CalendarViews. */
export const DEMO_DAY_SLOT_MINUTES = 30
export const DEMO_DAY_DURATION_MINUTES = 30

export type DemoAppointment = NormalizedAppointment

const nowAtInit = currentDate()

/** Today's date key in Asia/Kolkata, computed once at module init. */
export const DEMO_TODAY_KEY: string = getTodayInKolkata(nowAtInit)

/** Current Kolkata wall-clock minutes since midnight at module init. */
export const DEMO_NOW_MINUTES: number = parseTimeToMinutes(
  getCurrentTimeInKolkata(nowAtInit),
)

/**
 * Slot-snapped start near "now + offset", clamped into the caller's window.
 * Pure (calendar-drag slot/clamp helpers) so tests can pin the behaviour
 * without mocking the clock.
 */
export function demoSlotStartNear(
  nowMinutes: number,
  offsetMinutes: number,
  minStartMinutes: number,
  maxStartMinutes: number,
): number {
  const snapped = slotStartMinutes(
    nowMinutes + offsetMinutes,
    DEMO_DAY_SLOT_MINUTES,
    DEMO_DAY_OPEN_MINUTES,
  )
  return clampMinutes(snapped, minStartMinutes, maxStartMinutes)
}

interface DemoAppointmentSeed {
  id: string
  patientId: string
  patientName: string
  patientOp: string
  startMinutes: number
  reason: string
  status: NormalizedAppointment["status"]
}

function makeDemoAppointment(
  todayKey: string,
  seed: DemoAppointmentSeed,
): DemoAppointment {
  const endMinutes = seed.startMinutes + DEMO_DAY_DURATION_MINUTES
  const startTime24 = minutesToTime24(seed.startMinutes)
  const endTime24 = minutesToTime24(endMinutes)
  return {
    id: seed.id,
    updated_at: kolkataDateTimeToIso(todayKey, startTime24),
    patient_id: seed.patientId,
    patient_name: seed.patientName,
    patient_op: seed.patientOp,
    patient_email: null,
    patient_phone: null,
    patient_medical_alerts: null,
    start_at: kolkataDateTimeToIso(todayKey, startTime24),
    end_at: kolkataDateTimeToIso(todayKey, endTime24),
    reason: seed.reason,
    notes: null,
    status: seed.status,
    invitation_status: "not_sent",
    invitation_sent_at: null,
    invitation_error: null,
    visit_id: null,
    date: todayKey,
    timeLabel: formatTime12h(startTime24),
    endLabel: formatTime12h(endTime24),
  }
}

/**
 * Three fictional appointments placed relative to `nowMinutes` so the
 * example day always looks alive (one completed, two still to come),
 * clamped inside the 09:00–18:00 practice window with non-overlapping
 * 30-minute slots regardless of the time of day the tour is opened.
 */
export function demoAppointmentsForNow(
  nowMinutes: number,
  todayKey: string,
): DemoAppointment[] {
  const completedStart = demoSlotStartNear(
    nowMinutes,
    -30,
    DEMO_DAY_OPEN_MINUTES,
    DEMO_DAY_CLOSE_MINUTES - 90,
  )
  const nextStart = demoSlotStartNear(
    nowMinutes,
    30,
    DEMO_DAY_OPEN_MINUTES + DEMO_DAY_SLOT_MINUTES,
    DEMO_DAY_CLOSE_MINUTES - 60,
  )
  const laterStart = demoSlotStartNear(
    nowMinutes,
    90,
    DEMO_DAY_OPEN_MINUTES + 60,
    DEMO_DAY_CLOSE_MINUTES - DEMO_DAY_DURATION_MINUTES,
  )
  return [
    makeDemoAppointment(todayKey, {
      id: "demo-appt-completed",
      patientId: "demo-patient-a",
      patientName: "Sample Patient A",
      patientOp: "S-001",
      startMinutes: completedStart,
      reason: "Consultation",
      status: "completed",
    }),
    makeDemoAppointment(todayKey, {
      id: "demo-appt-next",
      patientId: "demo-patient-b",
      patientName: "Sample Patient B",
      patientOp: "S-002",
      startMinutes: nextStart,
      reason: "Hygiene review",
      status: "scheduled",
    }),
    makeDemoAppointment(todayKey, {
      id: "demo-appt-later",
      patientId: "demo-patient-c",
      patientName: "Sample Patient C",
      patientOp: "S-003",
      startMinutes: laterStart,
      reason: "Consultation",
      status: "scheduled",
    }),
  ]
}

/** The shared fictional dataset used by the ConnectedDay demo. */
export const DEMO_APPOINTMENTS: DemoAppointment[] = demoAppointmentsForNow(
  DEMO_NOW_MINUTES,
  DEMO_TODAY_KEY,
)

/**
 * Fixed practice ranges for the AppointmentDragDemo day column. These are
 * deliberately clock-independent (a fixed 10:00 target and an 11:00 fixed
 * neighbour inside the 09:00–18:00 practice window) so the signature drag
 * behaves identically whenever the tour runs; only the now-line follows
 * the real clock.
 */
export interface DemoDragRange {
  id: string
  patientId: string
  patientName: string
  patientOp: string
  reason: string
  startMinutes: number
  endMinutes: number
}

export const DEMO_DRAG_TARGET_ID = "demo-drag-target"
export const DEMO_DRAG_FIXED_ID = "demo-drag-fixed"

export const DEMO_DRAG_TARGET: DemoDragRange = {
  id: DEMO_DRAG_TARGET_ID,
  patientId: "demo-patient-d",
  patientName: "Sample Patient D",
  patientOp: "S-004",
  reason: "Consultation",
  startMinutes: 600,
  endMinutes: 630,
}

export const DEMO_DRAG_FIXED: DemoDragRange = {
  id: DEMO_DRAG_FIXED_ID,
  patientId: "demo-patient-e",
  patientName: "Sample Patient E",
  patientOp: "S-005",
  reason: "Hygiene review",
  startMinutes: 660,
  endMinutes: 690,
}
