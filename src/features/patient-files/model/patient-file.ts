export type PatientFileCategory =
  | "clinical_photo"
  | "xray"
  | "document"
  | "other"

/** Structural subset of the clinical-records visit summary this
 * feature renders (id + visited_at for visit date labels). Declared
 * locally so patient-files never imports clinical-records — the two
 * features reference each other and a barrel import either way forms
 * a cycle (arch:check). */
export interface VisitSummaryRef {
  id: string
  visited_at: string
}

export interface SavedPatientFile {
  id: string
  category: string
  original_file_name: string
  mime_type: string
  file_size: number
  description: string | null
  visit_id: string | null
  upload_status: "reserved" | "finalized" | "archived" | "deletion_pending"
  uploaded_by: string | null
  created_at?: string
}

export const MAX_FILE_BYTES = 50 * 1024 * 1024 // 50 MB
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
  return "Clinical photo"
}

export function isPdfFile(name: string, mime?: string | null): boolean {
  return mime ? mime === "application/pdf" : /\.pdf$/i.test(name)
}
