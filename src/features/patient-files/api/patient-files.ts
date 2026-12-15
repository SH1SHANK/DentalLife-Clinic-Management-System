import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from "@supabase/supabase-js"
import pLimit from "p-limit"
import { captureTelemetry, logTelemetry } from "@/infrastructure/posthog"
import { supabase } from "@/infrastructure/supabase/client"
import { invokeFunction } from "@/infrastructure/supabase/functions"
import { retryDelay, shouldRetry } from "@/shared/lib/query-client"
import type { SavedPatientFile } from "../model/patient-file"
import type { StagedPatientFile, StagedUploadPhase } from "../model/staged-file"

export interface PatientFileUploadProgress {
  localId: string
  status: "uploading" | "uploaded" | "failed"
  progress: number
  phase: StagedUploadPhase
  fileId?: string
  error?: string
}

export async function loadPatientFiles(patientId: string): Promise<SavedPatientFile[]> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { data, error } = await supabase
    .from("patient_files")
    .select("id, category, original_file_name, mime_type, file_size, description, visit_id, upload_status, uploaded_by, created_at")
    .eq("patient_id", patientId)
    .in("upload_status", ["reserved", "finalized", "archived", "deletion_pending"])
    .order("created_at", { ascending: false })
  if (error) throw new Error("Could not load patient files. Try again.")
  return data as SavedPatientFile[]
}

