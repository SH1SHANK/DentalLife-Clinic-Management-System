import assert from "node:assert/strict"
import { test } from "vitest"
import {
  loadPatient,
  mapPatientSaveOutcome,
  patientSaveDigest,
  savePatient,
  setPatientArchived,
  toPatientRpcInput,
  type PatientAdapter,
  type PatientRow,
} from "./patients.ts"

function makePatientRow(overrides: Partial<PatientRow> = {}): PatientRow {
  return {
    id: "p-1",
    op_number: "OP-01",
    full_name: "Asha",
    date_of_birth: null,
    legacy_age_years: 29,
    legacy_age_recorded_at: null,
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
    revision: 1,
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
    async save() {
      return { outcome: "ok", patient_id: "p-1", revision: 2, treatments: 0 }
    },
    async setArchived() {
      return { outcome: "ok", revision: 2, archived: true }
    },
    ...overrides,
  }
}

const baseInput = {
  op_number: "OP-100",
  full_name: "Test Patient",
  date_of_birth: "",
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

test("savePatient maps an ok outcome to patient id and revision", async () => {
  const result = await savePatient(
    {
      operationId: "op-1",
      patientId: "p-1",
      expectedRevision: 1,
      input: baseInput,
      treatments: [],
    },
    makeAdapter(),
  )

  assert.equal(result.outcome, "ok")
  if (result.outcome === "ok") {
    assert.equal(result.patientId, "p-1")
    assert.equal(result.revision, 2)
  }
})

test("savePatient maps a conflict outcome to current revision and snapshot", async () => {
  const result = await savePatient(
    {
      operationId: "op-1",
      patientId: "p-1",
      expectedRevision: 1,
      input: baseInput,
      treatments: [],
    },
    makeAdapter({
      async save() {
        return {
          outcome: "conflict",
          current_revision: 5,
          current: {
            op_number: "OP-100",
            full_name: "Other User",
            date_of_birth: null,
            legacy_age_years: 30,
            legacy_age_recorded_at: null,
            sex: "Male",
            phone: "+919876543210",
            phone_secondary: null,
            email: null,
            address: null,
            blood_group: null,
            medical_alerts: null,
            general_notes: null,
            archived_at: null,
            created_at: "2026-12-09T00:00:00+05:30",
          },
        }
      },
    }),
  )

  assert.equal(result.outcome, "conflict")
  if (result.outcome === "conflict") {
    assert.equal(result.currentRevision, 5)
    assert.equal(result.current.full_name, "Other User")
  }
})

test("savePatient maps an op_conflict outcome to the existing owner", async () => {
  const result = await savePatient(
    {
      operationId: "op-1",
      input: baseInput,
      treatments: [],
    },
    makeAdapter({
      async save() {
        return {
          outcome: "op_conflict",
          op_owner: { id: "other-id", full_name: "Existing", archived: false },
        }
      },
    }),
  )

  assert.equal(result.outcome, "op_conflict")
  if (result.outcome === "op_conflict") {
    assert.equal(result.opConflict.id, "other-id")
    assert.equal(result.opConflict.full_name, "Existing")
  }
})

test("savePatient rethrows unexpected adapter errors", async () => {
  await assert.rejects(
    savePatient(
      {
        operationId: "op-1",
        input: baseInput,
        treatments: [],
      },
      makeAdapter({
        async save() {
          throw new Error("permission denied for table patients")
        },
      }),
    ),
    /permission denied/,
  )
})

test("toPatientRpcInput trims text and nulls empty optional fields", () => {
  const payload = toPatientRpcInput({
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

test("setPatientArchived maps ok and conflict outcomes", async () => {
  const okResult = await setPatientArchived(
    { patientId: "p-1", expectedRevision: 1, archived: true },
    makeAdapter(),
  )
  assert.equal(okResult.outcome, "ok")
  if (okResult.outcome === "ok") {
    assert.equal(okResult.revision, 2)
    assert.equal(okResult.archived, true)
  }

  const conflictResult = await setPatientArchived(
    { patientId: "p-1", expectedRevision: 1, archived: true },
    makeAdapter({
      async setArchived() {
        return { outcome: "conflict", current_revision: 5 }
      },
    }),
  )
  assert.equal(conflictResult.outcome, "conflict")
  if (conflictResult.outcome === "conflict") {
    assert.equal(conflictResult.currentRevision, 5)
  }
})

test("patientSaveDigest is stable for the same payload and changes when input changes", () => {
  const request = {
    operationId: "op-1",
    patientId: "p-1",
    expectedRevision: 1,
    input: baseInput,
    treatments: [],
  }
  const digest1 = patientSaveDigest(request)
  const digest2 = patientSaveDigest(request)
  assert.equal(digest1, digest2)

  const digest3 = patientSaveDigest({
    ...request,
    input: { ...baseInput, full_name: "Changed" },
  })
  assert.notEqual(digest1, digest3)
})

test("mapPatientSaveOutcome throws on an unknown outcome", () => {
  assert.throws(
    () => mapPatientSaveOutcome({ outcome: "unknown" }),
    /Unexpected patient save outcome/,
  )
})
