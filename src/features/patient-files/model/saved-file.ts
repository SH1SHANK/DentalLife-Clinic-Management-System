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
  upload_status?: "staged" | "finalized" | "archived"
  uploaded_by?: string | null
}
