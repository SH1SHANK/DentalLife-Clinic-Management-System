import * as React from "react"
import { AlertCircle } from "lucide-react"
import type { VisitSummary } from "@/features/clinical-records"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { cn } from "@/shared/lib/utils"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { ConfirmDialog } from "@/shared/ui/composites"
import { getPatientFileUrl } from "../api/patient-files"
import type { StagedFilesController } from "../hooks/useStagedPatientFiles"
import { isPdfFile } from "../model/file-rules"
import {
  buildPreviewItems,
  previewIndexForSaved,
  previewIndexForStaged,
  type PreviewItem,
} from "../model/preview"
import type { SavedPatientFile } from "../model/saved-file"
import {
  prepareStagedFiles,
  revokeStagedPreview,
  type StagedPatientFile,
} from "../model/staged-file"
import { FilePreviewDialog } from "./FilePreviewDialog"
import { SavedPatientFileRow } from "./SavedPatientFileRow"
import { StagedPatientFileRow } from "./StagedPatientFileRow"
import { UploadChoiceDialog } from "./UploadChoiceDialog"

interface PhotosDocumentsSectionProps {
  patientId?: string
  isNew: boolean
  visits: VisitSummary[]
  savedFiles: SavedPatientFile[]
  staged: StagedFilesController
  canDeleteSavedFile: (file: SavedPatientFile) => boolean
  onDeleteSavedFile: (file: SavedPatientFile) => Promise<boolean>
  onUploadStagedFiles: (
    targetPatientId: string,
    items: StagedPatientFile[],
  ) => Promise<{ succeeded: number; failed: number }>
}

