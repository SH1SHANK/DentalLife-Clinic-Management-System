import { supabase } from "@/infrastructure/supabase/client"
import { isRetryableError } from "@/shared/lib/query-client"
import type { PatientFileCategory } from "../model/file-rules"

export type PatientFileUploadStatus =
  | "reserved"
  | "staged"
  | "finalized"
  | "archived"
  | "deletion_pending"

export interface SavedPatientFileRecord {
  id: string
  category: PatientFileCategory
  original_file_name: string
  storage_path: string
  mime_type: string
  file_size: number
  description: string | null
  visit_id: string | null
  upload_status: PatientFileUploadStatus
  uploaded_by: string | null
  operation_id: string | null
  thumbnailUrl?: string
}

export type StagedUploadPhase =
  | "pending"
  | "reserved"
  | "uploaded"
  | "staged"
  | "finalized"

export interface StagedPatientFileInput {
  localId: string
  file: File
  processedBlob: Blob | null
  processedExt: string | null
  processedMime: string | null
  previewUrl: string | null
  category: PatientFileCategory
  description: string
  visitId: string
  status: "queued" | "uploading" | "uploaded" | "failed"
  operationId: string
  fileId?: string
  storagePath?: string
  phase: StagedUploadPhase
}

export interface PatientFileUploadProgress {
  localId: string
  status: "uploading" | "uploaded" | "failed"
  progress: number
  phase: StagedUploadPhase
  fileId?: string
  storagePath?: string
  error?: string
}

export type DeletePatientFileResult =
  | { ok: true; status: "deletion_pending" }
  | { ok: false; message: string }

export interface PatientFilesAdapter {
  listFiles: (patientId: string) => Promise<SavedPatientFileRecord[]>
  reserve: (input: {
    operationId: string
    patientId: string
    category: PatientFileCategory
    originalFileName: string
    mimeType: string
    declaredSize: number
    description: string | null
    visitId: string | null
  }) => Promise<Record<string, unknown>>
  upload: (
    storagePath: string,
    blob: Blob,
    contentType: string,
  ) => Promise<void>
  markStaged: (fileId: string) => Promise<Record<string, unknown>>
  finalize: (fileId: string) => Promise<Record<string, unknown>>
  requestDeletion: (
    fileId: string,
    reason?: string,
  ) => Promise<Record<string, unknown>>
  signFileUrls: (
    storagePaths: string[],
    expiresInSeconds: number,
  ) => Promise<Array<string | undefined>>
}

const FILE_COLUMNS =
  "id, category, original_file_name, storage_path, mime_type, file_size, description, visit_id, upload_status, uploaded_by, operation_id"

const ALREADY_EXISTS_PATTERN = /already exists|duplicate/i

