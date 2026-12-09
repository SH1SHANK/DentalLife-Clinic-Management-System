import assert from "node:assert/strict"
import { test } from "vitest"
import {
  deletePatientFile,
  getPatientFileUrl,
  loadPatientFiles,
  uploadPatientFileBatch,
  type PatientFilesAdapter,
  type SavedPatientFileRecord,
  type StagedPatientFileInput,
} from "./patient-files.ts"

function makeAdapter(
  overrides: Partial<PatientFilesAdapter> = {},
): PatientFilesAdapter {
  return {
    async listFiles() {
      return []
    },
    async uploadAndRecordFile() {},
    async removeFileMetadata() {
      return null
    },
    async removeStoredFile() {},
    async signFileUrls(paths) {
      return paths.map((p) => `https://signed.local/${p}`)
    },
    async finalizeFile() {},
    async archiveFile() {},
    ...overrides,
  }
}

function makeSavedFile(
  overrides: Partial<SavedPatientFileRecord> = {},
): SavedPatientFileRecord {
  return {
    id: "f-1",
    category: "xray",
    original_file_name: "molar.jpg",
    storage_path: "p-1/molar.jpg",
    mime_type: "image/jpeg",
    file_size: 1024,
    description: null,
    visit_id: null,
    upload_status: "finalized",
    uploaded_by: "user-1",
    ...overrides,
  }
}

test("loadPatientFiles attaches signed thumbnail URLs", async () => {
  const files = await loadPatientFiles(
    "p-1",
    makeAdapter({
      async listFiles() {
        return [makeSavedFile()]
      },
    }),
  )

  assert.equal(files[0]?.thumbnailUrl, "https://signed.local/p-1/molar.jpg")
})

test("deletePatientFile runs the lifecycle RPC before touching Storage", async () => {
  const calls: string[] = []
  const result = await deletePatientFile(
    {
      id: "f-1",
      storage_path: "client/claim.jpg",
      original_file_name: "molar.jpg",
      upload_status: "finalized",
    },
    makeAdapter({
      async removeFileMetadata(_fileId, options) {
        calls.push(`metadata:${options.isUnfinalized ? "unfinalized" : "admin"}`)
        return "authoritative/path.jpg"
      },
      async removeStoredFile(path) {
        calls.push(`storage:${path}`)
      },
    }),
  )

  assert.deepEqual(calls, ["metadata:admin", "storage:authoritative/path.jpg"])
  assert.deepEqual(result, { ok: true })
})

test("deletePatientFile never deletes Storage when the RPC rejects the delete", async () => {
  let storageTouched = false
  const result = await deletePatientFile(
    {
      id: "f-1",
      storage_path: "p-1/molar.jpg",
      original_file_name: "molar.jpg",
      upload_status: "finalized",
    },
    makeAdapter({
      async removeFileMetadata() {
        throw new Error("Administrator access required")
      },
      async removeStoredFile() {
        storageTouched = true
      },
    }),
  )

  assert.equal(storageTouched, false)
  assert.equal(result.ok, false)
  if (!result.ok) assert.match(result.message, /Administrator access required/)
})

test("deletePatientFile reports orphaned-object cleanup as a warning", async () => {
  const result = await deletePatientFile(
    {
      id: "f-1",
      storage_path: "p-1/molar.jpg",
      original_file_name: "molar.jpg",
      upload_status: "staged",
    },
    makeAdapter({
      async removeFileMetadata() {
        return "p-1/molar.jpg"
      },
      async removeStoredFile() {
        throw new Error("network down")
      },
    }),
  )

  assert.equal(result.ok, true)
  if (result.ok) assert.match(result.warning ?? "", /stored copy/)
})

test("uploadPatientFileBatch tracks per-file success and failure", async () => {
  const events: Array<{ localId: string; status: string }> = []
  const blob = new Blob(["hello"], { type: "image/jpeg" })
  const items: StagedPatientFileInput[] = [
    {
      localId: "ok",
      file: new File([blob], "ok.jpg", { type: "image/jpeg" }),
      processedBlob: blob,
      processedExt: "jpg",
      processedMime: "image/jpeg",
      previewUrl: null,
      category: "xray",
      description: "",
      visitId: "",
      status: "queued",
    },
    {
      localId: "bad",
      file: new File([blob], "bad.jpg", { type: "image/jpeg" }),
      processedBlob: blob,
      processedExt: "jpg",
      processedMime: "image/jpeg",
      previewUrl: null,
      category: "xray",
      description: "",
      visitId: "",
      status: "queued",
    },
  ]

  const result = await uploadPatientFileBatch(
    "p-1",
    items,
    (event) => events.push({ localId: event.localId, status: event.status }),
    makeAdapter({
      async uploadAndRecordFile({ originalName }) {
        if (originalName === "bad.jpg") throw new Error("DB constraint failed")
      },
    }),
  )

  assert.deepEqual(result, { succeeded: 1, failed: 1 })
  assert.equal(
    events.find((e) => e.localId === "bad" && e.status === "failed")?.status,
    "failed",
  )
})

test("getPatientFileUrl returns the first signed URL", async () => {
  const url = await getPatientFileUrl("p-1/molar.jpg", 300, makeAdapter())
  assert.equal(url, "https://signed.local/p-1/molar.jpg")
})
