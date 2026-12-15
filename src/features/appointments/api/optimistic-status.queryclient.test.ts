import { QueryClient } from "@tanstack/react-query"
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

const KEY = ["appointments", "user-a", "staff", "range", "2026-12-12", "2026-12-13"] as const

/**
 * Simulates CalendarPage's patch/rollback contract against a real
 * QueryClient (structural sharing enabled by default).
 */
function patch(
  client: QueryClient,
  tracker: ReturnType<typeof createStatusPatchTracker>,
  appointmentId: string,
  status: NormalizedAppointment["status"],
) {
  const generation = tracker.begin(appointmentId)
  const snapshot = client.getQueryData<NormalizedAppointment[]>(KEY) ?? []
  client.setQueryData(KEY, applyAppointmentStatus(snapshot, appointmentId, status))
  return () => {
    if (!tracker.isCurrent(appointmentId, generation)) return
    const current = client.getQueryData<NormalizedAppointment[]>(KEY)
    if (!current) return
    client.setQueryData(KEY, rollbackAppointmentStatus(current, snapshot, appointmentId))
  }
}

describe("generation-fenced rollback against a real QueryClient (11.12 §21)", () => {
  test("plain failure rolls back to the snapshot despite structural sharing", () => {
    const client = new QueryClient()
    const tracker = createStatusPatchTracker()
    const snapshot = [appt("a", "scheduled")]
    client.setQueryData(KEY, snapshot)
    const rollback = patch(client, tracker, "a", "cancelled")
    expect(client.getQueryData(KEY)).toMatchObject([{ status: "cancelled" }])
    rollback()
    expect(client.getQueryData(KEY)).toMatchObject([{ status: "scheduled" }])
  })

  test("ABA: older rollback cannot clobber a newer identical-value write", () => {
    const client = new QueryClient()
    const tracker = createStatusPatchTracker()
    client.setQueryData(KEY, [appt("a", "scheduled")])
    const rollback1 = patch(client, tracker, "a", "completed")
    // Authoritative refetch lands scheduled, then a newer op completes again.
    client.setQueryData(KEY, [appt("a", "scheduled")])
    patch(client, tracker, "a", "completed")
    rollback1()
    expect(client.getQueryData(KEY)).toMatchObject([{ status: "completed" }])
  })

  test("repeated identical values: only the owning operation rolls back", () => {
    const client = new QueryClient()
    const tracker = createStatusPatchTracker()
    client.setQueryData(KEY, [appt("a", "scheduled")])
    const rollback1 = patch(client, tracker, "a", "completed")
    const rollback2 = patch(client, tracker, "a", "completed")
    rollback1()
    expect(client.getQueryData(KEY)).toMatchObject([{ status: "completed" }])
    rollback2()
    // Op2's snapshot was op1's optimistic array (completed) — rolling op2
    // back restores exactly that intermediate authoritative-equivalent state.
    expect(client.getQueryData(KEY)).toMatchObject([{ status: "completed" }])
  })

  test("authoritative refetch during pending: current owner rollback still restores its snapshot", () => {
    const client = new QueryClient()
    const tracker = createStatusPatchTracker()
    const snapshot = [appt("a", "scheduled")]
    client.setQueryData(KEY, snapshot)
    const rollback = patch(client, tracker, "a", "no_show")
    // Refetch returns server truth (still scheduled — write never landed);
    // structural sharing may reuse objects, ownership is by generation.
    client.setQueryData(KEY, [appt("a", "scheduled")])
    rollback()
    expect(client.getQueryData(KEY)).toMatchObject([{ status: "scheduled" }])
  })

  test("account-switch cache clear while pending: rollback cannot resurrect cleared data", () => {
    const client = new QueryClient()
    const tracker = createStatusPatchTracker()
    client.setQueryData(KEY, [appt("a", "scheduled")])
    const rollback = patch(client, tracker, "a", "completed")
    client.clear()
    expect(client.getQueryData(KEY)).toBeUndefined()
    rollback()
    expect(client.getQueryData(KEY)).toBeUndefined()
  })
})
