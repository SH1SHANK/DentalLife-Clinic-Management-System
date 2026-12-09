import * as React from "react"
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
import type { FieldConflict } from "../hooks/useConflictResolution"

interface ConflictResolutionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  conflicts: FieldConflict[]
  onResolve: (field: keyof import("../model/patient-form").PatientFormValues, value: string) => void
  onResolveAll: (strategy: "keep_local" | "keep_current") => void
  onConfirm: () => void
  onCancel: () => void
}

export function ConflictResolutionDialog({
  open,
  onOpenChange,
  conflicts,
  onResolve,
  onResolveAll,
  onConfirm,
  onCancel,
}: ConflictResolutionDialogProps) {
  const [resolvedFields, setResolvedFields] = React.useState<Set<string>>(
    new Set(),
  )

  const allResolved = conflicts.every((c) => resolvedFields.has(c.field))

  const handleResolve = (
    field: keyof import("../model/patient-form").PatientFormValues,
    value: string,
  ) => {
    onResolve(field, value)
    setResolvedFields((prev) => new Set(prev).add(field))
  }

  const handleResolveAll = (strategy: "keep_local" | "keep_current") => {
    onResolveAll(strategy)
    setResolvedFields(new Set(conflicts.map((c) => c.field)))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="size-5 text-warning" />
            Resolve Conflicting Changes
          </DialogTitle>
          <DialogDescription>
            Another user saved changes to this patient while you were editing.
            Review the conflicts below and choose which values to keep.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleResolveAll("keep_local")}
            >
              Keep all my changes
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleResolveAll("keep_current")}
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
                    variant={
                      resolvedFields.has(conflict.field) ? "default" : "outline"
                    }
                    size="sm"
                    onClick={() => handleResolve(conflict.field, conflict.local)}
                  >
                    Keep mine
                  </Button>
                  <Button
                    type="button"
                    variant={
                      resolvedFields.has(conflict.field) ? "default" : "outline"
                    }
                    size="sm"
                    onClick={() =>
                      handleResolve(conflict.field, conflict.current)
                    }
                  >
                    Keep theirs
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={onConfirm}
            disabled={!allResolved}
          >
            {allResolved ? "Save with resolved changes" : "Resolve all conflicts first"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
