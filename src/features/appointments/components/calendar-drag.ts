import {
  isoToKolkataParts,
  parseTimeToMinutes,
} from "@/shared/lib/date"

/**
 * Pure snap/geometry helpers for TimeGrid pointer dragging.
 *
 * Everything in this module is DOM-free and unit-testable: callers pass
 * pointer minutes / column rects in, snapped+clamped ranges come out.
 * The React hook/state lives in CalendarViews (TimeGrid) because it owns
 * the scroll container, column elements and preview rendering.
 *
 * Month view pills are intentionally not draggable (grid only) — see the
 * note on MonthCalendar in CalendarViews.tsx. The pointer lifecycle,
 * column hit-testing ([data-date] columns), ghost preview and live
 * announcements live inside TimeGrid, so pill dragging would need a
 * second drag system rather than reusing the move machinery; deferred
 * until that hook is extracted.
 */

export const DRAG_ACTIVATION_PX = 4
export const TOUCH_HOLD_MS = 220
export const AUTO_SCROLL_EDGE_PX = 48
export const AUTO_SCROLL_MAX_SPEED_PX_PER_SECOND = 720

export type CalendarDragMode =
  | "move"
  | "resize-start"
  | "resize-end"
  | "create-select"

export interface DragTargetRange {
  date: string
  startMinutes: number
  endMinutes: number
  startTime24: string
  endTime24: string
}

export interface DragDropRequest {
  appointment: {
    id: string
    patient_id: string
    updated_at: string
    reason: string | null
    notes: string | null
    invitation_status: string
    status: string
    visit_id: string | null
    start_at: string
    end_at: string
    date: string
  }
  date: string
  startTime24: string
  endTime24: string
  startMinutes: number
  endMinutes: number
}

/**
 * Drag/resize eligibility (single source of truth, reused by later
 * action-bar work): only a scheduled appointment with no linked visit
 * that has not yet ended may be dragged. Past-due scheduled appointments
 * go through the Resolve/edit flow instead.
 */
export function isCalendarAppointmentDraggable(
  appointment: {
    status: string
    visit_id?: string | null
    end_at: string
  },
  nowMs: number = Date.now(),
): boolean {
  if (appointment.status !== "scheduled") return false
  if (appointment.visit_id) return false
  const endMs = new Date(appointment.end_at).getTime()
  return Number.isFinite(endMs) && endMs > nowMs
}

/**
 * True when a (fresh) row already occupies exactly the target range.
 * Used for the fresh-vs-target no-op guard: if the row already sits at
 * the drop target, the save must be skipped entirely (no invitation
 * reset, no updated_at bump) and treated as a confirmed landing.
 */
export function appointmentMatchesRange(
  row: { start_at: string; end_at: string },
  targetStartIso: string,
  targetEndIso: string,
): boolean {
  return row.start_at === targetStartIso && row.end_at === targetEndIso
}

export type DragSaveReconcileOutcome =
  | "at-target"
  | "at-origin"
  | "fetch-failed"
  | "changed-elsewhere"

/**
 * Classifies an uncertain save outcome after a throw. A failed
 * reconcile fetch is reported as "fetch-failed" (outcome unknown),
 * never as "changed-elsewhere": only a successfully fetched row with
 * different fields proves the appointment changed elsewhere. When a
 * row was found, an earlier failed day-fetch no longer matters.
 */
export function classifyDragSaveReconcile(params: {
  reconciled: { start_at: string; end_at: string } | null
  targetStartIso: string
  targetEndIso: string
  originStartIso: string
  originEndIso: string
  fetchFailed: boolean
}): DragSaveReconcileOutcome {
  const { reconciled } = params
  if (
    reconciled &&
    appointmentMatchesRange(reconciled, params.targetStartIso, params.targetEndIso)
  ) {
    return "at-target"
  }
  if (
    reconciled &&
    appointmentMatchesRange(reconciled, params.originStartIso, params.originEndIso)
  ) {
    return "at-origin"
  }
  if (!reconciled && params.fetchFailed) return "fetch-failed"
  return "changed-elsewhere"
}

/** Minimal structural shape needed for overlap checks. */
export interface DragRangeAppointment {
  id: string
  startMinutes: number
  endMinutes: number
  status?: string
  label?: string
}

export type DragInvalidReason =
  | "cross-midnight"
  | "outside-hours"
  | "too-short"
  | "past"
  | "overlap"

export interface DragValidation {
  valid: boolean
  reason: DragInvalidReason | null
  message: string | null
  conflictingAppointmentId?: string
}

/** Minutes since midnight for a normalised appointment (Kolkata wall time). */
export function appointmentRangeMinutes(appointment: {
  start_at: string
  end_at: string
}): { startMinutes: number; endMinutes: number; crossesMidnight: boolean } {
  const start = isoToKolkataParts(appointment.start_at)
  const end = isoToKolkataParts(appointment.end_at)
  const startMinutes = parseTimeToMinutes(start.time24)
  const endMinutesRaw = parseTimeToMinutes(end.time24)
  const crossesMidnight = end.date !== start.date
  return {
    startMinutes,
    endMinutes: crossesMidnight ? endMinutesRaw + 1440 : endMinutesRaw,
    crossesMidnight,
  }
}

