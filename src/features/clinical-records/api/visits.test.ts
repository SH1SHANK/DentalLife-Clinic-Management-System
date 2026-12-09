import assert from "node:assert/strict"
import { test } from "vitest"
import {
  amendVisit,
  completeAppointmentWithVisit,
  loadPatientVisits,
  loadVisitRevisions,
  type ClinicalRecordAdapter,
  type VisitRecord,
} from "./visits.ts"

function makeVisitRow(overrides: Partial<VisitRecord> = {}): VisitRecord {
  return {
    id: "v-1",
    patient_id: "p-1",
    appointment_id: null,
    visited_at: "2026-12-09T10:00:00+05:30",
    chief_complaint: null,
    clinical_findings: null,
    diagnosis: null,
    clinical_notes: null,
    procedures_performed: null,
    consent_details: null,
    finalized_at: null,
    amended_at: null,
    amended_by: null,
    amendment_reason: null,
    created_by: null,
    created_at: "2026-12-09T10:00:00+05:30",
    updated_at: "2026-12-09T10:00:00+05:30",
    ...overrides,
  }
}

function makeAdapter(
  overrides: Partial<ClinicalRecordAdapter> = {},
): ClinicalRecordAdapter {
  return {
    async listVisitsForPatient() {
      return []
    },
    async amendVisit() {
      return makeVisitRow()
    },
    async completeAppointmentWithVisit() {
      return makeVisitRow()
    },
    async listVisitRevisions() {
      return []
    },
    ...overrides,
  }
}

test("amendVisit refuses a missing or too-short reason without calling the adapter", async () => {
  let called = false
  const adapter = makeAdapter({
    async amendVisit() {
      called = true
      return makeVisitRow()
    },
  })

  await assert.rejects(amendVisit({ visitId: "v-1", reason: "  " }, adapter), /reason/)
  await assert.rejects(amendVisit({ visitId: "v-1", reason: "ab" }, adapter), /reason/)
  assert.equal(called, false)
})

test("amendVisit trims the reason and preserves the amendment payload", async () => {
  const received: { value?: Parameters<ClinicalRecordAdapter["amendVisit"]>[0] } = {}
  await amendVisit(
    { visitId: "v-1", reason: "  Corrected diagnosis  ", diagnosis: "Caries" },
    makeAdapter({
      async amendVisit(input) {
        received.value = input
        return makeVisitRow({ amendment_reason: "Corrected diagnosis" })
      },
    }),
  )

  assert.equal(received.value?.reason, "Corrected diagnosis")
  assert.equal(received.value?.diagnosis, "Caries")
})

test("completeAppointmentWithVisit forwards finalization intent", async () => {
  const received: { finalize?: boolean } = {}
  await completeAppointmentWithVisit(
    { appointmentId: "a-1", finalize: false },
    makeAdapter({
      async completeAppointmentWithVisit(input) {
        received.finalize = input.finalize
        return makeVisitRow()
      },
    }),
  )

  assert.equal(received.finalize, false)
})

test("loadPatientVisits and loadVisitRevisions delegate to the adapter", async () => {
  const visits = await loadPatientVisits(
    "p-1",
    makeAdapter({
      async listVisitsForPatient() {
        return [{ id: "v-1", visited_at: "2026-12-09T10:00:00+05:30" }]
      },
    }),
  )
  assert.equal(visits.length, 1)

  const revisions = await loadVisitRevisions(
    "v-1",
    makeAdapter({
      async listVisitRevisions() {
        return [
          {
            id: "r-1",
            visit_id: "v-1",
            patient_id: "p-1",
            revision_number: 1,
            previous_data: { diagnosis: null },
            amendment_reason: "Corrected",
            amended_by: "user-1",
            amended_at: "2026-12-09T11:00:00+05:30",
          },
        ]
      },
    }),
  )
  assert.equal(revisions[0]?.revision_number, 1)
})
