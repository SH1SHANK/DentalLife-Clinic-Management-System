export type PatientFileCategory =
  | "clinical_photo"
  | "xray"
  | "document"
  | "other"

export interface SavedPatientFile {
  id: string
  category: string
  original_file_name: string
  storage_path: string
  mime_type?: string | null
  file_size?: number | null
  description?: string | null
  visit_id?: string | null
  thumbnailUrl?: string
  upload_status?: "reserved" | "staged" | "finalized" | "archived" | "deletion_pending"
  uploaded_by?: string | null
}

export const MAX_FILE_BYTES = 15 * 1024 * 1024 // 15 MB
export const MAX_BATCH_COUNT = 20

const visitDateFormatter = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" })

export function formatVisitDate(iso: string): string {
  return visitDateFormatter.format(new Date(iso))
}

export function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "—"
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function categoryLabel(category: string): string {
  if (category === "xray") return "X-ray"
  if (category === "document") return "PDF document"
  if (category === "other") return "Other file"
  // Legacy profile_photo records remain available as clinical image attachments.
  return "Clinical photo"
}

export function isPdfFile(name: string, mime?: string | null): boolean {
  return mime === "application/pdf" || /\.pdf$/i.test(name)
}
