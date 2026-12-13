import { AlertTriangle } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { Button } from "@/shared/ui/primitives/button"
import type { ConflictResolution, FieldConflict } from "../hooks/useConflictResolution"

interface ConflictResolutionDialogProps {
  open: boolean
  conflicts: FieldConflict[]
  resolutions: ConflictResolution["resolutions"]
  onResolve: ConflictResolution["resolve"]
  onResolveAll: ConflictResolution["resolveAll"]
  onConfirm: () => void
  onCancel: () => void
}

export function ConflictResolutionDialog({
  open,
  conflicts,
  resolutions,
  onResolve,
  onResolveAll,
  onConfirm,
  onCancel,
}: ConflictResolutionDialogProps) {
  const allResolved = conflicts.every((c) => resolutions[c.field] !== undefined)

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel() }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="size-5 text-warning" />
            {conflicts.length ? "Resolve conflicting changes" : "Review changes"}
          </DialogTitle>
          <DialogDescription>
            Another staff member updated this patient.{" "}
            {conflicts.length
              ? "Choose which values to keep. Other changes will be combined."
              : "Your edits don’t overlap. Save to combine both sets of changes."}
          </DialogDescription>
        </DialogHeader>

        {conflicts.length > 0 && <div className="space-y-4 py-4">
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onResolveAll("keep_local")}
            >
              Keep all my changes
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onResolveAll("keep_current")}
            >
              Keep all their changes
            </Button>
          </div>

          <div className="space-y-3">
            {conflicts.map((conflict) => (
              <div
                key={conflict.field}
                className="rounded-lg border border-border bg-muted/30 p-3"
              >
                <div className="mb-2 font-medium text-sm">
                  {conflict.label}
                </div>
                <div className="grid gap-2">
                  <div className="grid grid-cols-[auto_1fr] gap-2 text-sm">
                    <span className="font-medium text-muted-foreground">
                      Original:
                    </span>
                    <span className="text-muted-foreground">
                      {conflict.original || "(empty)"}
                    </span>
                  </div>
                  <div className="grid grid-cols-[auto_1fr] gap-2 text-sm">
                    <span className="font-medium text-blue-700 dark:text-blue-400">
                      Theirs:
                    </span>
                    <span>{conflict.current || "(empty)"}</span>
                  </div>
                  <div className="grid grid-cols-[auto_1fr] gap-2 text-sm">
                    <span className="font-medium text-green-700 dark:text-green-400">
                      Yours:
                    </span>
                    <span>{conflict.local || "(empty)"}</span>
                  </div>
                </div>
                <div className="mt-3 flex gap-2">
                  <Button
                    type="button"
                    variant={resolutions[conflict.field] === conflict.local ? "default" : "outline"}
                    aria-pressed={resolutions[conflict.field] === conflict.local}
                    size="sm"
                    onClick={() => onResolve(conflict.field, conflict.local)}
                  >
                    Keep mine
                  </Button>
                  <Button
                    type="button"
                    variant={resolutions[conflict.field] === conflict.current ? "default" : "outline"}
                    aria-pressed={resolutions[conflict.field] === conflict.current}
                    size="sm"
                    onClick={() => onResolve(conflict.field, conflict.current)}
                  >
                    Keep theirs
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={onConfirm}
            disabled={!allResolved}
          >
            {allResolved ? "Save changes" : "Resolve all conflicts first"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