class FileRequestError extends Error {
  readonly status: number
  readonly code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function fileRequest<T>(body: Record<string, unknown>): Promise<T> {
  if (!navigator.onLine) throw new FileRequestError("You’re offline. Reconnect and try again.", 0)
  try {
    return await invokeFunction<T>("patient-files-r2", { body })
  } catch (error) {
    if (error instanceof FunctionsHttpError) {
      const response: Response = error.context
      const details = await response.json().catch(() => null)
      throw new FileRequestError(details?.error ?? "File request failed. Try again.", response.status, details?.code)
    }
    if (error instanceof FunctionsFetchError || error instanceof FunctionsRelayError) {
      throw new FileRequestError("Check your connection and try again.", 503)
    }
    throw error
  }
}

export async function fetchPatientFile(fileId: string, disposition: "inline" | "attachment", signal?: AbortSignal) {
  const { url } = await fileRequest<{ url: string }>({ action: "get_download_url", fileId, disposition })
  const response = await fetch(url, {
    cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal,
  })
  if (!response.ok) throw new FileRequestError("Could not retrieve the file. Try again.", response.status)
  return response.blob()
}

function stripControlCharacters(value: string): string {
  return [...value].filter((ch) => {
    const code = ch.codePointAt(0) ?? 0
    return code >= 32 && code !== 127
  }).join("")
}

function patientFileDownloadName(file: SavedPatientFile): string {
  const extension = file.mime_type === "application/pdf" ? "pdf" : file.mime_type === "image/jpeg" ? "jpg" : file.mime_type.slice(6)
  const safeBase = stripControlCharacters(
    file.original_file_name
      .replace(/\.[^.]+$/, "")
      .replace(/[/\\]/g, "_"),
  )
    .trim()
    .replace(/^\.+|\.+$/g, "") || "file"
  return `${safeBase}.${extension}`
}

export async function downloadPatientFile(file: SavedPatientFile) {
  const blob = await fetchPatientFile(file.id, "attachment")
  const link = document.createElement("a")
  link.download = patientFileDownloadName(file)
  link.href = URL.createObjectURL(blob)
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

const limitDownload = pLimit(3)

/**
 * Downloads every finalized file as one ZIP (JSZip lazily imported so the
 * main bundle stays lean). Progress reports 0–80 while fetching files
 * (3 at a time, fresh presigned URL per file) and 80–100 while zipping.
 */
export async function downloadAllPatientFiles(
  files: SavedPatientFile[],
  archiveBaseName: string,
  onProgress?: (percent: number) => void,
): Promise<void> {
  const finalized = files.filter((file) => file.upload_status === "finalized")
  if (finalized.length === 0) {
    throw new Error("No saved files to download.")
  }
  const { default: JSZip } = await import("jszip")
  const zip = new JSZip()
  const usedNames = new Set<string>()
  let completed = 0
  await Promise.all(
    finalized.map((file) =>
      limitDownload(async () => {
        const blob = await fetchPatientFile(file.id, "attachment")
        let name = patientFileDownloadName(file)
        if (usedNames.has(name)) {
          const dot = name.lastIndexOf(".")
          const stem = dot >= 0 ? name.slice(0, dot) : name
          const ext = dot >= 0 ? name.slice(dot) : ""
          let n = 2
          while (usedNames.has(`${stem} (${n})${ext}`)) n++
          name = `${stem} (${n})${ext}`
        }
        usedNames.add(name)
        zip.file(name, blob)
        completed++
        onProgress?.(Math.round((completed / finalized.length) * 80))
      }),
    ),
  )
  const blob = await zip.generateAsync({ type: "blob" }, (metadata) => {
    onProgress?.(80 + Math.round(metadata.percent * 0.2))
  })
  const safeName =
    archiveBaseName.replace(/[/\\]/g, "_").trim().replace(/^\.+|\.+$/g, "") ||
    "patient-files"
  const link = document.createElement("a")
  link.download = `${safeName}.zip`
  link.href = URL.createObjectURL(blob)
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

async function sha256Hex(blob: Blob): Promise<string | null> {
  try {
    const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer())
    return [...new Uint8Array(digest)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  } catch {
    return null
  }
}

function hexToBase64(hex: string): string {
  const bytes = Uint8Array.from(
    hex.match(/.{2}/g)?.map((h) => parseInt(h, 16)) ?? [],
  )
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function putFile(url: string, item: StagedPatientFile, progress: (percent: number) => void, signal?: AbortSignal, checksumBase64?: string | null) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new FileRequestError("Upload cancelled.", 0))
      return
    }
    const xhr = new XMLHttpRequest()
    const onAbort = () => xhr.abort()
    signal?.addEventListener("abort", onAbort, { once: true })
    const cleanup = () => signal?.removeEventListener("abort", onAbort)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) progress(Math.floor(100 * event.loaded / event.total))
    }
    xhr.onload = () => {
      cleanup()
      // A previous PUT may have succeeded without its response reaching us.
      // Only confirmation against the reservation can declare the file saved.
      if ((xhr.status >= 200 && xhr.status < 300) || xhr.status === 412) resolve()
      else reject(new FileRequestError("Upload failed. Try again.", xhr.status))
    }
    xhr.onerror = xhr.ontimeout = xhr.onabort = () => {
      cleanup()
      reject(new FileRequestError("Upload interrupted. Check your connection and try again.", 503))
    }
    xhr.open("PUT", url)
    // Scale the timeout with size (assumes ~200 KB/s worst-case clinic link).
    xhr.timeout = Math.min(
      900_000,
      Math.max(120_000, Math.ceil(item.processedBlob.size / (200 * 1024)) * 1000),
    )
    xhr.setRequestHeader("Content-Type", item.processedMime)
    if (checksumBase64) xhr.setRequestHeader("x-amz-checksum-sha256", checksumBase64)
    xhr.setRequestHeader("If-None-Match", "*")
    xhr.send(item.processedBlob)
  })
}

type Reservation = { fileId: string } & (
  | { status: "reserved"; uploadUrl: string }
  | { status: "finalized" }
)

const limitUpload = pLimit(4)

