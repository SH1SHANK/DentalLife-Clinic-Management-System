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
