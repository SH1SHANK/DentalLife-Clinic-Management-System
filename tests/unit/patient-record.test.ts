import assert from "node:assert/strict"
import { test } from "vitest"
import {
  deletePatientFile,
  loadPatientRecord,
  savePatientRecord,
  uploadPatientFileBatch,
  type PatientRecordAdapter,
  type StagedPatientFileInput,
} from "../../src/lib/patient-record.ts"

function makeFakeAdapter(overrides: Partial<PatientRecordAdapter> = {}): PatientRecordAdapter {
  return {
    async fetchPatientBundle() {
      return { patient: null, files: [], visits: [] }
    },
    async findOpConflict() {
      return null
    },
    async upsertPatient(id) {
      return id ?? "patient-123"
    },
    async recordTreatments() {},
    async archivePatient() {},
    async uploadAndRecordFile() {},
    async removeStoredFile() {},
    async signFileUrls(paths) {
      return paths.map((p) => `https://signed.local/${p}`)
    },
    ...overrides,
  }
}

test("savePatientRecord stops on OP conflict before upserting", async () => {
  let upserted = false
  const adapter = makeFakeAdapter({
    async findOpConflict(op) {
      return { id: "other-id", full_name: `Existing (${op})`, archived: false }
    },
    async upsertPatient() {
      upserted = true
      return "should-not-happen"
    },
  })

  const res = await savePatientRecord(
    {
      isNew: true,
      input: {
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
      },
      treatmentDraft: { selected: [], otherDescription: "", date: "2026-12-09" },
      stagedFiles: [],
    },
    adapter
  )

  assert.equal(res.ok, false)
  assert.equal(upserted, false)
  if (!res.ok) {
    assert.equal(res.opConflict.id, "other-id")
  }
})

test("uploadPatientFileBatch tracks failure progress when uploadAndRecordFile throws", async () => {
  const progressEvents: Array<{ localId: string; status: string }> = []
  const fakeBlob = new Blob(["hello"], { type: "image/jpeg" })
  const item: StagedPatientFileInput = {
    localId: "local-1",
    file: new File([fakeBlob], "xray.jpg", { type: "image/jpeg" }),
    processedBlob: fakeBlob,
    processedExt: "jpg",
    processedMime: "image/jpeg",
    previewUrl: null,
    category: "xray",
    description: "Upper molar",
    visitId: "",
    status: "queued",
  }

  const adapter = makeFakeAdapter({
    async uploadAndRecordFile() {
      throw new Error("DB constraint failed")
    },
  })

  const res = await uploadPatientFileBatch(
    "patient-1",
    [item],
    (ev) => progressEvents.push({ localId: ev.localId, status: ev.status }),
    adapter
  )

  assert.equal(res.succeeded, 0)
  assert.equal(res.failed, 1)
  assert.equal(progressEvents.at(-1)?.status, "failed")
})

test("deletePatientFile reports failure message when removeStoredFile throws", async () => {
  const adapter = makeFakeAdapter({
    async removeStoredFile() {
      throw new Error("Permission denied")
    },
  })

  const res = await deletePatientFile(
    { id: "f1", storage_path: "p1/a.jpg", original_file_name: "a.jpg" },
    adapter
  )

  assert.equal(res.ok, false)
  if (!res.ok) {
    assert.match(res.message, /Permission denied/)
  }
})

test("loadPatientRecord attaches signed thumbnail URLs and extracts Kolkata registration date", async () => {
  const loaded = await loadPatientRecord(
    "p-1",
    makeFakeAdapter({
      async fetchPatientBundle() {
        return {
          patient: {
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
            created_at: "2026-12-09T00:00:00+05:30",
          },
          files: [
            {
              id: "f-1",
              category: "xray",
              original_file_name: "molar.jpg",
              storage_path: "p-1/molar.jpg",
              mime_type: "image/jpeg",
              file_size: 1024,
              description: null,
              visit_id: null,
            },
          ],
          visits: [{ id: "v-1", visited_at: "2026-12-09T10:00:00+05:30" }],
        }
      },
    })
  )
  assert.equal(loaded.registrationDate, "2026-12-09")
  assert.equal(loaded.files[0].thumbnailUrl, "https://signed.local/p-1/molar.jpg")
})

test("savePatientRecord updates existing patient and records treatments when isNew=false", async () => {
  let updatedId: string | undefined
  let insertedTreatments = 0
  const res = await savePatientRecord(
    {
      patientId: "p-existing",
      isNew: false,
      input: {
        op_number: "OP-02",
        full_name: "Ravi",
        age_years: "40",
        sex: "Male",
        phone: "+919876543211",
        phone_secondary: "",
        email: "",
        address: "",
        blood_group: "",
        medical_alerts: "",
        general_notes: "",
        registrationDate: "2026-12-09",
      },
      treatmentDraft: { selected: ["RCT", "Other"], otherDescription: "Follow-up", date: "2026-12-09" },
      stagedFiles: [],
    },
    makeFakeAdapter({
      async upsertPatient(id) {
        updatedId = id
        return id ?? "new"
      },
      async recordTreatments(rows) {
        insertedTreatments = rows.length
      },
    })
  )
  assert.equal(res.ok, true)
  assert.equal(updatedId, "p-existing")
  assert.equal(insertedTreatments, 2)
})
