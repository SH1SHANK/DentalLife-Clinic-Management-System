import assert from "node:assert/strict"
import { test } from "vitest"
import {
  isValidInviteEmail,
  positionAppointments,
  saveAppointment,
  transitionAppointmentStatus,
  validateAppointmentSlot,
  type AppointmentAdapter,
} from "./appointments.ts"

function makeFakeAdapter(overrides: Partial<AppointmentAdapter> = {}): AppointmentAdapter {
  return {
    async listInRange() {
      return []
    },
    async listStartAtsInRange() {
      return []
    },
    async findOverlaps() {
      return []
    },
    async insertAppointment() {
      return { data: null, error: null }
    },
    async updateScheduledAppointment() {
      return { data: null, error: null }
    },
    async invokeCalendarRetry() {
      throw new Error("No appointment was saved.")
    },
    ...overrides,
  }
}

test("validateAppointmentSlot enforces OPD hours, 15-min granularity, and past checks", () => {
  const errs = validateAppointmentSlot({
    hasPatient: false,
    date: "2026-12-09",
    time24: "08:45",
    endTime24: "08:30",
    today: "2026-12-09",
    nowTime: "10:00",
  })
  assert.equal(errs.patient, "Select a patient.")
  assert.match(errs.time24, /09:00 AM and 08:00 PM/)
  assert.match(errs.endTime24, /later than start time/)

  const valid = validateAppointmentSlot({
    hasPatient: true,
    date: "2026-12-10",
    time24: "10:15",
    endTime24: "10:45",
    today: "2026-12-09",
    nowTime: "10:00",
  })
  assert.deepEqual(valid, {})
})

test("positionAppointments clusters overlapping events into parallel lanes", () => {
  const positioned = positionAppointments([
    { start_at: "2026-12-09T10:00:00+05:30", end_at: "2026-12-09T11:00:00+05:30" },
    { start_at: "2026-12-09T10:30:00+05:30", end_at: "2026-12-09T11:30:00+05:30" },
    { start_at: "2026-12-09T14:00:00+05:30", end_at: "2026-12-09T14:30:00+05:30" },
  ])
  assert.equal(positioned.length, 3)
  assert.equal(positioned[0].laneCount, 2)
  assert.equal(positioned[1].laneCount, 2)
  assert.notEqual(positioned[0].lane, positioned[1].lane)
  assert.equal(positioned[2].laneCount, 1)
  assert.equal(positioned[2].lane, 0)
})

test("saveAppointment translates Postgres 23P01 exclusion error and overlap conflicts", async () => {
  const overlapRes = await saveAppointment(
    {
      patientId: "p1",
      date: "2026-12-10",
      time24: "10:00",
      endTime24: "10:30",
      reason: "",
      notes: "",
    },
    makeFakeAdapter({
      async findOverlaps() {
        return [
          {
            id: "other",
            start_at: "2026-12-10T10:00:00+05:30",
            end_at: "2026-12-10T10:30:00+05:30",
            patients: [{ full_name: "Asha Rao" }],
          },
        ]
      },
    })
  )
  assert.equal(overlapRes.ok, false)
  if (!overlapRes.ok) assert.match(overlapRes.message, /Asha Rao/)

  const exclusionRes = await saveAppointment(
    {
      patientId: "p1",
      date: "2026-12-10",
      time24: "10:00",
      endTime24: "10:30",
      reason: "",
      notes: "",
    },
    makeFakeAdapter({
      async insertAppointment() {
        return { data: null, error: { code: "23P01", message: "exclusion" } }
      },
    })
  )
  assert.equal(exclusionRes.ok, false)
  if (!exclusionRes.ok) assert.match(exclusionRes.message, /already booked/)
})

test("transitionAppointmentStatus flags stale rows when no longer scheduled", async () => {
  const res = await transitionAppointmentStatus(
    { id: "appt-1", updated_at: "2026-12-09T10:00:00+05:30" },
    "cancelled",
    makeFakeAdapter({
      async updateScheduledAppointment() {
        return { data: null, error: null }
      },
    })
  )
  assert.equal(res.ok, false)
  if (!res.ok) assert.equal(res.stale, true)
})

test("isValidInviteEmail validates basic email format", () => {
  assert.equal(isValidInviteEmail("patient@example.com"), true)
  assert.equal(isValidInviteEmail("not-an-email"), false)
  assert.equal(isValidInviteEmail(null), false)
})
