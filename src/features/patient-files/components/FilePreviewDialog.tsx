import * as React from "react"
import {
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
import { useSignedFileUrl } from "../hooks/useSignedFileUrl"
import type { PreviewItem } from "../model/preview"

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
  const signedUrl = useSignedFileUrl(activeItem?.storagePath ?? null, 300)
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
          <DialogTitle className="text-xl font-semibold">
            {activeItem?.name ?? "Photo preview"}
          </DialogTitle>
        </DialogHeader>

        {activeItem && (
          <div className="flex flex-col gap-4">
            <div className="flex max-h-[60dvh] items-center justify-center overflow-auto rounded-md border border-border bg-muted p-2">
              <img
                src={signedUrl ?? activeItem.url ?? ""}
                alt={activeItem.name}
                style={{ transform: `scale(${zoom})` }}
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
                    <Trash2 className="size-4" aria-hidden="true" />
                    <span>Remove</span>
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