export const supabasePatientFilesAdapter: PatientFilesAdapter = {
  async listFiles(patientId) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase
      .from("patient_files")
      .select(FILE_COLUMNS)
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false })
    if (error) throw new Error(error.message)
    return (data ?? []) as SavedPatientFileRecord[]
  },

  async reserve(input) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase.rpc("reserve_patient_file", {
      p_operation_id: input.operationId,
      p_patient_id: input.patientId,
      p_category: input.category,
      p_original_file_name: input.originalFileName,
      p_mime_type: input.mimeType,
      p_declared_size: input.declaredSize,
      p_description: input.description ?? undefined,
      p_visit_id: input.visitId ?? undefined,
    })
    if (error) throw new Error(error.message)
    return (data ?? {}) as Record<string, unknown>
  },

  async upload(storagePath, blob, contentType) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { error } = await supabase.storage
      .from("patient-files")
      .upload(storagePath, blob, { contentType, upsert: false })
    if (error) throw new Error(error.message)
  },

  async markStaged(fileId) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase.rpc("mark_patient_file_staged", {
      p_file_id: fileId,
    })
    if (error) throw new Error(error.message)
    return (data ?? {}) as Record<string, unknown>
  },

  async finalize(fileId) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase.rpc("finalize_patient_file", {
      p_file_id: fileId,
    })
    if (error) throw new Error(error.message)
    return (data ?? {}) as Record<string, unknown>
  },

  async requestDeletion(fileId, reason) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase.rpc(
      "request_patient_file_deletion",
      {
        p_file_id: fileId,
        p_reason: reason ?? undefined,
      },
    )
    if (error) throw new Error(error.message)
    return (data ?? {}) as Record<string, unknown>
  },

  async signFileUrls(storagePaths, expiresInSeconds) {
    if (!supabase || storagePaths.length === 0) return []
    if (storagePaths.length === 1) {
      const { data, error } = await supabase.storage
        .from("patient-files")
        .createSignedUrl(storagePaths[0], expiresInSeconds)
      return [error || !data?.signedUrl ? undefined : data.signedUrl]
    }
    const { data, error } = await supabase.storage
      .from("patient-files")
      .createSignedUrls(storagePaths, expiresInSeconds)
    if (error || !data) return storagePaths.map(() => undefined)
    return storagePaths.map((_, idx) => data[idx]?.signedUrl ?? undefined)
  },
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function mapRpcOutcome(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  return raw
}

export async function loadPatientFiles(
  patientId: string,
  adapter: PatientFilesAdapter = supabasePatientFilesAdapter,
): Promise<SavedPatientFileRecord[]> {
  const files = await adapter.listFiles(patientId)
  if (files.length === 0) return files
  const signedUrls = await adapter.signFileUrls(
    files.map((f) => f.storage_path),
    3600,
  )
  return files.map((file, idx) => ({
    ...file,
    thumbnailUrl: signedUrls[idx],
  }))
}

function isAlreadyExistsError(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  return ALREADY_EXISTS_PATTERN.test(err.message)
}

function mapOutcomeField(
  raw: Record<string, unknown>,
): { field: string; message: string } {
  return {
    field: asString(raw.field),
    message: asString(raw.message),
  }
}

/**
 * Uploads a batch of staged files through the reservation → upload → staged →
 * finalized lifecycle. Each step is idempotent: the item carries its phase,
 * file id and storage path across retries so a lost response resumes from the
 * last committed state rather than starting over.
 */
