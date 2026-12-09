import { getTodayInKolkata, isoToKolkataParts, kolkataDateTimeToIso } from "../../../shared/lib/date.ts"
import { supabase } from "../../../infrastructure/supabase/client.ts"

export type PatientFileCategory = "clinical_photo" | "xray" | "document" | "other"

export interface SavedPatientFileRecord {
  id: string
  category: PatientFileCategory
  original_file_name: string
  storage_path: string
  mime_type: string
  file_size: number
  description: string | null
  visit_id: string | null
  upload_status?: "staged" | "finalized" | "archived"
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

export interface PatientRecordRow {
  id: string
  op_number: string
  full_name: string
  age_years: number | null
  sex: string | null
  phone: string | null
  phone_secondary: string | null
  email: string | null
  address: string | null
  blood_group: string | null
  medical_alerts: string | null
  general_notes: string | null
  created_at: string
}

export interface VisitSummary {
  id: string
  visited_at: string
}

export interface OpConflict {
  id: string
  full_name: string
  archived: boolean
}

export interface PatientSaveInput {
  op_number: string
  full_name: string
  age_years: string
  sex?: string
  phone: string
  phone_secondary: string
  email: string
  address: string
  blood_group?: string
  medical_alerts: string
  general_notes: string
  registrationDate: string
}

export interface PatientWritePayload {
  created_at: string
  op_number: string
  full_name: string
  age_years: number | null
  sex: string | null
  phone: string
  phone_secondary: string | null
  email: string | null
  address: string | null
  blood_group: string | null
  medical_alerts: string | null
  general_notes: string | null
}

export interface TreatmentWritePayload {
  patient_id: string
  treatment_type: string
  description: string | null
  status: string
  treatment_date: string
}

export interface TreatmentBatchInput {
  selected: string[]
  otherDescription: string
  date: string
}

export interface PatientFileUploadProgress {
  localId: string
  status: "uploading" | "uploaded" | "failed"
  progress: number
  error?: string
}

export interface PatientRecordAdapter {
  fetchPatientBundle: (patientId: string) => Promise<{
    patient: PatientRecordRow | null
    files: SavedPatientFileRecord[]
    visits: VisitSummary[]
    error?: string
  }>
  findOpConflict: (opNumber: string, excludePatientId?: string) => Promise<OpConflict | null>
  upsertPatient: (
    patientId: string | undefined,
    payload: PatientWritePayload
  ) => Promise<string>
  recordTreatments: (rows: TreatmentWritePayload[]) => Promise<void>
  archivePatient: (patientId: string, archivedAtIso: string) => Promise<void>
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
  removeStoredFile: (
    fileId: string,
    storagePath: string,
    options?: { isUnfinalized?: boolean }
  ) => Promise<void>
  signFileUrls: (
    storagePaths: string[],
    expiresInSeconds: number
  ) => Promise<Array<string | undefined>>
}

export const supabasePatientRecordAdapter: PatientRecordAdapter = {
  async fetchPatientBundle(patientId) {
    if (!supabase) throw new Error("Database client is not configured.")
    const [patientRes, filesRes, visitsRes] = await Promise.all([
      supabase
        .from("patients")
        .select(
          "id, op_number, full_name, age_years, sex, phone, phone_secondary, email, address, blood_group, medical_alerts, general_notes, created_at"
        )
        .eq("id", patientId)
        .single(),
      supabase
        .from("patient_files")
        .select(
          "id, category, original_file_name, storage_path, mime_type, file_size, description, visit_id, upload_status, uploaded_by"
        )
        .eq("patient_id", patientId)
        .order("created_at", { ascending: false }),
      supabase
        .from("visits")
        .select("id, visited_at")
        .eq("patient_id", patientId)
        .order("visited_at", { ascending: false }),
    ])

    if (patientRes.error || !patientRes.data) {
      return {
        patient: null,
        files: [],
        visits: [],
        error: patientRes.error?.message ?? "Patient not found.",
      }
    }

    return {
      patient: patientRes.data as PatientRecordRow,
      files: (filesRes.data ?? []) as SavedPatientFileRecord[],
      visits: (visitsRes.data ?? []) as VisitSummary[],
    }
  },

  async findOpConflict(opNumber, excludePatientId) {
    if (!supabase) return null
    let query = supabase
      .from("patients")
      .select("id, full_name, archived_at")
      .ilike("op_number", opNumber)
      .limit(1)
    if (excludePatientId) {
      query = query.neq("id", excludePatientId)
    }
    const { data } = await query
    const match = (data ?? [])[0] as
      | { id: string; full_name: string; archived_at: string | null }
      | undefined
    if (!match) return null
    return {
      id: match.id,
      full_name: match.full_name,
      archived: Boolean(match.archived_at),
    }
  },

  async upsertPatient(patientId, payload) {
    if (!supabase) throw new Error("Database client is not configured.")
    if (!patientId) {
      const { data, error } = await supabase
        .from("patients")
        .insert(payload)
        .select("id")
        .single()
      if (error || !data) {
        throw new Error(
          error?.message ?? "Could not save. Check your internet connection and try again."
        )
      }
      return data.id as string
    }
    const { error } = await supabase.from("patients").update(payload).eq("id", patientId)
    if (error) throw new Error(error.message)
    return patientId
  },

  async recordTreatments(rows) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { error } = await supabase.from("treatments").insert(rows)
    if (error) throw new Error(error.message)
  },

