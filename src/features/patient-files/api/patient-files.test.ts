import assert from "node:assert/strict"
import { test } from "vitest"
import {
  getPatientFileUrl,
  loadPatientFiles,
  requestPatientFileDeletion,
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
    async reserve() {
      return {
        outcome: "ok",
        file_id: "file-1",
        storage_path: "p-1/file-1.jpg",
      }
    },
    async upload() {},
    async markStaged() {
      return { outcome: "ok" }
    },
    async finalize() {
      return { outcome: "ok" }
    },
    async requestDeletion() {
      return { outcome: "ok" }
    },
    async signFileUrls(paths) {
      return paths.map((p) => `https://signed.local/${p}`)
    },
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
    operation_id: null,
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

test("requestPatientFileDeletion maps an ok outcome to deletion_pending", async () => {
  const result = await requestPatientFileDeletion(
    "f-1",
    null,
    makeAdapter(),
  )

  assert.equal(result.ok, true)
  if (result.ok) assert.equal(result.status, "deletion_pending")
})

test("requestPatientFileDeletion maps a forbidden outcome to an error", async () => {
  const result = await requestPatientFileDeletion(
    "f-1",
    null,
    makeAdapter({
      async requestDeletion() {
        return { outcome: "forbidden", message: "Administrator access required" }
      },
    }),
  )

  assert.equal(result.ok, false)
  if (!result.ok) assert.match(result.message, /Administrator access required/)
})

test("uploadPatientFileBatch progresses through reserve, upload, staged, finalized", async () => {
  const events: Array<{ localId: string; phase: string; status: string }> = []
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
      operationId: "op-1",
      phase: "pending",
    },
  ]

  const result = await uploadPatientFileBatch(
    "p-1",
    items,
    (event) =>
      events.push({
        localId: event.localId,
        phase: event.phase,
        status: event.status,
      }),
    makeAdapter(),
  )

  assert.equal(result.succeeded, 1)
  assert.equal(result.failed, 0)
  const phases = events.map((e) => e.phase)
  assert.ok(phases.includes("reserved"))
  assert.ok(phases.includes("uploaded"))
  assert.ok(phases.includes("staged"))
  assert.ok(phases.includes("finalized"))
})

test("uploadPatientFileBatch resumes from a saved phase on retry", async () => {
  const calls: string[] = []
  const blob = new Blob(["hello"], { type: "image/jpeg" })
  const items: StagedPatientFileInput[] = [
    {
      localId: "resume",
      file: new File([blob], "resume.jpg", { type: "image/jpeg" }),
      processedBlob: blob,
      processedExt: "jpg",
      processedMime: "image/jpeg",
      previewUrl: null,
      category: "xray",
      description: "",
      visitId: "",
      status: "failed",
      operationId: "op-1",
      fileId: "file-1",
      storagePath: "p-1/file-1.jpg",
      phase: "uploaded",
    },
  ]

  const result = await uploadPatientFileBatch(
    "p-1",
    items,
    () => {},
    makeAdapter({
      async reserve() {
        calls.push("reserve")
        return { outcome: "ok", file_id: "file-1", storage_path: "p-1/file-1.jpg" }
      },
      async upload() {
        calls.push("upload")
      },
      async markStaged() {
        calls.push("markStaged")
        return { outcome: "ok" }
      },
      async finalize() {
        calls.push("finalize")
        return { outcome: "ok" }
      },
    }),
  )

  assert.equal(result.succeeded, 1)
  assert.deepEqual(calls, ["markStaged", "finalize"])
})

test("uploadPatientFileBatch rolls back to reserved when the object is missing", async () => {
  const events: Array<{ phase: string; status: string }> = []
  const blob = new Blob(["hello"], { type: "image/jpeg" })
  const items: StagedPatientFileInput[] = [
    {
      localId: "missing",
      file: new File([blob], "missing.jpg", { type: "image/jpeg" }),
      processedBlob: blob,
      processedExt: "jpg",
      processedMime: "image/jpeg",
      previewUrl: null,
      category: "xray",
      description: "",
      visitId: "",
      status: "queued",
      operationId: "op-1",
      phase: "pending",
    },
  ]

  const result = await uploadPatientFileBatch(
    "p-1",
    items,
    (event) => events.push({ phase: event.phase, status: event.status }),
    makeAdapter({
      async markStaged() {
        return { outcome: "validation", field: "upload", message: "Object not found" }
      },
    }),
  )

  assert.equal(result.failed, 1)
  const lastEvent = events[events.length - 1]
  assert.equal(lastEvent?.phase, "reserved")
  assert.equal(lastEvent?.status, "failed")
})

test("uploadPatientFileBatch retries a transient reserve failure with the same operationId", async () => {
  const reserveOperationIds: string[] = []
  let reserveAttempts = 0
  const blob = new Blob(["hello"], { type: "image/jpeg" })
  const items: StagedPatientFileInput[] = [
    {
      localId: "flaky",
      file: new File([blob], "flaky.jpg", { type: "image/jpeg" }),
      processedBlob: blob,
      processedExt: "jpg",
      processedMime: "image/jpeg",
      previewUrl: null,
      category: "xray",
      description: "",
      visitId: "",
      status: "queued",
      operationId: "op-flaky-1",
      phase: "pending",
    },
  ]

  const result = await uploadPatientFileBatch(
    "p-1",
    items,
    undefined,
    makeAdapter({
      async reserve(input) {
        reserveAttempts++
        reserveOperationIds.push(input.operationId)
        if (reserveAttempts === 1) {
          throw new TypeError("Failed to fetch")
        }
        return { outcome: "ok", file_id: "f-9", storage_path: "p-1/flaky.jpg" }
      },
    }),
  )

  assert.equal(result.succeeded, 1)
  assert.equal(result.failed, 0)
  assert.deepEqual(reserveOperationIds, ["op-flaky-1", "op-flaky-1"])
})

test("getPatientFileUrl returns the first signed URL", async () => {
  const url = await getPatientFileUrl("p-1/molar.jpg", 300, makeAdapter())
  assert.equal(url, "https://signed.local/p-1/molar.jpg")
})
