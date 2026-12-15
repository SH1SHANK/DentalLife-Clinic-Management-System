import assert from "node:assert/strict"
import { test } from "vitest"
import {
  appointmentRangeMinutes,
  autoScrollDeltaPx,
  columnIndexAtX,
  formatDragDuration,
  isCalendarAppointmentDraggable,
  minutesToTime24,
  resolveCreateRange,
  resolveMoveRange,
  resolveResizeEndRange,
  resolveResizeStartRange,
  slotStartMinutes,
  snapMinutesToInterval,
  validateDragRange,
} from "./calendar-drag.ts"

const OPENING = 540 // 09:00
const CLOSING = 1200 // 20:00

test("snapMinutesToInterval rounds to the nearest slot boundary from opening", () => {
  assert.equal(snapMinutesToInterval(607, 30, OPENING), 600)
  assert.equal(snapMinutesToInterval(614, 30, OPENING), 600)
  assert.equal(snapMinutesToInterval(616, 30, OPENING), 630)
  assert.equal(snapMinutesToInterval(545, 30, OPENING), 540)
  assert.equal(slotStartMinutes(629, 30, OPENING), 600)
  assert.equal(slotStartMinutes(600, 30, OPENING), 600)
})

test("resolveMoveRange keeps grab offset and clamps inside clinic hours", () => {
  const moved = resolveMoveRange({
    pointerMinutes: 665,
    grabOffsetMinutes: 15,
    durationMinutes: 30,
    intervalMinutes: 30,
    openingMinutes: OPENING,
    closingMinutes: CLOSING,
  })
  assert.deepEqual(moved, { startMinutes: 660, endMinutes: 690 })

  const clampedLate = resolveMoveRange({
    pointerMinutes: 1430,
    grabOffsetMinutes: 0,
    durationMinutes: 30,
    intervalMinutes: 30,
    openingMinutes: OPENING,
    closingMinutes: CLOSING,
  })
  assert.deepEqual(clampedLate, { startMinutes: 1170, endMinutes: 1200 })

  const clampedEarly = resolveMoveRange({
    pointerMinutes: 300,
    grabOffsetMinutes: 0,
    durationMinutes: 60,
    intervalMinutes: 30,
    openingMinutes: OPENING,
    closingMinutes: CLOSING,
  })
  assert.deepEqual(clampedEarly, { startMinutes: 540, endMinutes: 600 })
})

test("resize resolvers enforce the minimum one-slot duration", () => {
  assert.deepEqual(
    resolveResizeEndRange({
      pointerMinutes: 600,
      fixedStartMinutes: 600,
      intervalMinutes: 30,
      openingMinutes: OPENING,
      closingMinutes: CLOSING,
      minDurationMinutes: 30,
    }),
    { startMinutes: 600, endMinutes: 630 },
  )
  assert.deepEqual(
    resolveResizeEndRange({
      pointerMinutes: 1500,
      fixedStartMinutes: 600,
      intervalMinutes: 30,
      openingMinutes: OPENING,
      closingMinutes: CLOSING,
      minDurationMinutes: 30,
    }),
    { startMinutes: 600, endMinutes: 1200 },
  )
  assert.deepEqual(
    resolveResizeStartRange({
      pointerMinutes: 630,
      fixedEndMinutes: 660,
      intervalMinutes: 30,
      openingMinutes: OPENING,
      closingMinutes: CLOSING,
      minDurationMinutes: 30,
    }),
    { startMinutes: 630, endMinutes: 660 },
  )
  assert.deepEqual(
    resolveResizeStartRange({
      pointerMinutes: 100,
      fixedEndMinutes: 660,
      intervalMinutes: 30,
      openingMinutes: OPENING,
      closingMinutes: CLOSING,
      minDurationMinutes: 30,
    }),
    { startMinutes: 540, endMinutes: 660 },
  )
})

test("resolveCreateRange selects anchor-to-pointer slots in both directions", () => {
  assert.deepEqual(
    resolveCreateRange({
      anchorMinutes: 600,
      pointerMinutes: 665,
      intervalMinutes: 30,
      openingMinutes: OPENING,
      closingMinutes: CLOSING,
    }),
    { startMinutes: 600, endMinutes: 690 },
  )
  assert.deepEqual(
    resolveCreateRange({
      anchorMinutes: 660,
      pointerMinutes: 605,
      intervalMinutes: 30,
      openingMinutes: OPENING,
      closingMinutes: CLOSING,
    }),
    { startMinutes: 600, endMinutes: 690 },
  )
  assert.deepEqual(
    resolveCreateRange({
      anchorMinutes: 600,
      pointerMinutes: 610,
      intervalMinutes: 30,
      openingMinutes: OPENING,
      closingMinutes: CLOSING,
    }),
    { startMinutes: 600, endMinutes: 630 },
  )
})

