import { describe, expect, test } from "vitest"
import type { NormalizedAppointment } from "./appointments.ts"
import {
  applyAppointmentStatus,
  rollbackAppointmentStatus,
} from "./optimistic-status.ts"

function appt(id: string, status: NormalizedAppointment["status"]): NormalizedAppointment {
  return {
    id,
    patient_id: "p-1",
    patient_name: "Test",
    patient_op: "OP-1",
    patient_email: null,
    start_at: "2026-12-12T09:00:00+05:30",
    end_at: "2026-12-12T09:30:00+05:30",
    reason: null,
    notes: null,
    status,
    google_sync_status: null,
    google_synced_at: null,
    google_sync_error: null,
    date: "2026-12-12",
    timeLabel: "9:00 AM",
    endLabel: "9:30 AM",
  }
}

describe("optimistic appointment status patching", () => {
  test("applies the provisional status only to the target appointment", () => {
    const data = [appt("a", "scheduled"), appt("b", "scheduled")]
    const { data: patched, patched: ref } = applyAppointmentStatus(data, "a", "completed")
    expect(patched[0]?.status).toBe("completed")
    expect(patched[1]?.status).toBe("scheduled")
    expect(ref).toBe(patched[0])
    expect(data[0]?.status).toBe("scheduled")
  })

  test("rollback restores the snapshot when nothing newer happened", () => {
    const snapshot = [appt("a", "scheduled")]
    const { data: patched, patched: ref } = applyAppointmentStatus(snapshot, "a", "cancelled")
    const rolled = rollbackAppointmentStatus(patched, snapshot, "a", ref)
    expect(rolled[0]?.status).toBe("scheduled")
    expect(rolled[0]).toBe(snapshot[0])
  })

  test("rollback never overwrites a newer successful mutation", () => {
    const snapshot = [appt("a", "scheduled")]
    const { data: patched, patched: ref } = applyAppointmentStatus(snapshot, "a", "completed")
    const newer = patched.map((a) => ({ ...a, status: "no_show" as const }))
    const rolled = rollbackAppointmentStatus(newer, snapshot, "a", ref)
    expect(rolled[0]?.status).toBe("no_show")
  })

  test("ABA sequence: identical value from a newer operation is fenced by reference", () => {
    const snapshot = [appt("a", "scheduled")]
    const { data: patched, patched: ref } = applyAppointmentStatus(snapshot, "a", "completed")
    const backToScheduled = applyAppointmentStatus(patched, "a", "scheduled").data
    const finalWrite = applyAppointmentStatus(backToScheduled, "a", "completed")
    const rolled = rollbackAppointmentStatus(finalWrite.data, snapshot, "a", ref)
    expect(rolled[0]?.status).toBe("completed")
    expect(rolled[0]).toBe(finalWrite.patched)
  })

  test("rollback with no patched reference leaves current state intact", () => {
    const current = [appt("a", "completed")]
    expect(rollbackAppointmentStatus(current, [], "a", null)).toEqual(current)
  })
})
