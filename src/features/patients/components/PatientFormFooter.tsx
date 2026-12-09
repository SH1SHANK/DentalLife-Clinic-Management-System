import { Check } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { Spinner } from "@/shared/ui/primitives/spinner"

interface PatientFormFooterProps {
  saving: boolean
  lastSavedText: string | null
  isNew: boolean
  keyboardOffset: number
  onCancel: () => void
}

export function PatientFormFooter({
  saving,
  lastSavedText,
  isNew,
  keyboardOffset,
  onCancel,
}: PatientFormFooterProps) {
  return (
    <div
      style={keyboardOffset > 0 ? { bottom: `${keyboardOffset}px` } : undefined}
      className="sticky bottom-0 z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:px-4 lg:py-3"
    >
      <div className="min-w-0">
        {lastSavedText && (
          <p
            className="flex items-center gap-1.5 text-base font-semibold text-[var(--color-success)]"
            role="status"
          >
            <Check className="size-4" aria-hidden="true" />
            <span>{lastSavedText}</span>
          </p>
        )}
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
          disabled={saving}
          className="h-11 min-h-[44px] gap-2 px-6 text-base font-semibold"
        >
          {saving && <Spinner aria-hidden="true" />}
          <span>
            {saving ? "Saving..." : isNew ? "Save patient" : "Save changes"}
          </span>
        </Button>
      </div>
    </div>
  )
}
