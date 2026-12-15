import { Camera, Upload } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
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
  /** Synchronously click the hidden file inputs (parent-owned) from the
   *  click gesture; the parent closes this dialog when the native picker
   *  returns focus or a file is chosen. */
  onPickDevice: () => void
  onPickCamera: () => void
}

/**
 * Choice between device files and camera.
 *
 * The pick handlers call `input.click()` synchronously in the click
 * gesture while this dialog stays open. The previous pattern — native
 * `<label htmlFor>` activation of sr-only inputs rendered *outside*
 * the Radix dialog portal — presented as "nothing happens" on some
 * browsers (notably Safari): the activation click targets an element
 * outside the dialog's focus-trapped subtree, Radix treats the
 * resulting focus move as an outside interaction, and the browser
 * cancels the file picker. A direct in-gesture `ref.click()` with the
 * dialog open until the picker returns is reliable everywhere.
 */
export function UploadChoiceDialog({
  open,
  onOpenChange,
  onPickDevice,
  onPickCamera,
}: UploadChoiceDialogProps) {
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
        <div className="flex flex-col gap-2.5">
          <Button
            type="button"
            variant="primary"
            onClick={onPickDevice}
            className="h-12 min-h-12 w-full justify-start gap-2.5 px-4 text-base whitespace-normal"
          >
            <Upload className="size-5 shrink-0" aria-hidden="true" />
            Upload from device
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={onPickCamera}
            className="h-12 min-h-12 w-full justify-start gap-2.5 px-4 text-base whitespace-normal"
          >
            <Camera className="size-5 shrink-0" aria-hidden="true" />
            Take a photo
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
