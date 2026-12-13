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
  onTakePhoto: () => void
  onChooseFromDevice: () => void
}

export function UploadChoiceDialog({
  open,
  onOpenChange,
  onTakePhoto,
  onChooseFromDevice,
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
            type="button"
            variant="primary"
            className="h-12 min-h-12 w-full justify-start gap-2.5 px-4 text-base whitespace-normal"
            onClick={() => {
              onChooseFromDevice()
              onOpenChange(false)
            }}
          >
            <Upload className="size-5 shrink-0" aria-hidden="true" />
            Upload from device
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="h-12 min-h-12 w-full justify-start gap-2.5 px-4 text-base whitespace-normal"
            onClick={() => {
              onTakePhoto()
              onOpenChange(false)
            }}
          >
            <Camera className="size-5 shrink-0" aria-hidden="true" />
            Take a photo
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
