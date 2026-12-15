import * as React from "react"
import { AlertCircle } from "lucide-react"
import type { VisitSummary } from "@/features/clinical-records"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { cn } from "@/shared/lib/utils"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { ConfirmDialog } from "@/shared/ui/composites"
import type { StagedFilesController } from "../hooks/useStagedPatientFiles"
import type { SavedPatientFile } from "../model/patient-file"
import {
  buildPreviewItems,
  previewIndexForSaved,
  previewIndexForStaged,
  type PreviewItem,
} from "../model/preview"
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
  const [changingFileId, setChangingFileId] = React.useState<string | null>(null)
  const archiving = deleteTarget?.upload_status === "finalized"
  const retryingDelete = deleteTarget?.upload_status === "deletion_pending"
  const removingIncomplete = deleteTarget?.upload_status === "reserved"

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

  const handleOpenStagedPdf = React.useCallback((item: StagedPatientFile) => {
    const url = URL.createObjectURL(item.processedBlob)
    window.open(url, "_blank", "noopener,noreferrer")
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }, [])

  const handleRemoveStaged = React.useCallback(
    (item: StagedPatientFile) => {
      if (item.status === "uploading") {
        staged.cancel(item.localId)
        return
      }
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
      item.kind === "staged"
        ? item.stagedFile.status !== "uploading"
        : !changingFileId && canDeleteSavedFile(item.savedFile),
    [canDeleteSavedFile, changingFileId],
  )

  const totalCount = savedFiles.length + staged.files.length

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-text-muted">
          Clinical images and documents are optional.
        </p>
        <span className="text-xs font-medium tabular-nums text-text-muted">
          {totalCount} {totalCount === 1 ? "file" : "files"}
        </span>
      </div>

      <div className="sr-only" aria-live="polite">
        {liveAnnouncement}
      </div>

      <input
        ref={deviceInputRef}
        id="clinical-files-device-input"
        type="file"
        accept="image/*,application/pdf"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ""
          setUploadChoiceOpen(false)
          void ingest(files, "clinical_photo")
        }}
      />
      <input
        ref={cameraInputRef}
        id="clinical-files-camera-input"
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ""
          setUploadChoiceOpen(false)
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
          "max-h-64 min-h-20 overflow-y-auto rounded-md border border-dashed bg-surface-low/60 transition-colors",
          dragActive
            ? "border-primary bg-primary-soft/60"
            : "border-border-standard",
        )}
      >
        <button
          type="button"
          onClick={() => setUploadChoiceOpen(true)}
          className="flex min-h-20 w-full cursor-pointer items-center justify-center p-3 text-center text-sm text-text-muted transition-colors hover:bg-hover-subtle focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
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
                busy={changingFileId === file.id}
                previewIndex={previewIndexForSaved(previewableImages, file.id)}
                canRemove={(!changingFileId || changingFileId === file.id) && canDeleteSavedFile(file)}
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
                canRetry={Boolean(patientId)}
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
        onPickDevice={() => {
          // Synchronous in-gesture activation while the dialog stays
          // open; close it when the picker returns focus (dismissed or
          // chosen — input onChange also closes it directly).
          const onFocus = () => {
            setUploadChoiceOpen(false)
            window.removeEventListener("focus", onFocus)
          }
          window.addEventListener("focus", onFocus)
          deviceInputRef.current?.click()
        }}
        onPickCamera={() => {
          const onFocus = () => {
            setUploadChoiceOpen(false)
            window.removeEventListener("focus", onFocus)
          }
          window.addEventListener("focus", onFocus)
          cameraInputRef.current?.click()
        }}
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
        title={archiving ? "Archive this file?" : removingIncomplete ? "Remove incomplete upload?" : retryingDelete ? "Retry permanent deletion?" : "Permanently delete this file?"}
        description={
          <span className="break-words">
            {deleteTarget?.original_file_name}.{" "}
            {archiving
              ? "This hides the file from the active record but keeps its contents."
              : removingIncomplete
                ? "This upload never finished, so there is no saved file to keep. The reserved upload will be discarded."
                : "Only delete if the clinic’s retention requirements have been met. This cannot be undone."}
          </span>
        }
        cancelLabel="Cancel"
        confirmLabel={archiving ? "Archive" : removingIncomplete ? "Remove file" : retryingDelete ? "Retry deletion" : "Delete permanently"}
        tone="danger"
        confirmDisabled={Boolean(changingFileId)}
        onConfirm={async () => {
          if (changingFileId || !deleteTarget || !canDeleteSavedFile(deleteTarget)) return
          setChangingFileId(deleteTarget.id)
          try {
            await onDeleteSavedFile(deleteTarget)
          } finally {
            setChangingFileId(null)
          }
        }}
      />
    </div>
  )
}

export const PhotosDocumentsSection = React.memo(PhotosDocumentsSectionContent)