test("validateDragRange rejects cross-midnight, outside hours, too-short and past slots", () => {
  const base = {
    openingMinutes: OPENING,
    closingMinutes: CLOSING,
    minDurationMinutes: 30,
    todayStr: "2026-12-15",
    nowMinutes: 600,
    dayAppointments: [],
  }
  assert.equal(
    validateDragRange({ ...base, date: "2026-12-16", startMinutes: 1410, endMinutes: 1470 }).reason,
    "cross-midnight",
  )
  assert.equal(
    validateDragRange({ ...base, date: "2026-12-16", startMinutes: 510, endMinutes: 540 }).reason,
    "outside-hours",
  )
  assert.equal(
    validateDragRange({ ...base, date: "2026-12-16", startMinutes: 1180, endMinutes: 1210 }).reason,
    "outside-hours",
  )
  assert.equal(
    validateDragRange({ ...base, date: "2026-12-16", startMinutes: 600, endMinutes: 615 }).reason,
    "too-short",
  )
  assert.equal(
    validateDragRange({ ...base, date: "2026-12-15", startMinutes: 570, endMinutes: 600 }).reason,
    "past",
  )
  assert.equal(
    validateDragRange({ ...base, date: "2026-12-14", startMinutes: 600, endMinutes: 630 }).reason,
    "past",
  )
  assert.deepEqual(
    validateDragRange({ ...base, date: "2026-12-16", startMinutes: 600, endMinutes: 630 }),
    { valid: true, reason: null, message: null },
  )
})

test("validateDragRange detects overlaps with scheduled neighbours, excluding self", () => {
  const neighbours = [
    { id: "self", startMinutes: 600, endMinutes: 630, status: "scheduled" },
    { id: "other", startMinutes: 660, endMinutes: 720, status: "scheduled", label: "Asha Rao" },
    { id: "cancelled-one", startMinutes: 780, endMinutes: 810, status: "cancelled" },
  ]
  const base = {
    date: "2026-12-16",
    openingMinutes: OPENING,
    closingMinutes: CLOSING,
    minDurationMinutes: 30,
    todayStr: "2026-12-15",
    nowMinutes: 0,
    dayAppointments: neighbours,
    excludeAppointmentId: "self",
  }
  const overlap = validateDragRange({ ...base, startMinutes: 690, endMinutes: 720 })
  assert.equal(overlap.valid, false)
  assert.equal(overlap.reason, "overlap")
  assert.equal(overlap.conflictingAppointmentId, "other")
  assert.match(overlap.message ?? "", /Asha Rao/)
  // Self-overlap at the original slot is allowed; cancelled events don't block.
  assert.equal(validateDragRange({ ...base, startMinutes: 600, endMinutes: 630 }).valid, true)
  assert.equal(validateDragRange({ ...base, startMinutes: 780, endMinutes: 810 }).valid, true)
})

test("columnIndexAtX contains, then clamps to the nearest column", () => {
  const rects = [
    { left: 100, right: 200 },
    { left: 200, right: 300 },
    { left: 300, right: 400 },
  ]
  assert.equal(columnIndexAtX(150, rects), 0)
  assert.equal(columnIndexAtX(350, rects), 2)
  assert.equal(columnIndexAtX(40, rects), 0)
  assert.equal(columnIndexAtX(900, rects), 2)
  assert.equal(columnIndexAtX(150, []), -1)
})

test("autoScrollDeltaPx is proportional to edge proximity and signed", () => {
  const nearTop = autoScrollDeltaPx({
    pointerY: 110,
    containerTop: 100,
    containerBottom: 700,
    dtMs: 100,
  })
  const nearBottom = autoScrollDeltaPx({
    pointerY: 690,
    containerTop: 100,
    containerBottom: 700,
    dtMs: 100,
  })
  const middle = autoScrollDeltaPx({
    pointerY: 400,
    containerTop: 100,
    containerBottom: 700,
    dtMs: 100,
  })
  assert.ok(nearTop < 0)
  assert.ok(nearBottom > 0)
  assert.equal(middle, 0)
  const closerToEdge = autoScrollDeltaPx({
    pointerY: 102,
    containerTop: 100,
    containerBottom: 700,
    dtMs: 100,
  })
  assert.ok(Math.abs(closerToEdge) > Math.abs(nearTop))
})

test("isCalendarAppointmentDraggable requires scheduled, no visit, and not past due", () => {
  const now = Date.parse("2026-12-15T10:00:00+05:30")
  const future = {
    status: "scheduled",
    visit_id: null,
    end_at: "2026-12-15T12:00:00+05:30",
  }
  assert.equal(isCalendarAppointmentDraggable(future, now), true)
  assert.equal(
    isCalendarAppointmentDraggable({ ...future, status: "completed" }, now),
    false,
  )
  assert.equal(
    isCalendarAppointmentDraggable({ ...future, visit_id: "visit-1" }, now),
    false,
  )
  assert.equal(
    isCalendarAppointmentDraggable(
      { ...future, end_at: "2026-12-15T09:30:00+05:30" },
      now,
    ),
    false,
  )
  assert.equal(
    isCalendarAppointmentDraggable(
      { ...future, end_at: "2026-12-15T10:00:00+05:30" },
      now,
    ),
    false,
  )
})

test("time and duration formatting helpers", () => {
  assert.equal(minutesToTime24(600), "10:00")
  assert.equal(minutesToTime24(545), "09:05")
  assert.equal(minutesToTime24(1440), "24:00")
  assert.equal(formatDragDuration(30), "30 min")
  assert.equal(formatDragDuration(60), "1 hr")
  assert.equal(formatDragDuration(90), "1 hr 30 min")
  assert.equal(formatDragDuration(120), "2 hrs")
  assert.deepEqual(
    appointmentRangeMinutes({
      start_at: "2026-12-15T10:00:00+05:30",
      end_at: "2026-12-15T10:30:00+05:30",
    }).startMinutes,
    600,
  )
})