export async function uploadPatientFileBatch(
  patientId: string,
  items: StagedPatientFile[],
  onProgress: (update: PatientFileUploadProgress) => void,
  signalFor?: (localId: string) => AbortSignal | undefined,
): Promise<{ succeeded: number; failed: number }> {
  let succeeded = 0
  let failed = 0
  await Promise.all(items.map((item) => {
    if (item.status === "uploading" || item.status === "uploaded") return
    let { fileId, phase, progress } = item
    const report = (percent: number, status: PatientFileUploadProgress["status"] = "uploading", error?: string) => {
      progress = percent
      onProgress({ localId: item.localId, fileId, phase, status, progress, error })
    }
    report(phase === "uploaded" ? 100 : 0)
    return limitUpload(async () => {
      const signal = signalFor?.(item.localId)
      // Abort is only wired into the XHR PUT; re-check it at every phase
      // boundary so a cancel during hashing, reservation, retry backoff
      // or confirmation cannot keep writing after the user cancelled.
      const throwIfAborted = () => {
        if (signal?.aborted) throw new FileRequestError("Upload cancelled.", 0)
      }
      for (let attempt = 0; ; attempt++) {
        try {
          throwIfAborted()
          if (phase !== "uploaded" || !fileId) {
            const checksumHex = await sha256Hex(item.processedBlob)
            throwIfAborted()
            const reservation = await fileRequest<Reservation>({
              action: "create_upload_url",
              operationId: item.operationId,
              patientId,
              category: item.category,
              originalFileName: item.file.name,
              mimeType: item.processedMime,
              fileSize: item.processedBlob.size,
              description: item.description.trim() || null,
              visitId: item.visitId || null,
              ...(checksumHex ? { sha256: checksumHex } : {}),
            })
            fileId = reservation.fileId
            if (reservation.status === "reserved") {
              phase = "reserved"
              report(0)
              await putFile(
                reservation.uploadUrl,
                item,
                report,
                signal,
                checksumHex ? hexToBase64(checksumHex) : null,
              )
              phase = "uploaded"
            } else {
              phase = "finalized"
            }
          }
          if (phase === "uploaded") {
            throwIfAborted()
            report(100)
            const confirmed = await fileRequest<{ status: string }>({ action: "confirm_upload", fileId })
            if (confirmed.status !== "finalized") throw new Error("Could not confirm the upload. Try again.")
            phase = "finalized"
          }
          succeeded++
          void captureTelemetry("file_upload_completed", {
            input_source: item.inputSource,
            outcome: "completed",
          })
          report(100, "uploaded")
          return
        } catch (error) {
          if (signal?.aborted) {
            failed++
            report(progress, "failed", "Upload cancelled.")
            return
          }
          const missing = error instanceof FileRequestError && error.code === "missing"
          if (missing) phase = "reserved"
          if ((missing && attempt < 2) || shouldRetry(attempt, error)) {
            await new Promise<void>((resolve) => {
              const finish = () => {
                window.clearTimeout(timer)
                signal?.removeEventListener("abort", onAbort)
                resolve()
              }
              const onAbort = () => finish()
              const timer = window.setTimeout(finish, retryDelay(attempt, error))
              signal?.addEventListener("abort", onAbort, { once: true })
            })
            continue
          }
          failed++
          // Report genuine upload failures (network/server), not
          // user-correctable validation responses, under one grouped
          // "upload" issue fingerprint.
          if (
            !(error instanceof FileRequestError) ||
            error.status === 0 ||
            error.status >= 500
          ) {
            void logTelemetry("warn", "file.finalize", "failed", {
              source: "files",
              error_class: error instanceof Error ? error.name : undefined,
            })
            void captureTelemetry("file_upload_completed", {
              input_source: item.inputSource,
              outcome: "failed",
            })
            void import("@/infrastructure/posthog")
              .then((m) => m.captureHandledError(error, "upload"))
              .catch(() => undefined)
          }
          report(progress, "failed", error instanceof Error ? error.message : "Upload failed. Try again.")
          return
        }
      }
    })
  }))
  return { succeeded, failed }
}

export async function requestPatientFileDeletion(file: SavedPatientFile): Promise<
  | { ok: true; status: "archived" | "deleted" }
  | { ok: false; message: string }
> {
  const archive = file.upload_status === "finalized"
  try {
    const result = await fileRequest<{ status: string }>({
      action: archive ? "archive_file" : "delete_file",
      fileId: file.id,
    })
    const status = archive ? "archived" : "deleted"
    if (result.status !== status) throw new Error("File change not confirmed. Refresh and try again.")
    return { ok: true, status }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "File change not confirmed. Refresh and try again.",
    }
  }
}
