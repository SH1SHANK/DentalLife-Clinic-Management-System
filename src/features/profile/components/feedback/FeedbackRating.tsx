import { Annoyed, Frown, Laugh, Meh, Smile } from "lucide-react"
import { cn } from "@/shared/lib/utils"

const RATING_ICONS = [Frown, Annoyed, Meh, Smile, Laugh] as const
const DEFAULT_LABELS = ["Terrible", "Poor", "Okay", "Good", "Great"] as const

export interface FeedbackRatingProps {
  value: number | null
  onChange: (value: number) => void
  labels?: string[]
}

/**
 * Five-option satisfaction control (faces, 1–5). Natively focusable
 * buttons in a radiogroup; selection is the primary-soft treatment from
 * the design tokens, with a gentle scale that only runs for users who
 * allow motion.
 */
export function FeedbackRating({ value, onChange, labels }: FeedbackRatingProps) {
  const optionLabels = labels ?? [...DEFAULT_LABELS]

  return (
    <div
      role="radiogroup"
      aria-label="Your overall satisfaction"
      className="grid grid-cols-5 gap-1 sm:gap-2"
    >
      {RATING_ICONS.map((Icon, index) => {
        const rating = index + 1
        const label = optionLabels[index] ?? DEFAULT_LABELS[index]
        const selected = value === rating
        return (
          <button
            key={rating}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={label}
            onClick={() => onChange(rating)}
            className={cn(
              "flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 transition-[background-color,color,box-shadow,transform] duration-[var(--motion-hover)] ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected
                ? "bg-primary-soft text-primary-hover ring-2 ring-primary motion-safe:scale-105"
                : "text-text-muted hover:bg-hover-subtle hover:text-foreground motion-safe:hover:scale-105",
            )}
          >
            <Icon aria-hidden="true" className="size-6 shrink-0 sm:size-7" strokeWidth={selected ? 2.25 : 1.75} />
            <span className="sr-only text-xs leading-tight font-medium sm:not-sr-only">{label}</span>
          </button>
        )
      })}
    </div>
  )
}