export function minutesToTime24(totalMinutes: number): string {
  const clamped = Math.min(1440, Math.max(0, Math.round(totalMinutes)))
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`
}

export function time24ToMinutes(time24: string): number {
  return parseTimeToMinutes(time24)
}

/** Round to the nearest interval boundary, anchored at `originMinutes`. */
export function snapMinutesToInterval(
  rawMinutes: number,
  intervalMinutes: number,
  originMinutes = 0,
): number {
  if (!Number.isFinite(rawMinutes)) return originMinutes
  if (intervalMinutes <= 0) return Math.round(rawMinutes)
  return (
    originMinutes +
    Math.round((rawMinutes - originMinutes) / intervalMinutes) *
      intervalMinutes
  )
}

/** Floor to the start of the slot containing `rawMinutes`. */
export function slotStartMinutes(
  rawMinutes: number,
  intervalMinutes: number,
  originMinutes = 0,
): number {
  if (!Number.isFinite(rawMinutes)) return originMinutes
  if (intervalMinutes <= 0) return Math.round(rawMinutes)
  return (
    originMinutes +
    Math.floor((rawMinutes - originMinutes) / intervalMinutes) *
      intervalMinutes
  )
}

export function clampMinutes(value: number, min: number, max: number): number {
  if (max < min) return min
  return Math.min(max, Math.max(min, value))
}

export function hasPassedThreshold(
  startX: number,
  startY: number,
  clientX: number,
  clientY: number,
  thresholdPx = DRAG_ACTIVATION_PX,
): boolean {
  const dx = clientX - startX
  const dy = clientY - startY
  return Math.hypot(dx, dy) >= thresholdPx
}

export function formatDragDuration(durationMinutes: number): string {
  const total = Math.max(0, Math.round(durationMinutes))
  if (total < 60) return `${total} min`
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  const hourLabel = `${hours} hr${hours === 1 ? "" : "s"}`
  return minutes === 0 ? hourLabel : `${hourLabel} ${minutes} min`
}

/**
 * Move: the grabbed point keeps its offset inside the appointment, the
 * start snaps to the interval and clamps so the whole appointment stays
 * inside clinic hours.
 */
export function resolveMoveRange(params: {
  pointerMinutes: number
  grabOffsetMinutes: number
  durationMinutes: number
  intervalMinutes: number
  openingMinutes: number
  closingMinutes: number
}): { startMinutes: number; endMinutes: number } {
  const duration = Math.max(params.intervalMinutes, params.durationMinutes)
  const rawStart = params.pointerMinutes - params.grabOffsetMinutes
  const snapped = snapMinutesToInterval(
    rawStart,
    params.intervalMinutes,
    params.openingMinutes,
  )
  const start = clampMinutes(
    snapped,
    params.openingMinutes,
    Math.max(params.openingMinutes, params.closingMinutes - duration),
  )
  return { startMinutes: start, endMinutes: start + duration }
}

export function resolveResizeEndRange(params: {
  pointerMinutes: number
  fixedStartMinutes: number
  intervalMinutes: number
  openingMinutes: number
  closingMinutes: number
  minDurationMinutes: number
}): { startMinutes: number; endMinutes: number } {
  const snapped = snapMinutesToInterval(
    params.pointerMinutes,
    params.intervalMinutes,
    params.openingMinutes,
  )
  const end = clampMinutes(
    snapped,
    params.fixedStartMinutes + params.minDurationMinutes,
    params.closingMinutes,
  )
  return { startMinutes: params.fixedStartMinutes, endMinutes: end }
}

export function resolveResizeStartRange(params: {
  pointerMinutes: number
  fixedEndMinutes: number
  intervalMinutes: number
  openingMinutes: number
  closingMinutes: number
  minDurationMinutes: number
}): { startMinutes: number; endMinutes: number } {
  const snapped = snapMinutesToInterval(
    params.pointerMinutes,
    params.intervalMinutes,
    params.openingMinutes,
  )
  const start = clampMinutes(
    snapped,
    params.openingMinutes,
    params.fixedEndMinutes - params.minDurationMinutes,
  )
  return { startMinutes: start, endMinutes: params.fixedEndMinutes }
}

/**
 * Create-select: anchor slot to the slot under the pointer, in either
 * drag direction. The end is the end of the pointer's slot so a
 * single-slot selection is exactly one interval long.
 */
export function resolveCreateRange(params: {
  anchorMinutes: number
  pointerMinutes: number
  intervalMinutes: number
  openingMinutes: number
  closingMinutes: number
}): { startMinutes: number; endMinutes: number } {
  const anchor = slotStartMinutes(
    params.anchorMinutes,
    params.intervalMinutes,
    params.openingMinutes,
  )
  const current = slotStartMinutes(
    params.pointerMinutes,
    params.intervalMinutes,
    params.openingMinutes,
  )
  let start = clampMinutes(
    Math.min(anchor, current),
    params.openingMinutes,
    params.closingMinutes,
  )
  let end = clampMinutes(
    Math.max(anchor, current) + params.intervalMinutes,
    params.openingMinutes,
    params.closingMinutes,
  )
  if (end <= start) {
    end = clampMinutes(
      start + params.intervalMinutes,
      params.openingMinutes,
      params.closingMinutes,
    )
    if (end <= start) start = Math.max(params.openingMinutes, end - params.intervalMinutes)
  }
  return { startMinutes: start, endMinutes: end }
}

export function findOverlappingAppointment(
  dayAppointments: readonly DragRangeAppointment[],
  startMinutes: number,
  endMinutes: number,
  excludeAppointmentId?: string | null,
): DragRangeAppointment | null {
  for (const appointment of dayAppointments) {
    if (excludeAppointmentId && appointment.id === excludeAppointmentId) continue
    if (appointment.status && appointment.status !== "scheduled") continue
    if (startMinutes < appointment.endMinutes && appointment.startMinutes < endMinutes) {
      return appointment
    }
  }
  return null
}

export function validateDragRange(params: {
  date: string
  startMinutes: number
  endMinutes: number
  openingMinutes: number
  closingMinutes: number
  minDurationMinutes: number
  todayStr: string
  nowMinutes: number
  dayAppointments?: readonly DragRangeAppointment[]
  excludeAppointmentId?: string | null
}): DragValidation {
  const { date, startMinutes, endMinutes } = params
  if (endMinutes > 1440) {
    return {
      valid: false,
      reason: "cross-midnight",
      message: "Appointments cannot run past midnight.",
    }
  }
  if (endMinutes <= startMinutes) {
    return {
      valid: false,
      reason: "too-short",
      message: "End time must be after the start time.",
    }
  }
  if (
    startMinutes < params.openingMinutes ||
    endMinutes > params.closingMinutes
  ) {
    return {
      valid: false,
      reason: "outside-hours",
      message: "That time is outside clinic hours.",
    }
  }
  if (endMinutes - startMinutes < params.minDurationMinutes) {
    return {
      valid: false,
      reason: "too-short",
      message: `Appointments last at least ${params.minDurationMinutes} minutes.`,
    }
  }
  if (
    date < params.todayStr ||
    (date === params.todayStr && startMinutes < params.nowMinutes)
  ) {
    return {
      valid: false,
      reason: "past",
      message: "That time is in the past. Choose a future slot.",
    }
  }
  const conflict = findOverlappingAppointment(
    params.dayAppointments ?? [],
    startMinutes,
    endMinutes,
    params.excludeAppointmentId,
  )
  if (conflict) {
    return {
      valid: false,
      reason: "overlap",
      message: conflict.label
        ? `Overlaps with ${conflict.label}. Choose another slot.`
        : "That time overlaps another appointment. Choose another slot.",
      conflictingAppointmentId: conflict.id,
    }
  }
  return { valid: true, reason: null, message: null }
}

/**
 * Index of the column under `clientX` (clamped to the nearest column when
 * the pointer is outside the grid), or -1 when there are no columns.
 */
export function columnIndexAtX(
  clientX: number,
  rects: ReadonlyArray<{ left: number; right: number }>,
): number {
  if (rects.length === 0) return -1
  const containing = rects.findIndex(
    (rect) => clientX >= rect.left && clientX <= rect.right,
  )
  if (containing >= 0) return containing
  let nearest = 0
  let nearestDistance = Number.POSITIVE_INFINITY
  rects.forEach((rect, index) => {
    const center = (rect.left + rect.right) / 2
    const distance = Math.abs(clientX - center)
    if (distance < nearestDistance) {
      nearestDistance = distance
      nearest = index
    }
  })
  return nearest
}

/** Signed pixels to scroll this frame; speed grows as the edge nears. */
export function autoScrollDeltaPx(params: {
  pointerY: number
  containerTop: number
  containerBottom: number
  dtMs: number
  edgePx?: number
  maxSpeedPxPerSecond?: number
}): number {
  const edgePx = params.edgePx ?? AUTO_SCROLL_EDGE_PX
  const maxSpeed =
    params.maxSpeedPxPerSecond ?? AUTO_SCROLL_MAX_SPEED_PX_PER_SECOND
  if (params.dtMs <= 0 || edgePx <= 0) return 0
  const speedFor = (distanceFromEdge: number) => {
    const clamped = Math.max(0, distanceFromEdge)
    const proximity = 1 - Math.min(1, clamped / edgePx)
    return maxSpeed * proximity
  }
  const distanceTop = params.pointerY - params.containerTop
  const distanceBottom = params.containerBottom - params.pointerY
  if (distanceTop < edgePx) {
    return (-speedFor(distanceTop) * params.dtMs) / 1000
  }
  if (distanceBottom < edgePx) {
    return (speedFor(distanceBottom) * params.dtMs) / 1000
  }
  return 0
}
