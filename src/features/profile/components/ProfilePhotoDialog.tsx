import * as React from "react"
import { ImagePlus, Trash2, ZoomIn, ZoomOut } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { cn } from "@/shared/lib/utils"
import { Spinner } from "@/shared/ui/primitives/spinner"

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"])
const MAX_BYTES = 2 * 1024 * 1024
const PREVIEW_SIZE = 256

interface SelectedImage {
  file: File
  url: string
  width: number
  height: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * Profile photo picker with circular crop preview, zoom and drag reposition.
 * Export re-encodes a 512px JPEG through canvas, then the existing upload
 * pipeline (validation, signed upload, confirm, rollback) takes over.
 */
export function ProfilePhotoDialog({
  open,
  onOpenChange,
  hasCurrentPhoto,
  uploading,
  onUpload,
  onRemove,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  hasCurrentPhoto: boolean
  uploading: boolean
  onUpload: (file: File) => Promise<void>
  onRemove: () => Promise<void>
}) {
  const [selected, setSelected] = React.useState<SelectedImage | null>(null)
  const [zoom, setZoom] = React.useState(1)
  const [offset, setOffset] = React.useState({ x: 0, y: 0 })
  const [error, setError] = React.useState<string | null>(null)
  const [dragging, setDragging] = React.useState(false)
  const dragStart = React.useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  const fileInputRef = React.useRef<HTMLInputElement>(null)

  const reset = React.useCallback(() => {
    setSelected((current) => {
      if (current) URL.revokeObjectURL(current.url)
      return null
    })
    setZoom(1)
    setOffset({ x: 0, y: 0 })
    setError(null)
    setDragging(false)
  }, [])

  const handleOpenChange = (next: boolean) => {
    // Close (X / Escape / Cancel) is refused while an upload is in flight;
    // the upload handlers close via onOpenChange directly once settled.
    if (!next && uploading) return
    if (!next) reset()
    onOpenChange(next)
  }

  const acceptFile = React.useCallback(
    (file: File | undefined) => {
      if (!file) return
      if (!ALLOWED_TYPES.has(file.type)) {
        setError("Please choose a JPEG, PNG, or WebP image.")
        return
      }
      if (file.size > MAX_BYTES) {
        setError("Profile photo must be 2 MB or smaller.")
        return
      }
      const url = URL.createObjectURL(file)
      const img = new Image()
      img.onload = () => {
        setSelected((current) => {
          if (current) URL.revokeObjectURL(current.url)
          return { file, url, width: img.naturalWidth, height: img.naturalHeight }
        })
        setZoom(1)
        setOffset({ x: 0, y: 0 })
        setError(null)
      }
      img.onerror = () => {
        URL.revokeObjectURL(url)
        setError("That image could not be read. Try a different photo.")
      }
      img.src = url
    },
    [],
  )

  const baseScale = selected
    ? Math.max(PREVIEW_SIZE / selected.width, PREVIEW_SIZE / selected.height)
    : 1
  const scale = baseScale * zoom
  const maxOffset = selected
    ? {
        x: Math.max(0, (selected.width * scale - PREVIEW_SIZE) / 2),
        y: Math.max(0, (selected.height * scale - PREVIEW_SIZE) / 2),
      }
    : { x: 0, y: 0 }

  const clampOffset = (next: { x: number; y: number }) => ({
    x: clamp(next.x, -maxOffset.x, maxOffset.x),
    y: clamp(next.y, -maxOffset.y, maxOffset.y),
  })

  const handleZoom = (value: number) => {
    setZoom(value)
    const nextScale = baseScale * value
    const limit = selected
      ? {
          x: Math.max(0, (selected.width * nextScale - PREVIEW_SIZE) / 2),
          y: Math.max(0, (selected.height * nextScale - PREVIEW_SIZE) / 2),
        }
      : { x: 0, y: 0 }
    setOffset((current) => ({
      x: clamp(current.x, -limit.x, limit.x),
      y: clamp(current.y, -limit.y, limit.y),
    }))
  }

  const exportCroppedFile = (): Promise<File | null> => {
    if (!selected) return Promise.resolve(null)
    return new Promise((resolve) => {
      const img = new Image()
      img.onload = () => {
        const visibleW = PREVIEW_SIZE / scale
        const visibleH = PREVIEW_SIZE / scale
        const sx = clamp(selected.width / 2 - visibleW / 2 - offset.x / scale, 0, selected.width - visibleW)
        const sy = clamp(selected.height / 2 - visibleH / 2 - offset.y / scale, 0, selected.height - visibleH)
        const canvas = document.createElement("canvas")
        canvas.width = 512
        canvas.height = 512
        const ctx = canvas.getContext("2d")
        if (!ctx) {
          resolve(null)
          return
        }
        ctx.drawImage(img, sx, sy, visibleW, visibleH, 0, 0, 512, 512)
        canvas.toBlob((blob) => {
          resolve(blob ? new File([blob], "profile-photo.jpg", { type: "image/jpeg" }) : null)
        }, "image/jpeg", 0.88)
      }
      img.onerror = () => resolve(null)
      img.src = selected.url
    })
  }

  const handleUpload = async () => {
    const cropped = await exportCroppedFile()
    if (!cropped) {
      setError("Photo could not be prepared. Please try again.")
      return
    }
    try {
      await onUpload(cropped)
      reset()
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload this photo. Please try again.")
    }
  }

  const handleRemove = async () => {
    try {
      await onRemove()
      reset()
      onOpenChange(false)
    } catch {
      setError("Could not remove this photo. Please try again.")
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md" mobileSheet>
        <DialogHeader>
          <DialogTitle>Profile photo</DialogTitle>
          <DialogDescription>
            Upload a square photo. Drag to reposition and use the slider to zoom.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-4">
          {selected ? (
            <>
              <div
                role="img"
                aria-label="Photo preview. Drag to reposition."
                className={cn(
                  "relative size-64 shrink-0 touch-none overflow-hidden rounded-full bg-surface-low ring-1 ring-border select-none",
                  dragging ? "cursor-grabbing" : "cursor-grab",
                )}
                onPointerDown={(event) => {
                  if (uploading) return
                  dragStart.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y }
                  setDragging(true)
                  event.currentTarget.setPointerCapture(event.pointerId)
                }}
                onPointerMove={(event) => {
                  const start = dragStart.current
                  if (!start) return
                  setOffset(
                    clampOffset({
                      x: start.ox + (event.clientX - start.x),
                      y: start.oy + (event.clientY - start.y),
                    }),
                  )
                }}
                onPointerUp={() => {
                  dragStart.current = null
                  setDragging(false)
                }}
                onPointerCancel={() => {
                  dragStart.current = null
                  setDragging(false)
                }}
              >
                <img
                  src={selected.url}
                  alt=""
                  draggable={false}
                  className="absolute top-1/2 left-1/2 max-w-none"
                  style={{
                    width: selected.width * scale,
                    height: selected.height * scale,
                    transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                  }}
                />
              </div>
              <div className="flex w-full items-center gap-3 px-1">
                <ZoomOut aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.01}
                  value={zoom}
                  disabled={uploading}
                  onChange={(event) => handleZoom(Number(event.target.value))}
                  aria-label="Photo zoom"
                  className="min-w-0 flex-1 accent-primary"
                />
                <ZoomIn aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
              </div>
              <p className="text-center text-xs text-text-muted">
                Drag the photo to reposition it inside the frame.
              </p>
            </>
          ) : (
            <label
              htmlFor="profile-photo-input"
              onClick={(event) => {
                // Synchronous in-gesture activation. Plain label
                // forwarding is cancelled by some browsers inside
                // dialogs (focus-trap reacts to the activation click),
                // which presented as "nothing happens" on tap.
                event.preventDefault()
                if (!uploading) fileInputRef.current?.click()
              }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault()
                if (!uploading) acceptFile(event.dataTransfer.files?.[0])
              }}
              className={cn(
                "flex w-full cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-border-strong bg-surface-low/60 px-4 py-8 text-center transition-colors hover:bg-hover-subtle focus-within:outline-none focus-within:ring-2 focus-within:ring-ring",
                uploading && "pointer-events-none opacity-60",
              )}
            >
              <ImagePlus aria-hidden="true" className="size-8 text-text-muted" />
              <span className="text-sm font-medium">Drag a photo here, or choose a file</span>
              <span className="text-xs text-text-muted">JPEG, PNG or WebP · up to 2 MB</span>
            </label>
          )}
          <input
            ref={fileInputRef}
            id="profile-photo-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={uploading}
            onChange={(event) => {
              acceptFile(event.target.files?.[0])
              event.target.value = ""
            }}
          />

          {error && (
            <p role="alert" className="w-full text-center text-sm text-danger">
              {error}
            </p>
          )}
        </div>

        <DialogFooter className="sm:justify-between">
          <div>
            {hasCurrentPhoto && !selected && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-danger hover:text-danger"
                disabled={uploading}
                onClick={() => void handleRemove()}
              >
                <Trash2 aria-hidden="true" />
                Remove photo
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {selected ? "Choose different photo" : "Browse…"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={uploading}
              onClick={() => handleOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!selected || uploading}
              onClick={() => void handleUpload()}
            >
              {uploading ? <Spinner aria-hidden="true" /> : null}
              {uploading ? "Uploading…" : "Use photo"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
