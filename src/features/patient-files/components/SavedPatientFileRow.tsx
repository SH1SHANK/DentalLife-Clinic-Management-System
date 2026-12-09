import { Check, FileText, Image as ImageIcon, Trash2 } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import type { VisitSummary } from "@/features/clinical-records"
import { categoryLabel, formatBytes } from "../model/file-rules"
import { formatVisitDate } from "../model/format"
import type { SavedPatientFile } from "../model/saved-file"

interface SavedPatientFileRowProps {
  file: SavedPatientFile
  visits: VisitSummary[]
  pdf: boolean
  previewIndex: number
  canRemove: boolean
  onOpen: (file: SavedPatientFile) => void
  onPreview: (index: number) => void
  onRequestDelete: (file: SavedPatientFile) => void
}

export function SavedPatientFileRow({
  file,
  visits,
  pdf,
  previewIndex,
  canRemove,
  onOpen,
  onPreview,
  onRequestDelete,
}: SavedPatientFileRowProps) {
  const open = () => {
    if (pdf) onOpen(file)
    else if (previewIndex >= 0) onPreview(previewIndex)
  }
  const visit = file.visit_id
    ? visits.find((item) => item.id === file.visit_id)
    : undefined

  return (
    <div
      aria-label={`${file.original_file_name}, ${formatBytes(file.file_size)}, Saved`}
      className="flex items-center gap-2.5 px-2.5 py-2"
    >
      <button
        type="button"
        onClick={open}
        aria-label={`Open ${file.original_file_name}`}
        className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-muted cursor-pointer"
      >
        {pdf ? (
          <FileText className="size-5 text-primary" aria-hidden="true" />
        ) : file.thumbnailUrl ? (
          <img
            src={file.thumbnailUrl}
            alt=""
            className="size-full object-cover"
          />
        ) : (
          <ImageIcon
            className="size-5 text-[var(--pf-fg-muted)]"
            aria-hidden="true"
          />
        )}
      </button>

      <button
        type="button"
        onClick={open}
        className="min-w-0 flex-1 text-left cursor-pointer"
      >
        <p className="truncate text-base font-medium text-foreground">
          {file.original_file_name}
        </p>
        <p className="flex items-center gap-1.5 text-base text-[var(--pf-fg-muted)]">
          <span>
            {formatBytes(file.file_size)} · {categoryLabel(file.category)}
          </span>
          <span>•</span>
          <span className="inline-flex items-center gap-1 font-medium text-[var(--color-success)]">
            <Check className="size-4" aria-hidden="true" />
            Saved
          </span>
        </p>
        {file.description && (
          <p className="truncate text-sm text-[var(--pf-fg-muted)]">
            {file.description}
          </p>
        )}
        {file.visit_id && (
          <p className="text-sm text-[var(--pf-fg-muted)]">
            Visit: {visit ? formatVisitDate(visit.visited_at) : "Linked visit"}
          </p>
        )}
      </button>

      {canRemove && (
        <Button
          type="button"
          variant="secondary"
          aria-label={`Remove ${pdf ? "document" : "photo"} ${file.original_file_name}`}
          className="h-11 min-h-[44px] shrink-0 gap-1 px-2.5 text-base font-medium text-(--shell-danger)"
          onClick={() => onRequestDelete(file)}
        >
          <Trash2 className="size-4" aria-hidden="true" />
          <span>Remove</span>
        </Button>
      )}
    </div>
  )
}
