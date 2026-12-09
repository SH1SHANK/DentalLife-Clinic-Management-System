import assert from "node:assert/strict"
import { test } from "vitest"
import { getTodayInKolkata } from "@/shared/lib/date"
import {
  buildTreatmentRows,
  recordTreatmentDraft,
  recordTreatmentSession,
  updateTreatmentStatus,
  type TreatmentSessionRow,
  type TreatmentsAdapter,
} from "./treatments.ts"

function makeAdapter(
  overrides: Partial<TreatmentsAdapter> = {},
): TreatmentsAdapter {
  return {
    async insertTreatments() {},
    async listTreatmentsForPatient() {
      return []
    },
    async updateStatus() {},
    async listSessionsForTreatment() {
      return []
    },
    async insertSession() {
      return {
        id: "s-1",
        treatment_id: "t-1",
        visit_id: "v-1",
        patient_id: "p-1",
        session_notes: null,
        performed_at: "2026-12-09T10:00:00+05:30",
        created_by: null,
        created_at: "2026-12-09T10:00:00+05:30",
      }
    },
    ...overrides,
  }
}

test("buildTreatmentRows marks rows completed and keeps only the Other description", () => {
  const rows = buildTreatmentRows("p-1", {
    selected: ["RCT", "Other"],
    otherDescription: "  Gum contouring  ",
    date: "2026-12-01",
  })

  assert.deepEqual(rows, [
    {
      patient_id: "p-1",
      treatment_type: "RCT",
      description: null,
      status: "completed",
      treatment_date: "2026-12-01",
    },
    {
      patient_id: "p-1",
      treatment_type: "Other",
      description: "Gum contouring",
      status: "completed",
      treatment_date: "2026-12-01",
    },
  ])
})

test("buildTreatmentRows falls back to today's Kolkata date", () => {
  const [row] = buildTreatmentRows("p-1", {
    selected: ["Scaling"],
    otherDescription: "",
    date: "",
  })
  assert.equal(row?.treatment_date, getTodayInKolkata())
})

test("recordTreatmentDraft is a no-op without a selection", async () => {
  let inserted = 0
  await recordTreatmentDraft(
    "p-1",
    { selected: [], otherDescription: "", date: "2026-12-01" },
    makeAdapter({
      async insertTreatments() {
        inserted += 1
      },
    }),
  )
  assert.equal(inserted, 0)
})

test("recordTreatmentDraft forwards the completed rows", async () => {
  let count = 0
  await recordTreatmentDraft(
    "p-1",
    { selected: ["Crown"], otherDescription: "", date: "2026-12-01" },
    makeAdapter({
      async insertTreatments(rows) {
        count = rows.length
        assert.equal(rows[0]?.status, "completed")
      },
    }),
  )
  assert.equal(count, 1)
})

test("updateTreatmentStatus surfaces the database transition error", async () => {
  await assert.rejects(
    updateTreatmentStatus(
      "t-1",
      "planned",
      makeAdapter({
        async updateStatus() {
          throw new Error("Completed treatments cannot revert to planned")
        },
      }),
    ),
    /cannot revert/,
  )
})

test("recordTreatmentSession forwards the treatment and visit linkage", async () => {
  const received: {
    value?: Parameters<TreatmentsAdapter["insertSession"]>[0]
  } = {}
  const row: TreatmentSessionRow = await recordTreatmentSession(
    { treatmentId: "t-1", visitId: "v-1", patientId: "p-1", sessionNotes: "Sitting 2" },
    makeAdapter({
      async insertSession(input) {
        received.value = input
        return {
          id: "s-1",
          treatment_id: input.treatmentId,
          visit_id: input.visitId,
          patient_id: input.patientId,
          session_notes: input.sessionNotes ?? null,
          performed_at: "2026-12-09T10:00:00+05:30",
          created_by: null,
          created_at: "2026-12-09T10:00:00+05:30",
        }
      },
    }),
  )

  assert.equal(received.value?.visitId, "v-1")
  assert.equal(row.treatment_id, "t-1")
})
