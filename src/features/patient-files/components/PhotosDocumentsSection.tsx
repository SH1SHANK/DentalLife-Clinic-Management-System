import * as React from "react"
import {
  AlertCircle,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react"
import { ConfirmDialog } from "@/shared/ui/composites"
import { Button } from "@/shared/ui/primitives/button"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { Field, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select"
import { downscaleImage } from "@/features/clinical-records"
import { getPatientFileUrl } from "@/features/patients"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { cn } from "@/shared/lib/utils"

export type PatientFileCategory =
  "clinical_photo" | "xray" | "document" | "other"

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

export interface StagedPatientFile {
  localId: string
  file: File
  processedBlob?: Blob
  processedExt?: string
  processedMime?: string
  previewUrl: string | null
  isPdf: boolean
  category: PatientFileCategory
  description: string
  visitId: string
  sizeBytes: number
  status: "queued" | "uploading" | "uploaded" | "failed"
  progress: number
  error?: string
}

const MAX_FILE_BYTES = 15 * 1024 * 1024 // 15 MB
const MAX_BATCH_COUNT = 20

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "—"
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function categoryLabel(category: string): string {
  if (category === "xray") return "X-ray"
  if (category === "document") return "PDF document"
  if (category === "other") return "Other file"
  // Legacy profile_photo records remain available as clinical image attachments.
  return "Clinical photo"
}

function isPdfFile(name: string, mime?: string | null): boolean {
  return mime === "application/pdf" || /\.pdf$/i.test(name)
}

interface PhotosDocumentsSectionProps {
  patientId?: string
  isNew: boolean
  visits: Array<{ id: string; visited_at: string }>
  savedFiles: SavedPatientFile[]
  stagedFiles: StagedPatientFile[]
  setStagedFiles: React.Dispatch<React.SetStateAction<StagedPatientFile[]>>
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
  stagedFiles,
  setStagedFiles,
  canDeleteSavedFile,
  onDeleteSavedFile,
  onUploadStagedFiles,
}: PhotosDocumentsSectionProps) {
  const deviceInputRef = React.useRef<HTMLInputElement>(null)
  const cameraInputRef = React.useRef<HTMLInputElement>(null)

  const [dragActive, setDragActive] = React.useState(false)
  const [uploadChoiceOpen, setUploadChoiceOpen] = React.useState(false)
  const [batchErrors, setBatchErrors] = React.useState<string[]>([])
  const [liveAnnouncement, setLiveAnnouncement] = React.useState("")
  const [deleteTarget, setDeleteTarget] =
    React.useState<SavedPatientFile | null>(null)

  const [previewIndex, setPreviewIndex] = React.useState<number | null>(null)
  const [previewZoom, setPreviewZoom] = React.useState(1)
  const [signedPreview, setSignedPreview] = React.useState<{
    path: string
    url: string
  } | null>(null)

  function changePreview(index: number | null) {
    setPreviewIndex(index)
    setPreviewZoom(1)
    setSignedPreview(null)
  }

  const previewableImages = React.useMemo(() => {
    const savedImgs = savedFiles
      .filter((f) => !isPdfFile(f.original_file_name, f.mime_type))
      .map((f) => ({
        kind: "saved" as const,
        id: f.id,
        name: f.original_file_name,
        storagePath: f.storage_path,
        url: f.thumbnailUrl ?? null,
        savedFile: f,
      }))
    const stagedImgs = stagedFiles
      .filter((f) => !f.isPdf && f.previewUrl)
      .map((f) => ({
        kind: "staged" as const,
        id: f.localId,
        name: f.file.name,
        storagePath: null,
        url: f.previewUrl,
        stagedFile: f,
      }))
    return [...savedImgs, ...stagedImgs]
  }, [savedFiles, stagedFiles])

  const activePreviewItem =
    previewIndex !== null ? (previewableImages[previewIndex] ?? null) : null

  const previewPath = activePreviewItem?.storagePath
  React.useEffect(() => {
    if (!previewPath) return
    let active = true
    void getPatientFileUrl(previewPath, 300).then((url) => {
      if (active && url) setSignedPreview({ path: previewPath, url })
    })
    return () => { active = false }
  }, [previewPath])

  const stagedRef = React.useRef(stagedFiles)
  React.useEffect(() => {
    stagedRef.current = stagedFiles
  }, [stagedFiles])
  React.useEffect(() => {
    return () => {
      for (const item of stagedRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
      }
    }
  }, [])

  const processIncomingFiles = async (
    rawFiles: File[],
    imageCategory: PatientFileCategory = "clinical_photo",
  ) => {
    if (rawFiles.length === 0) return
    const errors: string[] = []

    const batch = rawFiles.slice(0, MAX_BATCH_COUNT)
    if (rawFiles.length > MAX_BATCH_COUNT) {
      errors.push(
        `You selected ${rawFiles.length} files. Only the first ${MAX_BATCH_COUNT} files were added.`,
      )
    }

    const prepared: StagedPatientFile[] = []

    for (const file of batch) {
      const pdf = isPdfFile(file.name, file.type)
      if (pdf) {
        if (file.size > MAX_FILE_BYTES) {
          errors.push(
            `${file.name}: File is too large (${formatBytes(file.size)}). Maximum size is 15 MB.`,
          )
          continue
        }
        prepared.push({
          localId: crypto.randomUUID(),
          file,
          processedBlob: file,
          processedExt: "pdf",
          processedMime: "application/pdf",
          previewUrl: null,
          isPdf: true,
          category: "document",
          description: "",
          visitId: "",
          sizeBytes: file.size,
          status: "queued",
          progress: 0,
        })
      } else if (file.type.startsWith("image/")) {
        try {
          const { blob, ext, mimeType } = await downscaleImage(file, 1600, 0.8)
          if (blob.size > MAX_FILE_BYTES) {
            errors.push(
              `${file.name}: File is still over 15 MB after resizing (${formatBytes(blob.size)}).`,
            )
            continue
          }
          const previewUrl = URL.createObjectURL(blob)
          prepared.push({
            localId: crypto.randomUUID(),
            file,
            processedBlob: blob,
            processedExt: ext,
            processedMime: mimeType,
            previewUrl,
            isPdf: false,
            category: imageCategory,
            description: "",
            visitId: "",
            sizeBytes: blob.size,
            status: "queued",
            progress: 0,
          })
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : `Could not process ${file.name}.`
          errors.push(`${file.name}: ${msg}`)
        }
      } else {
        errors.push(`${file.name}: Choose an image or PDF file.`)
      }
    }

    setBatchErrors(errors)

    if (prepared.length > 0) {
      setStagedFiles((prev) => [...prev, ...prepared])
      setLiveAnnouncement(
        `${prepared.length} ${prepared.length === 1 ? "file" : "files"} added.`,
      )
    }
  }

  const handleOpenSavedPdf = async (file: SavedPatientFile) => {
    const signedUrl = await getPatientFileUrl(file.storage_path, 300)
    if (!signedUrl) {
      notifyError(
        `Could not open ${file.original_file_name}. Please try again.`,
      )
      return
    }
    window.open(signedUrl, "_blank", "noopener,noreferrer")
  }

  const handleOpenStagedPdf = (item: StagedPatientFile) => {
    const url = URL.createObjectURL(item.processedBlob ?? item.file)
    window.open(url, "_blank", "noopener,noreferrer")
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  const handleRemoveStaged = (item: StagedPatientFile) => {
    setStagedFiles((prev) => prev.filter((f) => f.localId !== item.localId))
    notifySuccess("File removed.", {
      action: {
        label: "Undo",
        onClick: () => {
          setStagedFiles((prev) => [...prev, item])
        },
      },
    })
  }

  const handleRetryStaged = async (item: StagedPatientFile) => {
    if (!patientId || item.status === "uploading") return
    const res = await onUploadStagedFiles(patientId, [item])
    if (res.succeeded > 0) {
      notifySuccess(`${item.file.name} saved`)
    } else {
      notifyError(
        `Could not upload ${item.file.name}. Check your connection and try again.`,
      )
    }
  }

  const attachmentFiles = savedFiles
  const stagedAttachments = stagedFiles
  const totalCount = attachmentFiles.length + stagedAttachments.length

  return (
    <section
      aria-labelledby="clinical-files-title"
      className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-border bg-surface p-3"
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
          void processIncomingFiles(files, "clinical_photo")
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
          void processIncomingFiles(files, "clinical_photo")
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
          const files = Array.from(e.dataTransfer.files ?? [])
          processIncomingFiles(files)
        }}
        className={cn(
          "max-h-24 min-h-12 overflow-y-auto rounded-md border border-dashed bg-surface",
          dragActive
            ? "border-primary bg-primary/5"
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
            {attachmentFiles.map((file) => {
              const pdf = isPdfFile(file.original_file_name, file.mime_type)
              const imgIdx = previewableImages.findIndex(
                (item) => item.kind === "saved" && item.id === file.id,
              )

              return (
                <div
                  key={file.id}
                  aria-label={`${file.original_file_name}, ${formatBytes(file.file_size)}, Saved`}
                  className="flex items-center gap-2.5 px-2.5 py-2"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (pdf) handleOpenSavedPdf(file)
                      else if (imgIdx >= 0) changePreview(imgIdx)
                    }}
                    aria-label={`Open ${file.original_file_name}`}
                    className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-muted cursor-pointer"
                  >
                    {pdf ? (
                      <FileText
                        className="size-5 text-primary"
                        aria-hidden="true"
                      />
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
                    onClick={() => {
                      if (pdf) handleOpenSavedPdf(file)
                      else if (imgIdx >= 0) changePreview(imgIdx)
                    }}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <p className="truncate text-base font-medium text-foreground">
                      {file.original_file_name}
                    </p>
                    <p className="flex items-center gap-1.5 text-base text-[var(--pf-fg-muted)]">
                      <span>
                        {formatBytes(file.file_size)} ·{" "}
                        {categoryLabel(file.category)}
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
                        Visit:{" "}
                        {(() => {
                          const visit = visits.find(
                            (item) => item.id === file.visit_id,
                          )
                          return visit
                            ? new Intl.DateTimeFormat("en-IN", {
                                dateStyle: "medium",
                              }).format(new Date(visit.visited_at))
                            : "Linked visit"
                        })()}
                      </p>
                    )}
                  </button>

                  {canDeleteSavedFile(file) && (
                    <Button
                      type="button"
                      variant="secondary"
                      aria-label={`Remove ${pdf ? "document" : "photo"} ${file.original_file_name}`}
                      className="h-11 min-h-[44px] shrink-0 gap-1 px-2.5 text-base font-medium text-(--shell-danger)"
                      onClick={() => setDeleteTarget(file)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                      <span>Remove</span>
                    </Button>
                  )}
                </div>
              )
            })}

            {stagedAttachments.map((item) => {
              const imgIdx = previewableImages.findIndex(
                (p) => p.kind === "staged" && p.id === item.localId,
              )
              const statusLabel =
                item.status === "uploading"
                  ? `Uploading ${item.progress}%`
                  : item.status === "failed"
                    ? "Failed"
                    : "Ready"

              return (
                <div
                  key={item.localId}
                  aria-label={`${item.file.name}, ${formatBytes(item.sizeBytes)}, ${statusLabel}`}
                  className="flex flex-col gap-1.5 px-2.5 py-2"
                >
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (item.isPdf) handleOpenStagedPdf(item)
                        else if (imgIdx >= 0) changePreview(imgIdx)
                      }}
                      aria-label={`Open ${item.file.name}`}
                      className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-muted cursor-pointer"
                    >
                      {item.isPdf ? (
                        <FileText
                          className="size-5 text-primary"
                          aria-hidden="true"
                        />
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
                      onClick={() => {
                        if (item.isPdf) handleOpenStagedPdf(item)
                        else if (imgIdx >= 0) changePreview(imgIdx)
                      }}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <p className="truncate text-base font-medium text-foreground">
                        {item.file.name}
                      </p>
                      <p className="text-base text-[var(--pf-fg-muted)]">
                        {formatBytes(item.sizeBytes)} ·{" "}
                        {categoryLabel(item.category)} · {statusLabel}
                      </p>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.status === "failed" && !isNew && patientId && (
                        <Button
                          type="button"
                          variant="primary"
                          className="h-11 min-h-[44px] gap-1 px-2.5 text-base font-semibold"
                          onClick={() => handleRetryStaged(item)}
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
                        onClick={() => handleRemoveStaged(item)}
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
                      {item.error ??
                        "Upload failed. Check your connection and try again."}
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
                          setStagedFiles((prev) =>
                            prev.map((file) =>
                              file.localId === item.localId
                                ? { ...file, description: event.target.value }
                                : file,
                            ),
                          )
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
                            setStagedFiles((prev) =>
                              prev.map((file) =>
                                file.localId === item.localId
                                  ? {
                                      ...file,
                                      visitId: value === "none" ? "" : value,
                                    }
                                  : file,
                              ),
                            )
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
                                {new Intl.DateTimeFormat("en-IN", {
                                  dateStyle: "medium",
                                }).format(new Date(visit.visited_at))}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <Dialog open={uploadChoiceOpen} onOpenChange={setUploadChoiceOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add clinical files</DialogTitle>
            <DialogDescription>
              Take a clinical photo or choose images and documents from this
              device.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button
              type="button"
              variant="secondary"
              className="h-12 min-h-12 justify-start gap-2 px-3 text-base"
              onClick={() => {
                cameraInputRef.current?.click()
                setUploadChoiceOpen(false)
              }}
            >
              <Camera className="size-5" aria-hidden="true" />
              Take a photo
            </Button>
            <Button
              type="button"
              variant="primary"
              className="h-12 min-h-12 justify-start gap-2 px-3 text-base"
              onClick={() => {
                deviceInputRef.current?.click()
                setUploadChoiceOpen(false)
              }}
            >
              <Upload className="size-5" aria-hidden="true" />
              Upload from device
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Large Image Preview Dialog with Zoom & Prev/Next */}
      <Dialog
        open={previewIndex !== null && Boolean(activePreviewItem)}
        onOpenChange={(open) => {
          if (!open) changePreview(null)
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">
              {activePreviewItem?.name ?? "Photo preview"}
            </DialogTitle>
          </DialogHeader>

          {activePreviewItem && (
            <div className="flex flex-col gap-4">
              <div className="flex max-h-[60dvh] items-center justify-center overflow-auto rounded-md border border-border bg-muted p-2">
                <img
                  src={(signedPreview?.path === previewPath ? signedPreview?.url : null) ?? activePreviewItem.url ?? ""}
                  alt={activePreviewItem.name}
                  style={{ transform: `scale(${previewZoom})` }}
                  className="max-h-[55dvh] origin-center object-contain transition-transform duration-150"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-11 min-h-[44px] gap-1.5 px-3 text-base"
                    onClick={() =>
                      setPreviewZoom((z) =>
                        Math.max(0.5, Number((z - 0.25).toFixed(2))),
                      )
                    }
                  >
                    <ZoomOut className="size-4" aria-hidden="true" />
                    <span>Zoom out</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-11 min-h-[44px] gap-1.5 px-3 text-base"
                    onClick={() =>
                      setPreviewZoom((z) =>
                        Math.min(3, Number((z + 0.25).toFixed(2))),
                      )
                    }
                  >
                    <ZoomIn className="size-4" aria-hidden="true" />
                    <span>Zoom in</span>
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={previewIndex === null || previewIndex <= 0}
                    className="h-11 min-h-[44px] gap-1 px-3 text-base"
                    onClick={() =>
                      changePreview(previewIndex === null ? null : previewIndex - 1)
                    }
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                    <span>Previous</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={
                      previewIndex === null ||
                      previewIndex >= previewableImages.length - 1
                    }
                    className="h-11 min-h-[44px] gap-1 px-3 text-base"
                    onClick={() =>
                      changePreview(previewIndex === null ? null : previewIndex + 1)
                    }
                  >
                    <span>Next</span>
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Button>

                  {(activePreviewItem.kind === "staged" || canDeleteSavedFile(activePreviewItem.savedFile)) && (
                    <Button
                      type="button"
                      variant="danger"
                      className="h-11 min-h-[44px] gap-1.5 px-3 text-base"
                      onClick={() => {
                        const target = activePreviewItem
                        changePreview(null)
                        if (target.kind === "saved") {
                          setDeleteTarget(target.savedFile)
                        } else {
                          handleRemoveStaged(target.stagedFile)
                        }
                      }}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                      <span>Remove</span>
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="secondary"
                    className="h-11 min-h-[44px] px-4 text-base"
                    onClick={() => changePreview(null)}
                  >
                    Close
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirm delete for saved files */}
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
          const ok = await onDeleteSavedFile(target)
          if (ok) {
            notifySuccess("Photo removed")
          }
        }}
      />
    </section>
  )
}

export const PhotosDocumentsSection = React.memo(PhotosDocumentsSectionContent)
