import { Check } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"

interface PatientFormFooterProps {
  saving: boolean
  dirty: boolean
  lastSavedText: string | null
  isNew: boolean
  keyboardOffset: number
  /** Live validation error count (quiet summary; fields carry details). */
  errorCount?: number
  onReviewErrors?: () => void
  onCancel: () => void
}

export function PatientFormFooter({
  saving,
  dirty,
  lastSavedText,
  isNew,
  keyboardOffset,
  errorCount = 0,
  onReviewErrors,
  onCancel,
}: PatientFormFooterProps) {
  return (
    <div
      style={keyboardOffset > 0 ? { bottom: `${keyboardOffset}px` } : undefined}
      className="sticky bottom-0 z-[var(--z-nav)] shrink-0 border-t border-border bg-surface"
    >
      <div className="mx-auto flex h-16 w-full max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 pb-[env(safe-area-inset-bottom)] sm:px-6">
      <div className="min-w-0" role="status">
        {saving ? (
          <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
            <span>Saving…</span>
          </p>
        ) : errorCount > 0 ? (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-[var(--color-warning-text)]">
            <span
              aria-hidden="true"
              className="size-2 rounded-full bg-[var(--color-warning)]"
            />
            <span>
              {errorCount} field{errorCount === 1 ? "" : "s"} need attention
            </span>
            {onReviewErrors && (
              <button
                type="button"
                onClick={onReviewErrors}
                className="font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Review fields
              </button>
            )}
          </p>
        ) : dirty ? (
          <p className="flex items-center gap-1.5 text-sm font-medium text-[var(--color-warning-text)]">
            <span
              aria-hidden="true"
              className="size-2 rounded-full bg-[var(--color-warning)]"
            />
            <span>Unsaved changes</span>
          </p>
        ) : lastSavedText ? (
          <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--color-success)]">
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
          className="h-10 px-4 text-sm font-semibold"
          onClick={onCancel}
        >
          Cancel
        </Button>

        <Button
          type="submit"
          variant="primary"
          loading={saving}
          className="h-10 gap-2 px-4 text-sm font-semibold"
        >
          <span>{saving ? "Saving..." : isNew ? "Register patient" : "Save changes"}</span>
        </Button>
      </div>
      </div>
    </div>
  )
}
