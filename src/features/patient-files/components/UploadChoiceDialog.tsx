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
  /** DOM ids of the (sr-only) file inputs owned by the parent section. */
  deviceInputId: string
  cameraInputId: string
  /** Fired when a label is activated; parent closes the dialog when the
   *  native picker returns (change / cancel / window focus). */
  onLaunch: () => void
}

/**
 * Choice between device files and camera. The actions are native
 * `<label htmlFor>` activations of the hidden file inputs — programmatic
 * `input.click()` from inside a closing Radix dialog is cancelled by some
 * browsers (notably Safari), which presented as "nothing happens".
 */
export function UploadChoiceDialog({
  open,
  onOpenChange,
  deviceInputId,
  cameraInputId,
  onLaunch,
}: UploadChoiceDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add clinical files</DialogTitle>
          <DialogDescription>
            Take a clinical photo or choose images and documents from this
            device. Images (JPEG, PNG, WebP) or PDF, up to 15 MB each.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2.5">
          <Button
            asChild
            variant="primary"
            className="h-12 min-h-12 w-full justify-start gap-2.5 px-4 text-base whitespace-normal"
          >
            <label htmlFor={deviceInputId} onClick={onLaunch} className="cursor-pointer">
              <Upload className="size-5 shrink-0" aria-hidden="true" />
              Upload from device
            </label>
          </Button>
          <Button
            asChild
            variant="secondary"
            className="h-12 min-h-12 w-full justify-start gap-2.5 px-4 text-base whitespace-normal"
          >
            <label htmlFor={cameraInputId} onClick={onLaunch} className="cursor-pointer">
              <Camera className="size-5 shrink-0" aria-hidden="true" />
              Take a photo
            </label>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
