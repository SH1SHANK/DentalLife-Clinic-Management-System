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
              onTakePhoto()
              onOpenChange(false)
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
              onChooseFromDevice()
              onOpenChange(false)
            }}
          >
            <Upload className="size-5" aria-hidden="true" />
            Upload from device
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
