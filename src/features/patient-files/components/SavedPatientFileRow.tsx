import * as React from "react"
import { Archive, Check, Download, FileText, Image as ImageIcon, Trash2 } from "lucide-react"
import type { VisitSummaryRef } from "../model/patient-file"
import { notifyError } from "@/shared/lib/toast"
import { Button } from "@/shared/ui/primitives/button"
import { formatDateIN } from "@/shared/lib/date"
import { downloadPatientFile } from "../api/patient-files"
import { useFilePreview } from "../hooks/useFilePreview"
import {
  categoryLabel,
  formatBytes,
  formatVisitDate,
  type SavedPatientFile,
} from "../model/patient-file"

function Thumbnail({ fileId }: { fileId: string }) {
  const { url } = useFilePreview(fileId)
  return url
    ? <img src={url} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
    : <ImageIcon className="size-5 text-muted-foreground" aria-hidden="true" />
}

interface SavedPatientFileRowProps {
  file: SavedPatientFile
  visits: VisitSummaryRef[]
  previewIndex: number
  canRemove: boolean
  busy: boolean
  onPreview: (index: number) => void
  onRequestDelete: (file: SavedPatientFile) => void
}

export function SavedPatientFileRow({
  file,
  visits,
  previewIndex,
  canRemove,
  busy,
  onPreview,
  onRequestDelete,
}: SavedPatientFileRowProps) {
  const [downloading, setDownloading] = React.useState(false)
  const [visible, setVisible] = React.useState(false)
  const previewRef = React.useRef<HTMLButtonElement>(null)
  const saved = file.upload_status === "finalized"
  const pending = file.upload_status === "deletion_pending"
  const reserved = file.upload_status === "reserved"
  const pdf = file.mime_type === "application/pdf"
  const visit = file.visit_id ? visits.find((item) => item.id === file.visit_id) : undefined
  const action = saved ? "Archive" : pending ? "Retry deletion" : reserved ? "Remove" : "Delete permanently"

  React.useEffect(() => {
    const button = previewRef.current
    if (!button || pdf || !saved || !window.IntersectionObserver) return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(button)
    return () => observer.disconnect()
  }, [saved, pdf])

  async function download() {
    setDownloading(true)
    try {
      await downloadPatientFile(file)
    } catch {
      notifyError("Could not download the file. Check your connection and try again.")
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2.5 px-2.5 py-2">
      <button
        ref={previewRef}
        type="button"
        disabled={previewIndex < 0 || busy}
        onClick={() => onPreview(previewIndex)}
        aria-label={saved ? `Open ${file.original_file_name}` : undefined}
        className="flex min-h-11 min-w-32 flex-1 items-center gap-2.5 text-left enabled:cursor-pointer"
      >
        <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-muted">
          {pending ? <Trash2 className="size-5 text-muted-foreground" aria-hidden="true" />
            : reserved ? (pdf ? <FileText className="size-5 text-muted-foreground" aria-hidden="true" /> : <ImageIcon className="size-5 text-muted-foreground" aria-hidden="true" />)
            : !saved ? <Archive className="size-5" aria-hidden="true" />
            : pdf ? <FileText className="size-5 text-primary" aria-hidden="true" />
            : visible ? <Thumbnail fileId={file.id} />
            : <ImageIcon className="size-5 text-muted-foreground" aria-hidden="true" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-medium text-foreground" title={file.original_file_name}>{file.original_file_name}</span>
          <span className="flex flex-wrap items-center gap-x-1.5 text-sm text-[var(--pf-fg-muted)]">
            <span>{formatBytes(file.file_size)} · {categoryLabel(file.category)}{file.created_at ? ` · ${formatDateIN(file.created_at)}` : ""}</span>
            {saved ? (
              <span className="inline-flex items-center gap-1 font-medium text-[var(--color-success)]">
                <Check className="size-4" aria-hidden="true" />Saved
              </span>
            ) : reserved ? <span>Uploading…</span>
            : <span>{pending ? "Deletion pending" : "Archived"}{!canRemove && " · Administrator action required"}</span>}
          </span>
          {file.description && <span className="block truncate text-sm text-[var(--pf-fg-muted)]">{file.description}</span>}
          {file.visit_id && (
            <span className="block text-sm text-[var(--pf-fg-muted)]">
              Visit: {visit ? formatVisitDate(visit.visited_at) : "Linked visit"}
            </span>
          )}
        </span>
      </button>
      {saved && (
        <Button
          type="button"
          variant="secondary"
          className="size-10 shrink-0"
          disabled={downloading || busy}
          aria-label={`Download ${file.original_file_name}`}
          title="Download"
          onClick={download}
        >
          <Download className="size-4" aria-hidden="true" />
        </Button>
      )}
      {canRemove && (
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {saved && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-10 text-text-muted hover:text-foreground"
              disabled={busy || downloading}
              aria-label={`Archive ${file.original_file_name}`}
              title="Archive file"
              onClick={() => onRequestDelete(file)}
            >
              <Archive className="size-4" aria-hidden="true" />
            </Button>
          )}
          {!saved && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-10 text-destructive hover:bg-danger-soft hover:text-destructive"
              disabled={busy || downloading}
              aria-label={`${action} ${file.original_file_name}`}
              title={action === "Retry deletion" ? "Retry deletion" : "Delete permanently"}
              onClick={() => onRequestDelete(file)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          )}
        </span>
      )}
      {downloading && <span className="text-sm" role="status">Downloading…</span>}
    </div>
  )
}
