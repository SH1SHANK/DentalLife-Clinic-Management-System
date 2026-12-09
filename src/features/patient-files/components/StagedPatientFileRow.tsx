import { FileText, Image as ImageIcon, RefreshCw, Trash2 } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { Field, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select"
import type { VisitSummary } from "@/features/clinical-records"
import { categoryLabel, formatBytes } from "../model/file-rules"
import { formatVisitDate } from "../model/format"
import type { StagedPatientFile } from "../model/staged-file"

interface StagedPatientFileRowProps {
  item: StagedPatientFile
  visits: VisitSummary[]
  previewIndex: number
  canRetry: boolean
  onOpen: (item: StagedPatientFile) => void
  onPreview: (index: number) => void
  onRetry: (item: StagedPatientFile) => void
  onRemove: (item: StagedPatientFile) => void
  onUpdate: (localId: string, patch: Partial<StagedPatientFile>) => void
}

export function StagedPatientFileRow({
  item,
  visits,
  previewIndex,
  canRetry,
  onOpen,
  onPreview,
  onRetry,
  onRemove,
  onUpdate,
}: StagedPatientFileRowProps) {
  const statusLabel =
    item.status === "uploading"
      ? `Uploading ${item.progress}%`
      : item.status === "failed"
        ? "Failed"
        : "Ready"

  const open = () => {
    if (item.isPdf) onOpen(item)
    else if (previewIndex >= 0) onPreview(previewIndex)
  }

  return (
    <div
      aria-label={`${item.file.name}, ${formatBytes(item.sizeBytes)}, ${statusLabel}`}
      className="flex flex-col gap-1.5 px-2.5 py-2"
    >
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={open}
          aria-label={`Open ${item.file.name}`}
          className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-muted cursor-pointer"
        >
          {item.isPdf ? (
            <FileText className="size-5 text-primary" aria-hidden="true" />
          ) : item.previewUrl ? (
            <img
              src={item.previewUrl}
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
            {item.file.name}
          </p>
          <p className="text-base text-[var(--pf-fg-muted)]">
            {formatBytes(item.sizeBytes)} · {categoryLabel(item.category)} ·{" "}
            {statusLabel}
          </p>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          {item.status === "failed" && canRetry && (
            <Button
              type="button"
              variant="primary"
              className="h-11 min-h-[44px] gap-1 px-2.5 text-base font-semibold"
              onClick={() => onRetry(item)}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              <span>Try again</span>
            </Button>
          )}

          <Button
            type="button"
            variant="secondary"
            disabled={item.status === "uploading"}
            aria-label={`Remove ${item.isPdf ? "document" : "photo"} ${item.file.name}`}
            className="h-11 min-h-[44px] gap-1 px-2.5 text-base font-medium text-(--shell-danger)"
            onClick={() => onRemove(item)}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            <span>Remove</span>
          </Button>
        </div>
      </div>

      {item.status === "uploading" && (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={item.progress}
          className="h-2 w-full overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full bg-primary transition-all"
            style={{ width: `${item.progress}%` }}
          />
        </div>
      )}

      {item.status === "failed" && (
        <p className="pf-error text-destructive" role="alert">
          {item.error ?? "Upload failed. Check your connection and try again."}
        </p>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <Field className="gap-1">
          <FieldLabel
            htmlFor={`file-description-${item.localId}`}
            className="text-sm"
          >
            Description
          </FieldLabel>
          <Input
            id={`file-description-${item.localId}`}
            value={item.description}
            placeholder="e.g. Pre-treatment intraoral view"
            onChange={(event) =>
              onUpdate(item.localId, { description: event.target.value })
            }
            disabled={item.status === "uploading"}
          />
        </Field>
        {visits.length > 0 && (
          <Field className="gap-1">
            <FieldLabel
              htmlFor={`file-visit-${item.localId}`}
              className="text-sm"
            >
              Visit
            </FieldLabel>
            <Select
              value={item.visitId || "none"}
              onValueChange={(value) =>
                onUpdate(item.localId, {
                  visitId: value === "none" ? "" : value,
                })
              }
            >
              <SelectTrigger
                id={`file-visit-${item.localId}`}
                aria-label={`Visit for ${item.file.name}`}
              >
                <SelectValue placeholder="Patient record" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Patient record</SelectItem>
                {visits.map((visit) => (
                  <SelectItem key={visit.id} value={visit.id}>
                    {formatVisitDate(visit.visited_at)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
      </div>
    </div>
  )
}