function PhotosDocumentsSectionContent({
  patientId,
  isNew,
  visits,
  savedFiles,
  staged,
  canDeleteSavedFile,
  onDeleteSavedFile,
  onUploadStagedFiles,
}: PhotosDocumentsSectionProps) {
  const deviceInputRef = React.useRef<HTMLInputElement>(null)
  const cameraInputRef = React.useRef<HTMLInputElement>(null)
  const mountedRef = React.useRef(true)

  React.useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const [dragActive, setDragActive] = React.useState(false)
  const [uploadChoiceOpen, setUploadChoiceOpen] = React.useState(false)
  const [batchErrors, setBatchErrors] = React.useState<string[]>([])
  const [liveAnnouncement, setLiveAnnouncement] = React.useState("")
  const [deleteTarget, setDeleteTarget] =
    React.useState<SavedPatientFile | null>(null)
  const [previewIndex, setPreviewIndex] = React.useState<number | null>(null)

  const previewableImages = React.useMemo(
    () => buildPreviewItems(savedFiles, staged.files),
    [savedFiles, staged.files],
  )

  const ingest = React.useCallback(
    async (rawFiles: File[], imageCategory?: "clinical_photo") => {
      if (rawFiles.length === 0) return
      const { prepared, errors } = await prepareStagedFiles(
        rawFiles,
        imageCategory,
      )
      if (!mountedRef.current) {
        for (const item of prepared) revokeStagedPreview(item)
        return
      }
      setBatchErrors(errors)
      if (prepared.length > 0) {
        staged.add(prepared)
        setLiveAnnouncement(
          `${prepared.length} ${prepared.length === 1 ? "file" : "files"} added.`,
        )
      }
    },
    [staged],
  )

  const handleOpenSavedPdf = React.useCallback(async (file: SavedPatientFile) => {
    const signedUrl = await getPatientFileUrl(file.storage_path, 300)
    if (!signedUrl) {
      notifyError(`Could not open ${file.original_file_name}. Please try again.`)
      return
    }
    window.open(signedUrl, "_blank", "noopener,noreferrer")
  }, [])

  const handleOpenStagedPdf = React.useCallback((item: StagedPatientFile) => {
    const url = URL.createObjectURL(item.processedBlob)
    window.open(url, "_blank", "noopener,noreferrer")
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }, [])

  const handleRemoveStaged = React.useCallback(
    (item: StagedPatientFile) => {
      staged.remove(item)
      notifySuccess("File removed.", {
        action: { label: "Undo", onClick: () => staged.restore(item) },
      })
    },
    [staged],
  )

  const handleRetryStaged = React.useCallback(
    async (item: StagedPatientFile) => {
      if (!patientId || item.status === "uploading") return
      const res = await onUploadStagedFiles(patientId, [item])
      if (res.succeeded > 0) {
        notifySuccess(`${item.file.name} saved`)
      } else {
        notifyError(
          `Could not upload ${item.file.name}. Check your connection and try again.`,
        )
      }
    },
    [onUploadStagedFiles, patientId],
  )

  const handlePreviewRemove = React.useCallback(
    (item: PreviewItem) => {
      if (item.kind === "saved") setDeleteTarget(item.savedFile)
      else handleRemoveStaged(item.stagedFile)
    },
    [handleRemoveStaged],
  )

  const canRemovePreview = React.useCallback(
    (item: PreviewItem) =>
      item.kind === "staged" || canDeleteSavedFile(item.savedFile),
    [canDeleteSavedFile],
  )

  const totalCount = savedFiles.length + staged.files.length

  return (
    <section
      id="pf-files"
      aria-labelledby="clinical-files-title"
      className="flex min-w-0 scroll-mt-24 flex-col gap-1.5 rounded-lg border border-border bg-surface p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="clinical-files-title" className="pf-section-label">
          Clinical files / photos
        </h2>
        <span className="text-base font-medium text-[var(--pf-fg-muted)] tabular-nums">
          {totalCount} files
        </span>
      </div>

      <div className="sr-only" aria-live="polite">
        {liveAnnouncement}
      </div>

      <input
        ref={deviceInputRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ""
          void ingest(files, "clinical_photo")
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ""
          void ingest(files, "clinical_photo")
        }}
      />

      {batchErrors.length > 0 && (
        <Alert variant="destructive" className="py-2">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertDescription className="text-base">
            <ul className="list-disc pl-4 space-y-0.5">
              {batchErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <p className="text-base text-[var(--pf-fg-muted)]">
        Clinical images and documents are optional.
      </p>
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDragActive(true)
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragActive(false)
          void ingest(Array.from(e.dataTransfer.files ?? []))
        }}
        className={cn(
          "max-h-24 min-h-12 overflow-y-auto rounded-md border border-dashed bg-surface transition-[border-color,background-color,box-shadow] duration-[var(--motion-hover)] ease-[var(--ease-out)]",
          dragActive
            ? "border-primary bg-primary/5 shadow-(--shadow-elev-1)"
            : "border-[var(--pf-border)]",
        )}
      >
        <button
          type="button"
          onClick={() => setUploadChoiceOpen(true)}
          className="flex min-h-12 w-full cursor-pointer items-center justify-center p-2 text-center text-base text-[var(--pf-fg-muted)] hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
        >
          {dragActive
            ? "Drop files to add them"
            : "Drop files here, or click to add clinical files."}
        </button>
        {totalCount > 0 && (
          <div className="divide-y divide-border">
            {savedFiles.map((file) => (
              <SavedPatientFileRow
                key={file.id}
                file={file}
                visits={visits}
                pdf={isPdfFile(file.original_file_name, file.mime_type)}
                previewIndex={previewIndexForSaved(previewableImages, file.id)}
                canRemove={canDeleteSavedFile(file)}
                onOpen={handleOpenSavedPdf}
                onPreview={setPreviewIndex}
                onRequestDelete={setDeleteTarget}
              />
            ))}

            {staged.files.map((item) => (
              <StagedPatientFileRow
                key={item.localId}
                item={item}
                visits={visits}
                previewIndex={previewIndexForStaged(
                  previewableImages,
                  item.localId,
                )}
                canRetry={!isNew && Boolean(patientId)}
                onOpen={handleOpenStagedPdf}
                onPreview={setPreviewIndex}
                onRetry={handleRetryStaged}
                onRemove={handleRemoveStaged}
                onUpdate={staged.update}
              />
            ))}
          </div>
        )}
      </div>

      <UploadChoiceDialog
        open={uploadChoiceOpen}
        onOpenChange={setUploadChoiceOpen}
        onTakePhoto={() => cameraInputRef.current?.click()}
        onChooseFromDevice={() => deviceInputRef.current?.click()}
      />

      <FilePreviewDialog
        open={previewIndex !== null}
        items={previewableImages}
        index={previewIndex}
        onIndexChange={setPreviewIndex}
        onRemove={handlePreviewRemove}
        canRemove={canRemovePreview}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget && canDeleteSavedFile(deleteTarget))}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        title="Remove this photo?"
        description="Remove this photo? This cannot be undone."
        cancelLabel="Keep it"
        confirmLabel="Remove"
        tone="danger"
        onConfirm={async () => {
          if (!deleteTarget || !canDeleteSavedFile(deleteTarget)) return
          const target = deleteTarget
          setDeleteTarget(null)
          await onDeleteSavedFile(target)
        }}
      />
    </section>
  )
}

export const PhotosDocumentsSection = React.memo(PhotosDocumentsSectionContent)
