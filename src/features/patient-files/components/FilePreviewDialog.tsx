import * as React from "react"
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { useFilePreview } from "../hooks/useFilePreview"
import type { PreviewItem, SavedPreviewItem } from "../model/preview"

function SavedPreview({ item, zoom }: { item: SavedPreviewItem; zoom: number }) {
  const { url, failed, retry } = useFilePreview(item.id)
  const [invalidImage, setInvalidImage] = React.useState(false)
  if (failed || invalidImage) {
    return (
      <div className="flex flex-wrap items-center justify-center gap-2 p-4">
        <span role="alert">Could not open the file.</span>
        <Button type="button" variant="secondary" onClick={() => {
          setInvalidImage(false)
          void retry()
        }}>Try again</Button>
      </div>
    )
  }
  if (!url) return <p role="status" className="p-4">Opening file…</p>
  if (item.savedFile.mime_type === "application/pdf") {
    return (
      <div className="w-full">
        <iframe src={url} title={item.name} className="h-[45dvh] w-full" referrerPolicy="no-referrer" />
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center px-2 text-primary underline">
          Open PDF in a new tab
        </a>
      </div>
    )
  }
  return (
    <img
      src={url}
      alt={item.name}
      decoding="async"
      onError={() => setInvalidImage(true)}
      style={{ transform: `scale(${zoom})` }}
      className="max-h-[55dvh] origin-center object-contain motion-safe:transition-transform duration-150"
    />
  )
}

// Zoom resets whenever the previewed item changes, without an effect.
function useZoomForKey(key: string) {
  const [state, setState] = React.useState({ key, zoom: 1 })
  const zoom = state.key === key ? state.zoom : 1
  const setZoom = React.useCallback(
    (updater: (zoom: number) => number) => {
      setState((prev) =>
        prev.key === key
          ? { key, zoom: updater(prev.zoom) }
          : { key, zoom: updater(1) },
      )
    },
    [key],
  )
  return { zoom, setZoom }
}

interface FilePreviewDialogProps {
  open: boolean
  items: PreviewItem[]
  index: number | null
  onIndexChange: (index: number | null) => void
  onRemove: (item: PreviewItem) => void
  canRemove: (item: PreviewItem) => boolean
}

export function FilePreviewDialog({
  open,
  items,
  index,
  onIndexChange,
  onRemove,
  canRemove,
}: FilePreviewDialogProps) {
  const activeItem = index !== null ? (items[index] ?? null) : null
  const pdf = activeItem?.kind === "saved" && activeItem.savedFile.mime_type === "application/pdf"
  const { zoom, setZoom } = useZoomForKey(
    activeItem ? `${activeItem.kind}:${activeItem.id}` : "",
  )

  return (
    <Dialog
      open={open && Boolean(activeItem)}
      onOpenChange={(next) => {
        if (!next) onIndexChange(null)
      }}
    >
      <DialogContent mobileSheet className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="break-all text-xl font-semibold">
            {activeItem?.name ?? "File preview"}
          </DialogTitle>
        </DialogHeader>

        {activeItem && (
          <div className="flex flex-col gap-4">
            <div className="flex max-h-[60dvh] items-center justify-center overflow-auto rounded-md border border-border bg-muted p-2">
              {activeItem.kind === "saved" ? (
                <SavedPreview key={activeItem.id} item={activeItem} zoom={zoom} />
              ) : (
                <img
                  src={activeItem.url}
                  alt={activeItem.name}
                  decoding="async"
                  style={{ transform: `scale(${zoom})` }}
                  className="max-h-[55dvh] origin-center object-contain motion-safe:transition-transform duration-150"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2" hidden={pdf}>
                <Button
                  type="button"
                  variant="secondary"
                  className="h-11 min-h-[44px] gap-1.5 px-3 text-base"
                  onClick={() =>
                    setZoom((z) =>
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
                    setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))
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
                  disabled={index === null || index <= 0}
                  className="h-11 min-h-[44px] gap-1 px-3 text-base"
                  onClick={() =>
                    onIndexChange(index === null ? null : index - 1)
                  }
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  <span>Previous</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={index === null || index >= items.length - 1}
                  className="h-11 min-h-[44px] gap-1 px-3 text-base"
                  onClick={() =>
                    onIndexChange(index === null ? null : index + 1)
                  }
                >
                  <span>Next</span>
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>

                {canRemove(activeItem) && (
                  <Button
                    type="button"
                    variant="danger"
                    className="h-11 min-h-[44px] gap-1.5 px-3 text-base"
                    onClick={() => {
                      const target = activeItem
                      onIndexChange(null)
                      onRemove(target)
                    }}
                  >
                    {activeItem.kind === "saved"
                      ? <><Archive className="size-4" aria-hidden="true" />Archive</>
                      : <><Trash2 className="size-4" aria-hidden="true" />Remove</>}
                  </Button>
                )}

                <Button
                  type="button"
                  variant="secondary"
                  className="h-11 min-h-[44px] px-4 text-base"
                  onClick={() => onIndexChange(null)}
                >
                  Close
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