export async function uploadPatientFileBatch(
  patientId: string,
  items: StagedPatientFileInput[],
  onProgress?: (update: PatientFileUploadProgress) => void,
  adapter: PatientFilesAdapter = supabasePatientFilesAdapter,
): Promise<{ succeeded: number; failed: number }> {
  const queue = items.filter((i) => i.phase !== "finalized")
  if (queue.length === 0) return { succeeded: 0, failed: 0 }

  let succeeded = 0
  let failed = 0
  let cursor = 0
  const CONCURRENCY = 3

  const worker = async () => {
    while (cursor < queue.length) {
      const idx = cursor++
      const item = queue[idx]
      if (!item) continue

      let { fileId, storagePath, phase } = item
      const blob = item.processedBlob ?? item.file
      const mimeType = item.processedMime ?? item.file.type ?? "image/jpeg"

      // Bounded same-operation retry (Phase 11.7 §11): each attempt resumes
      // from the last committed phase with the SAME operationId/fileId, so a
      // transient network failure cannot orphan or duplicate the upload.
      // Non-transient (validation/auth) failures surface immediately.
      for (let attempt = 0; attempt < 3; attempt++) {
      try {
        if (phase === "pending") {
          const raw = await adapter.reserve({
            operationId: item.operationId,
            patientId,
            category: item.category,
            originalFileName: item.file.name,
            mimeType,
            declaredSize: blob.size,
            description: item.description.trim() || null,
            visitId: item.visitId || null,
          })
          const result = mapRpcOutcome(raw)
          if (result.outcome !== "ok") {
            throw new Error(asString(result.message) || "Could not reserve the upload.")
          }
          fileId = asString(result.file_id)
          storagePath = asString(result.storage_path)
          phase = "reserved"
          onProgress?.({
            localId: item.localId,
            status: "uploading",
            progress: 25,
            phase: "reserved",
            fileId,
            storagePath,
          })
        }

        if (phase === "reserved") {
          try {
            await adapter.upload(storagePath!, blob, mimeType)
          } catch (err) {
            if (!isAlreadyExistsError(err)) throw err
          }
          phase = "uploaded"
          onProgress?.({
            localId: item.localId,
            status: "uploading",
            progress: 55,
            phase: "uploaded",
            fileId,
            storagePath,
          })
        }

        if (phase === "uploaded") {
          const raw = await adapter.markStaged(fileId!)
          const result = mapRpcOutcome(raw)
          if (result.outcome !== "ok") {
            if (asString(result.field) === "upload") {
              phase = "reserved"
              onProgress?.({
                localId: item.localId,
                status: "uploading",
                progress: 25,
                phase: "reserved",
                fileId,
                storagePath,
              })
              throw new Error("Uploaded object was not found; retrying the upload.")
            }
            throw new Error(asString(result.message) || "Could not stage the upload.")
          }
          phase = "staged"
          onProgress?.({
            localId: item.localId,
            status: "uploading",
            progress: 75,
            phase: "staged",
            fileId,
            storagePath,
          })
        }

        if (phase === "staged") {
          const raw = await adapter.finalize(fileId!)
          const result = mapRpcOutcome(raw)
          if (result.outcome !== "ok") {
            if (asString(result.field) === "upload") {
              phase = "reserved"
              onProgress?.({
                localId: item.localId,
                status: "uploading",
                progress: 25,
                phase: "reserved",
                fileId,
                storagePath,
              })
              throw new Error("Uploaded object was not found; retrying the upload.")
            }
            throw new Error(asString(result.message) || "Could not finalize the upload.")
          }
          phase = "finalized"
        }

        succeeded++
        onProgress?.({
          localId: item.localId,
          status: "uploaded",
          progress: 100,
          phase: "finalized",
          fileId,
          storagePath,
        })
        break
      } catch (err) {
        const objectMissing =
          err instanceof Error &&
          err.message.startsWith("Uploaded object was not found")
        if (attempt < 2 && (objectMissing || isRetryableError(err))) {
          continue
        }
        failed++
        const msg =
          err instanceof Error
            ? err.message
            : "Upload failed. Check your connection and try again."
        onProgress?.({
          localId: item.localId,
          status: "failed",
          progress: phase === "pending" ? 0 : 25,
          phase,
          fileId,
          storagePath,
          error: msg,
        })
      }
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker()),
  )

  return { succeeded, failed }
}

/**
 * Requests durable deletion of a patient file. The metadata row transitions to
 * `deletion_pending`; a service-side worker removes the Storage object. The
 * caller removes the row from the UI immediately and surfaces a scheduling
 * message rather than a per-call success/failure on the Storage object.
 */
export async function requestPatientFileDeletion(
  fileId: string,
  reason: string | null,
  adapter: PatientFilesAdapter = supabasePatientFilesAdapter,
): Promise<DeletePatientFileResult> {
  try {
    const raw = await adapter.requestDeletion(fileId, reason ?? undefined)
    const result = mapRpcOutcome(raw)
    if (result.outcome === "ok") {
      return { ok: true, status: "deletion_pending" }
    }
    return { ok: false, message: asString(result.message) || "Could not delete the file." }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "File delete failed"
    return { ok: false, message: msg }
  }
}

export async function getPatientFileUrl(
  storagePath: string,
  expiresInSeconds = 300,
  adapter: PatientFilesAdapter = supabasePatientFilesAdapter,
): Promise<string | null> {
  const [url] = await adapter.signFileUrls([storagePath], expiresInSeconds)
  return url ?? null
}

export { mapOutcomeField }
