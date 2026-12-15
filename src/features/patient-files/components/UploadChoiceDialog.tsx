import * as React from "react"
import { Camera, FolderOpen, Images, Upload } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { reportTelemetryEvent } from "@/shared/lib/telemetry-emit"
import type { FileInputSource } from "../model/staged-file"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"

interface UploadChoiceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Registers the close-on-picker-return focus listener (parent-owned
   *  dialog state). Called synchronously before each picker launch. */
  onLaunch: () => void
  /** Fired with the chosen files + chosen source; parent stages them. */
  onFilesSelected: (files: File[], source: FileInputSource) => void
}

/**
 * Choice between camera, photo gallery, and files.
 *
 * The hidden file inputs live INSIDE this dialog's DOM subtree
 * (sr-only, never display:none) and each source has its own input:
 * camera (`accept="image/*" capture="environment"`), gallery
 * (`accept="image/*"` — no capture, which would force camera-only),
 * and files (`accept="image/*,application/pdf"`). Activation is a
 * synchronous `input.click()` in the click gesture while the dialog
 * stays open. The previous layout — label activation targeting
 * inputs outside the Radix portal — was cancelled by some browsers
 * (notably Safari), presenting as "nothing happens" on tap.
 */
const INPUT_SOURCE_BY_ID: Record<string, FileInputSource> = {
  "clinical-files-camera-input": "camera",
  "clinical-files-gallery-input": "gallery",
  "clinical-files-files-input": "files",
}

export function UploadChoiceDialog({
  open,
  onOpenChange,
  onLaunch,
  onFilesSelected,
}: UploadChoiceDialogProps) {
  const cameraInputRef = React.useRef<HTMLInputElement>(null)
  const galleryInputRef = React.useRef<HTMLInputElement>(null)
  const filesInputRef = React.useRef<HTMLInputElement>(null)

  const pick = (input: HTMLInputElement | null) => {
    onLaunch()
    input?.click()
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    const source = INPUT_SOURCE_BY_ID[e.target.id] ?? "files"
    e.target.value = ""
    if (files.length > 0) {
      reportTelemetryEvent("file_input_source_selected", { input_source: source })
      onFilesSelected(files, source)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add clinical files</DialogTitle>
          <DialogDescription>
            Take a clinical photo or choose images and documents from this
            device. Images (JPEG, PNG, WebP) or PDF, up to 50 MB each.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={cameraInputRef}
          id="clinical-files-camera-input"
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleChange}
        />
        <input
          ref={galleryInputRef}
          id="clinical-files-gallery-input"
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleChange}
        />
        <input
          ref={filesInputRef}
          id="clinical-files-files-input"
          type="file"
          accept="image/*,application/pdf"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleChange}
        />

        <div className="flex flex-col gap-2.5">
          <Button
            type="button"
            variant="primary"
            onClick={() => pick(cameraInputRef.current)}
            className="h-12 min-h-12 w-full justify-start gap-2.5 px-4 text-base whitespace-normal"
          >
            <Camera className="size-5 shrink-0" aria-hidden="true" />
            Take a photo
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => pick(galleryInputRef.current)}
            className="h-12 min-h-12 w-full justify-start gap-2.5 px-4 text-base whitespace-normal"
          >
            <Images className="size-5 shrink-0" aria-hidden="true" />
            Photo gallery
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => pick(filesInputRef.current)}
            className="h-12 min-h-12 w-full justify-start gap-2.5 px-4 text-base whitespace-normal"
          >
            <FolderOpen className="size-5 shrink-0" aria-hidden="true" />
            <span className="flex items-center gap-1.5">
              Files &amp; documents
              <Upload className="size-4 shrink-0" aria-hidden="true" />
            </span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
