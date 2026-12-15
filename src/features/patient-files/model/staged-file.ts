import {
  MAX_BATCH_COUNT,
  MAX_FILE_BYTES,
  formatBytes,
  isPdfFile,
  type PatientFileCategory,
} from "./patient-file"
import { downscaleImage } from "./image-processing"

export type StagedFileStatus = "queued" | "uploading" | "uploaded" | "failed"

/** How the user chose this file (analytics enum only — no file data). */
export type FileInputSource = "camera" | "gallery" | "files" | "drop"

export type StagedUploadPhase =
  | "pending"
  | "reserved"
  | "uploaded"
  | "finalized"

export interface StagedPatientFile {
  localId: string
  file: File
  processedBlob: Blob
  processedExt: string
  processedMime: string
  previewUrl: string | null
  thumbUrl: string | null
  isPdf: boolean
  category: PatientFileCategory
  description: string
  visitId: string
  sizeBytes: number
  status: StagedFileStatus
  progress: number
  error?: string
  operationId: string
  fileId?: string
  phase: StagedUploadPhase
  inputSource: FileInputSource
}

export function createStagedPreview(item: StagedPatientFile): string | null {
  if (item.isPdf) return null
  return URL.createObjectURL(item.processedBlob)
}

export function revokeStagedPreview(item: StagedPatientFile): void {
  if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
  if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl)
}

/**
 * Validates and prepares raw files for staging. Image files are downscaled;
 * PDFs are passed through. Images that never reach the queue must have their
 * object URLs revoked by the caller when it abandons the result.
 */
export async function prepareStagedFiles(
  rawFiles: File[],
  imageCategory: PatientFileCategory = "clinical_photo",
  inputSource: FileInputSource = "files",
): Promise<{ prepared: StagedPatientFile[]; errors: string[] }> {
  const errors: string[] = []
  if (rawFiles.length === 0) return { prepared: [], errors }

  const batch = rawFiles.slice(0, MAX_BATCH_COUNT)
  if (rawFiles.length > MAX_BATCH_COUNT) {
    errors.push(
      `You selected ${rawFiles.length} files. Only the first ${MAX_BATCH_COUNT} files were added.`,
    )
  }

  const prepared: StagedPatientFile[] = []

  for (const file of batch) {
    if (!file.size) {
      errors.push(`${file.name}: Choose a file that isn’t empty.`)
      continue
    }
    if (isPdfFile(file.name, file.type)) {
      if (file.size > MAX_FILE_BYTES) {
        errors.push(
          `${file.name}: File is too large (${formatBytes(file.size)}). Maximum size is ${formatBytes(MAX_FILE_BYTES)}.`,
        )
        continue
      }
      prepared.push({
        localId: crypto.randomUUID(),
        file,
        processedBlob: file.type ? file : file.slice(0, file.size, "application/pdf"),
        processedExt: "pdf",
        processedMime: "application/pdf",
        previewUrl: null,
        thumbUrl: null,
        isPdf: true,
        category: "document",
        description: "",
        visitId: "",
        sizeBytes: file.size,
        status: "queued",
        progress: 0,
        operationId: crypto.randomUUID(),
        phase: "pending",
        inputSource,
      })
      continue
    }

    if (!file.type.startsWith("image/")) {
      errors.push(`${file.name}: Choose an image or PDF file.`)
      continue
    }

    try {
      const { blob, ext, mimeType, thumbBlob } = await downscaleImage(file, 1600, 0.8)
      if (blob.size > MAX_FILE_BYTES) {
        errors.push(
          `${file.name}: File is still over ${formatBytes(MAX_FILE_BYTES)} after resizing (${formatBytes(blob.size)}).`,
        )
        continue
      }
      prepared.push({
        localId: crypto.randomUUID(),
        file,
        processedBlob: blob,
        processedExt: ext,
        processedMime: mimeType,
        previewUrl: URL.createObjectURL(blob),
        thumbUrl: URL.createObjectURL(thumbBlob),
        isPdf: false,
        category: imageCategory,
        description: "",
        visitId: "",
        sizeBytes: blob.size,
        status: "queued",
        progress: 0,
        operationId: crypto.randomUUID(),
        phase: "pending",
        inputSource,
      })
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : `Could not process ${file.name}.`
      errors.push(`${file.name}: ${msg}`)
    }
  }

  return { prepared, errors }
}
