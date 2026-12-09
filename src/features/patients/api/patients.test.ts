import assert from "node:assert/strict"
import { test } from "vitest"
import {
  archivePatient,
  loadPatient,
  restorePatient,
  savePatient,
  toPatientWritePayload,
  type PatientAdapter,
  type PatientRow,
} from "./patients.ts"

function makePatientRow(overrides: Partial<PatientRow> = {}): PatientRow {
  return {
    id: "p-1",
    op_number: "OP-01",
    full_name: "Asha",
    age_years: 29,
    sex: "Female",
    phone: "+919876543210",
    phone_secondary: null,
    email: null,
    address: null,
    blood_group: "O+",
    medical_alerts: null,
    general_notes: null,
    archived_at: null,
    created_at: "2026-12-09T00:00:00+05:30",
    ...overrides,
  }
}

function makeAdapter(overrides: Partial<PatientAdapter> = {}): PatientAdapter {
  return {
    async fetchPatient() {
      return makePatientRow()
    },
    async findOpConflict() {
      return null
    },
    async upsertPatient(id) {
      return id ?? "patient-new"
    },
    async setArchived() {},
    ...overrides,
  }
}

const baseInput = {
  op_number: "OP-100",
  full_name: "Test Patient",
  age_years: "30",
  sex: "Male",
  phone: "+919876543210",
  phone_secondary: "",
  email: "",
  address: "",
  blood_group: "",
  medical_alerts: "",
  general_notes: "",
  registrationDate: "2026-12-09",
}

test("savePatient short-circuits on an existing OP conflict before writing", async () => {
  let upserted = false
  const result = await savePatient(
    { isNew: true, input: baseInput },
    makeAdapter({
      async findOpConflict(op) {
        return { id: "other", full_name: `Existing (${op})`, archived: false }
      },
      async upsertPatient() {
        upserted = true
        return "should-not-happen"
      },
    }),
  )

  assert.equal(result.ok, false)
  assert.equal(upserted, false)
})

test("savePatient resolves a concurrent unique violation into an OP conflict", async () => {
  let lookups = 0
  const result = await savePatient(
    { isNew: true, input: baseInput },
    makeAdapter({
      async findOpConflict() {
        lookups += 1
        // The pre-check passes; the insert then loses the race.
        return lookups === 1
          ? null
          : { id: "winner", full_name: "Concurrent Save", archived: false }
      },
      async upsertPatient() {
        throw new Error(
          'duplicate key value violates unique constraint "patients_lower_op_number_idx"',
        )
      },
    }),
  )

  assert.equal(result.ok, false)
  if (!result.ok) {
    assert.equal(result.opConflict.id, "winner")
  }
})

test("savePatient rethrows unrelated write failures", async () => {
  await assert.rejects(
    savePatient(
      { isNew: true, input: baseInput },
      makeAdapter({
        async upsertPatient() {
          throw new Error("permission denied for table patients")
        },
      }),
    ),
    /permission denied/,
  )
})

test("toPatientWritePayload trims text and nulls empty optional fields", () => {
  const payload = toPatientWritePayload({
    ...baseInput,
    op_number: "  OP-7  ",
    full_name: "  Ravi  ",
    email: "   ",
    address: "  ",
  })

  assert.equal(payload.op_number, "OP-7")
  assert.equal(payload.full_name, "Ravi")
  assert.equal(payload.email, null)
  assert.equal(payload.address, null)
  assert.equal(payload.phone_secondary, null)
  assert.equal(payload.blood_group, null)
})

test("loadPatient derives the Kolkata registration date and rejects a missing record", async () => {
  const loaded = await loadPatient("p-1", makeAdapter())
  assert.equal(loaded.registrationDate, "2026-12-09")

  await assert.rejects(
    loadPatient(
      "missing",
      makeAdapter({ async fetchPatient() { return null } }),
    ),
    /Patient not found/,
  )
})

test("archive and restore clear or stamp the archived timestamp", async () => {
  const stamps: Array<string | null> = []
  const adapter = makeAdapter({
    async setArchived(_id, archivedAtIso) {
      stamps.push(archivedAtIso)
    },
  })

  await archivePatient("p-1", adapter)
  await restorePatient("p-1", adapter)

  assert.equal(stamps.length, 2)
  assert.ok(typeof stamps[0] === "string" && stamps[0].length > 0)
  assert.equal(stamps[1], null)
})
