import { Check } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"

interface PatientFormFooterProps {
  saving: boolean
  dirty: boolean
  lastSavedText: string | null
  isNew: boolean
  keyboardOffset: number
  onCancel: () => void
}

export function PatientFormFooter({
  saving,
  dirty,
  lastSavedText,
  isNew,
  keyboardOffset,
  onCancel,
}: PatientFormFooterProps) {
  return (
    <div
      style={keyboardOffset > 0 ? { bottom: `${keyboardOffset}px` } : undefined}
      className="sticky bottom-0 z-[var(--z-nav)] flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-(--shadow-elev-3-up) lg:px-4 lg:py-3"
    >
      <div className="min-w-0" role="status">
        {saving ? (
          <p className="flex items-center gap-1.5 text-base font-medium text-muted-foreground">
            <span>Saving…</span>
          </p>
        ) : dirty ? (
          <p className="flex items-center gap-1.5 text-base font-medium text-[var(--color-warning-text)]">
            <span
              aria-hidden="true"
              className="size-2 rounded-full bg-[var(--color-warning)]"
            />
            <span>Unsaved changes</span>
          </p>
        ) : lastSavedText ? (
          <p className="flex items-center gap-1.5 text-base font-semibold text-[var(--color-success)]">
            <Check className="size-4" aria-hidden="true" />
            <span>{lastSavedText}</span>
          </p>
        ) : null}
      </div>

      <div className="ml-auto flex items-center gap-3">
        <Button
          type="button"
          variant="secondary"
          disabled={saving}
          className="h-11 min-h-[44px] px-5 text-base font-semibold"
          onClick={onCancel}
        >
          Cancel
        </Button>

        <Button
          type="submit"
          variant="primary"
          loading={saving}
          className="h-11 min-h-[44px] gap-2 px-6 text-base font-semibold"
        >
          <span>{saving ? "Saving..." : isNew ? "Save patient" : "Save changes"}</span>
        </Button>
      </div>
    </div>
  )
}