  async archivePatient(patientId, archivedAtIso) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { error } = await supabase
      .from("patients")
      .update({ archived_at: archivedAtIso })
      .eq("id", patientId)
    if (error) throw new Error(error.message)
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
      await supabase.storage.from("patient-files").remove([storagePath]).catch(() => {})
      throw new Error(dbErr.message)
    }
  },

  async removeStoredFile(fileId, storagePath, options) {
    if (!supabase) throw new Error("Database not connected")
    const { error: storageErr } = await supabase.storage
      .from("patient-files")
      .remove([storagePath])
    if (storageErr) throw new Error(storageErr.message)

    const rpcName = options?.isUnfinalized
      ? "delete_own_unfinalized_patient_file"
      : "delete_patient_file_admin"
    const { error: dbErr } = await supabase.rpc(rpcName, {
      p_file_id: fileId,
    })
    if (dbErr) throw new Error(dbErr.message)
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

export async function loadPatientRecord(
  patientId: string,
  adapter: PatientRecordAdapter = supabasePatientRecordAdapter
): Promise<{
  patient: PatientRecordRow
  registrationDate: string
  visits: VisitSummary[]
  files: SavedPatientFileRecord[]
}> {
  const bundle = await adapter.fetchPatientBundle(patientId)
  if (!bundle.patient) {
    throw new Error(bundle.error ?? "Patient not found.")
  }

  let files = bundle.files
  if (files.length > 0) {
    const signedUrls = await adapter.signFileUrls(
      files.map((f) => f.storage_path),
      3600
    )
    files = files.map((f, idx) => ({
      ...f,
      thumbnailUrl: signedUrls[idx],
    }))
  }

  return {
    patient: bundle.patient,
    registrationDate: isoToKolkataParts(bundle.patient.created_at).date,
    visits: bundle.visits,
    files,
  }
}

export async function checkOpAvailability(
  opNumber: string,
  excludePatientId?: string,
  adapter: PatientRecordAdapter = supabasePatientRecordAdapter
): Promise<OpConflict | null> {
  const trimmed = opNumber.trim()
  if (!trimmed) return null
  return adapter.findOpConflict(trimmed, excludePatientId)
}

export async function uploadPatientFileBatch(
  patientId: string,
  items: StagedPatientFileInput[],
  onProgress?: (update: PatientFileUploadProgress) => void,
  adapter: PatientRecordAdapter = supabasePatientRecordAdapter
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
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker())
  )

  return { succeeded, failed }
}

