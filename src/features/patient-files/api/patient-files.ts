import { supabase } from "@/infrastructure/supabase/client"
import type { PatientFileCategory } from "../model/file-rules"

export type PatientFileUploadStatus = "staged" | "finalized" | "archived"

export interface SavedPatientFileRecord {
  id: string
  category: PatientFileCategory
  original_file_name: string
  storage_path: string
  mime_type: string
  file_size: number
  description: string | null
  visit_id: string | null
  upload_status?: PatientFileUploadStatus
  uploaded_by?: string | null
  thumbnailUrl?: string
}

export interface StagedPatientFileInput {
  localId: string
  file: File
  processedBlob?: Blob | null
  processedExt?: string | null
  processedMime?: string | null
  previewUrl?: string | null
  category: PatientFileCategory
  description: string
  visitId: string
  status: "queued" | "uploading" | "uploaded" | "failed"
}

export interface PatientFileUploadProgress {
  localId: string
  status: "uploading" | "uploaded" | "failed"
  progress: number
  error?: string
}

export type DeletePatientFileResult =
  | { ok: true; warning?: string }
  | { ok: false; message: string }

/**
 * Seam between Storage objects and their PostgreSQL metadata. The adapter
 * exposes the storage write and the metadata RPC separately so the workflow
 * can keep the database as the authority and treat storage as a follow-on.
 */
export interface PatientFilesAdapter {
  listFiles: (patientId: string) => Promise<SavedPatientFileRecord[]>
  uploadAndRecordFile: (params: {
    patientId: string
    storagePath: string
    blob: Blob
    mimeType: string
    originalName: string
    category: PatientFileCategory
    description: string | null
    visitId: string | null
  }) => Promise<void>
  /** Runs the lifecycle RPC and returns the authoritative storage path. */
  removeFileMetadata: (
    fileId: string,
    options: { isUnfinalized: boolean },
  ) => Promise<string | null>
  removeStoredFile: (storagePath: string) => Promise<void>
  signFileUrls: (
    storagePaths: string[],
    expiresInSeconds: number,
  ) => Promise<Array<string | undefined>>
  finalizeFile: (fileId: string) => Promise<void>
  archiveFile: (fileId: string, reason?: string) => Promise<void>
}

const FILE_COLUMNS =
  "id, category, original_file_name, storage_path, mime_type, file_size, description, visit_id, upload_status, uploaded_by"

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

  async uploadAndRecordFile({
    patientId,
    storagePath,
    blob,
    mimeType,
    originalName,
    category,
    description,
    visitId,
  }) {
    if (!supabase) throw new Error("Database not connected")
    const { error: uploadErr } = await supabase.storage
      .from("patient-files")
      .upload(storagePath, blob, { contentType: mimeType, upsert: false })
    if (uploadErr) throw new Error(uploadErr.message)

    const { error: dbErr } = await supabase.from("patient_files").insert({
      patient_id: patientId,
      category,
      storage_path: storagePath,
      original_file_name: originalName,
      mime_type: mimeType,
      file_size: blob.size,
      description,
      visit_id: visitId,
    })
    if (dbErr) {
      // Compensating rollback: avoid orphaned storage object when metadata insert fails.
      await supabase.storage
        .from("patient-files")
        .remove([storagePath])
        .catch(() => {})
      throw new Error(dbErr.message)
    }
  },

  async removeFileMetadata(fileId, options) {
    if (!supabase) throw new Error("Database not connected")
    const rpcName = options.isUnfinalized
      ? "delete_own_unfinalized_patient_file"
      : "delete_patient_file_admin"
    const { data, error } = await supabase.rpc(rpcName, { p_file_id: fileId })
    if (error) throw new Error(error.message)
    return (data as string | null) ?? null
  },

  async removeStoredFile(storagePath) {
    if (!supabase) throw new Error("Database not connected")
    const { error } = await supabase.storage
      .from("patient-files")
      .remove([storagePath])
    if (error) throw new Error(error.message)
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

  async finalizeFile(fileId) {
    if (!supabase) throw new Error("Database not connected")
    const { error } = await supabase.rpc("finalize_patient_file", {
      p_file_id: fileId,
    })
    if (error) throw new Error(error.message)
  },

  async archiveFile(fileId, reason) {
    if (!supabase) throw new Error("Database not connected")
    const { error } = await supabase.rpc("archive_patient_file", {
      p_file_id: fileId,
      p_reason: reason,
    })
    if (error) throw new Error(error.message)
  },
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

export async function uploadPatientFileBatch(
  patientId: string,
  items: StagedPatientFileInput[],
  onProgress?: (update: PatientFileUploadProgress) => void,
  adapter: PatientFilesAdapter = supabasePatientFilesAdapter,
): Promise<{ succeeded: number; failed: number }> {
  const queue = items.filter((i) => i.status !== "uploaded")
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

      onProgress?.({ localId: item.localId, status: "uploading", progress: 25 })

      try {
        const blob = item.processedBlob ?? item.file
        const ext = item.processedExt ?? "jpg"
        const mimeType = item.processedMime ?? item.file.type ?? "image/jpeg"
        const storagePath = `${patientId}/${crypto.randomUUID()}.${ext}`

        onProgress?.({ localId: item.localId, status: "uploading", progress: 65 })

        await adapter.uploadAndRecordFile({
          patientId,
          storagePath,
          blob,
          mimeType,
          originalName: item.file.name,
          category: item.category,
          description: item.description.trim() || null,
          visitId: item.visitId || null,
        })

        succeeded++
        onProgress?.({ localId: item.localId, status: "uploaded", progress: 100 })
      } catch (err) {
        failed++
        const msg =
          err instanceof Error
            ? err.message
            : "Upload failed. Check your connection and try again."
        onProgress?.({
          localId: item.localId,
          status: "failed",
          progress: 0,
          error: msg,
        })
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker()),
  )

  return { succeeded, failed }
}

/**
 * Deletes a patient file. The database lifecycle RPC runs first so an
 * unauthorized or illegal delete never touches Storage; a failure to clean up
 * the object afterwards is reported as a warning instead of hiding a deleted
 * record behind a "failed" result.
 */
export async function deletePatientFile(
  file: Pick<
    SavedPatientFileRecord,
    "id" | "storage_path" | "original_file_name" | "upload_status"
  >,
  adapter: PatientFilesAdapter = supabasePatientFilesAdapter,
): Promise<DeletePatientFileResult> {
  let storedPath: string
  try {
    const removedPath = await adapter.removeFileMetadata(file.id, {
      isUnfinalized: file.upload_status === "staged",
    })
    storedPath = removedPath ?? file.storage_path
  } catch (err) {
    const msg = err instanceof Error ? err.message : "File delete failed"
    return {
      ok: false,
      message: `Could not delete ${file.original_file_name}: ${msg}`,
    }
  }

  try {
    await adapter.removeStoredFile(storedPath)
    return { ok: true }
  } catch {
    return {
      ok: true,
      warning: `${file.original_file_name} was removed, but its stored copy could not be cleaned up.`,
    }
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

export async function finalizePatientFile(
  fileId: string,
  adapter: PatientFilesAdapter = supabasePatientFilesAdapter,
): Promise<void> {
  await adapter.finalizeFile(fileId)
}

export async function archivePatientFile(
  fileId: string,
  reason?: string,
  adapter: PatientFilesAdapter = supabasePatientFilesAdapter,
): Promise<void> {
  await adapter.archiveFile(fileId, reason)
}
