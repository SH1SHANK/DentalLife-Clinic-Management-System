import type { SavedPatientFile } from "./patient-file"
import type { StagedPatientFile } from "./staged-file"

export interface SavedPreviewItem {
  kind: "saved"
  id: string
  name: string
  savedFile: SavedPatientFile
}

export interface StagedPreviewItem {
  kind: "staged"
  id: string
  name: string
  url: string
  stagedFile: StagedPatientFile
}

export type PreviewItem = SavedPreviewItem | StagedPreviewItem

export function buildPreviewItems(
  savedFiles: SavedPatientFile[],
  stagedFiles: StagedPatientFile[],
): PreviewItem[] {
  const saved: SavedPreviewItem[] = savedFiles
    .filter((f) => f.upload_status === "finalized")
    .map((f) => ({
      kind: "saved",
      id: f.id,
      name: f.original_file_name,
      savedFile: f,
    }))

  const staged: StagedPreviewItem[] = stagedFiles
    .filter((f) => !f.isPdf && f.previewUrl)
    .map((f) => ({
      kind: "staged",
      id: f.localId,
      name: f.file.name,
      url: f.previewUrl as string,
      stagedFile: f,
    }))

  return [...saved, ...staged]
}

export function previewIndexForSaved(
  items: PreviewItem[],
  fileId: string,
): number {
  return items.findIndex((item) => item.kind === "saved" && item.id === fileId)
}

export function previewIndexForStaged(
  items: PreviewItem[],
  localId: string,
): number {
  return items.findIndex(
    (item) => item.kind === "staged" && item.id === localId,
  )
}
