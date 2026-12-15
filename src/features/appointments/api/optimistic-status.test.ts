import { describe, expect, test } from "vitest"
import type { NormalizedAppointment } from "./appointments.ts"
import {
  applyAppointmentStatus,
  createStatusPatchTracker,
  rollbackAppointmentStatus,
} from "./optimistic-status.ts"

function appt(id: string, status: NormalizedAppointment["status"]): NormalizedAppointment {
  return {
    id,
    patient_id: "p-1",
    patient_name: "Test",
    patient_op: "OP-1",
    patient_email: null,
  visit_id: null,
    start_at: "2026-12-12T09:00:00+05:30",
    end_at: "2026-12-12T09:30:00+05:30",
    reason: null,
    notes: null,
    status,
    updated_at: "2026-12-12T09:00:00+05:30",
    invitation_status: "not_sent",
    invitation_sent_at: null,
    invitation_error: null,
    date: "2026-12-12",
    timeLabel: "9:00 AM",
    endLabel: "9:30 AM",
  }
}

describe("generation-fenced appointment status patches", () => {
  test("applies the provisional status only to the target appointment", () => {
    const data = [appt("a", "scheduled"), appt("b", "scheduled")]
    const patched = applyAppointmentStatus(data, "a", "completed")
    expect(patched[0]?.status).toBe("completed")
    expect(patched[1]?.status).toBe("scheduled")
    expect(data[0]?.status).toBe("scheduled")
  })

  test("tracker generations fence superseded operations", () => {
    const tracker = createStatusPatchTracker()
    const g1 = tracker.begin("a")
    expect(tracker.isCurrent("a", g1)).toBe(true)
    const g2 = tracker.begin("a")
    expect(tracker.isCurrent("a", g1)).toBe(false)
    expect(tracker.isCurrent("a", g2)).toBe(true)
    // Other appointments have independent generations.
    const gb = tracker.begin("b")
    expect(tracker.isCurrent("a", g2)).toBe(true)
    expect(tracker.isCurrent("b", gb)).toBe(true)
  })

  test("release frees completed registrations without clearing newer ownership", () => {
    const tracker = createStatusPatchTracker()
    const g1 = tracker.begin("a")
    tracker.begin("b")
    expect(tracker.size()).toBe(2)
    // Releasing a superseded generation is a no-op.
    const g2 = tracker.begin("a")
    tracker.release("a", g1)
    expect(tracker.isCurrent("a", g2)).toBe(true)
    expect(tracker.size()).toBe(2)
    // Releasing the current generation frees the slot (no unbounded growth).
    tracker.release("a", g2)
    expect(tracker.isCurrent("a", g2)).toBe(false)
    expect(tracker.size()).toBe(1)
    tracker.release("b", tracker.begin("b"))
    expect(tracker.size()).toBe(0)
  })

  test("rollback restores the snapshot when the operation still owns the appointment", () => {
    const tracker = createStatusPatchTracker()
    const snapshot = [appt("a", "scheduled")]
    const generation = tracker.begin("a")
    const patched = applyAppointmentStatus(snapshot, "a", "cancelled")
    if (tracker.isCurrent("a", generation)) {
      const rolled = rollbackAppointmentStatus(patched, snapshot, "a")
      expect(rolled[0]?.status).toBe("scheduled")
      expect(rolled[0]).toBe(snapshot[0])
    }
  })

  test("ABA: newer operation with identical value fences the older rollback", () => {
    const tracker = createStatusPatchTracker()
    const snapshot = [appt("a", "scheduled")]
    const g1 = tracker.begin("a")
    const patched1 = applyAppointmentStatus(snapshot, "a", "completed")
    // Newer operations run (scheduled again, then completed) — same final
    // value as op1's optimistic write, but a different generation.
    tracker.begin("a")
    const g2 = tracker.begin("a")
    const finalData = applyAppointmentStatus(
      applyAppointmentStatus(patched1, "a", "scheduled"),
      "a",
      "completed",
    )
    expect(tracker.isCurrent("a", g1)).toBe(false)
    expect(tracker.isCurrent("a", g2)).toBe(true)
    // Older rollback is fenced out entirely by ownership, regardless of values.
    const afterStaleRollback = tracker.isCurrent("a", g1)
      ? rollbackAppointmentStatus(finalData, snapshot, "a")
      : finalData
    expect(afterStaleRollback[0]?.status).toBe("completed")
  })
})