export async function savePatientRecord(
  params: {
    patientId?: string
    isNew: boolean
    input: PatientSaveInput
    treatmentDraft: TreatmentBatchInput
    stagedFiles: StagedPatientFileInput[]
    onFileProgress?: (update: PatientFileUploadProgress) => void
  },
  adapter: PatientRecordAdapter = supabasePatientRecordAdapter
): Promise<
  | { ok: false; opConflict: OpConflict }
  | {
      ok: true
      patientId: string
      treatmentError: string | null
      uploadSucceeded: number
      uploadFailed: number
    }
> {
  const conflict = await checkOpAvailability(
    params.input.op_number,
    params.patientId,
    adapter
  )
  if (conflict) {
    return { ok: false, opConflict: conflict }
  }

  const payload: PatientWritePayload = {
    created_at: kolkataDateTimeToIso(params.input.registrationDate, "00:00"),
    op_number: params.input.op_number.trim(),
    full_name: params.input.full_name.trim(),
    age_years:
      params.input.age_years.trim() === "" ? null : Number(params.input.age_years),
    sex: params.input.sex || null,
    phone: params.input.phone,
    phone_secondary: params.input.phone_secondary || null,
    email: params.input.email.trim() || null,
    address: params.input.address.trim() || null,
    blood_group: params.input.blood_group || null,
    medical_alerts: params.input.medical_alerts.trim() || null,
    general_notes: params.input.general_notes.trim() || null,
  }

  if (!params.isNew && !params.patientId) {
    throw new Error("Missing patient id.")
  }
  const targetPatientId = await adapter.upsertPatient(
    params.isNew ? undefined : params.patientId,
    payload
  )

  let treatmentError: string | null = null
  if (params.treatmentDraft.selected.length > 0) {
    const rows: TreatmentWritePayload[] = params.treatmentDraft.selected.map((t) => ({
      patient_id: targetPatientId,
      treatment_type: t,
      description:
        t === "Other" ? params.treatmentDraft.otherDescription.trim() || null : null,
      status: "completed",
      treatment_date: params.treatmentDraft.date || getTodayInKolkata(),
    }))
    try {
      await adapter.recordTreatments(rows)
    } catch (err) {
      treatmentError = err instanceof Error ? err.message : "Treatment insert failed."
    }
  }

  let uploadSucceeded = 0
  let uploadFailed = 0
  if (params.stagedFiles.length > 0) {
    const uploadRes = await uploadPatientFileBatch(
      targetPatientId,
      params.stagedFiles,
      params.onFileProgress,
      adapter
    )
    uploadSucceeded = uploadRes.succeeded
    uploadFailed = uploadRes.failed
  }

  return {
    ok: true,
    patientId: targetPatientId,
    treatmentError,
    uploadSucceeded,
    uploadFailed,
  }
}

export async function deletePatientFile(
  file: Pick<
    SavedPatientFileRecord,
    "id" | "storage_path" | "original_file_name" | "upload_status"
  >,
  adapter: PatientRecordAdapter = supabasePatientRecordAdapter
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    await adapter.removeStoredFile(file.id, file.storage_path, {
      isUnfinalized: file.upload_status === "staged",
    })
    return { ok: true }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "File delete failed"
    return {
      ok: false,
      message: `Could not delete ${file.original_file_name}: ${msg}`,
    }
  }
}

export async function archivePatientRecord(
  patientId: string,
  adapter: PatientRecordAdapter = supabasePatientRecordAdapter
): Promise<void> {
  await adapter.archivePatient(patientId, new Date().toISOString())
}

export async function getPatientFileUrl(
  storagePath: string,
  expiresInSeconds = 300,
  adapter: PatientRecordAdapter = supabasePatientRecordAdapter
): Promise<string | null> {
  const [url] = await adapter.signFileUrls([storagePath], expiresInSeconds)
  return url ?? null
}
