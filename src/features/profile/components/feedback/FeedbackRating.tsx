import * as React from "react"
import { Annoyed, Frown, Laugh, Meh, Smile } from "lucide-react"
import { useSpringValue } from "@/shared/lib/spring"
import { cn } from "@/shared/lib/utils"

const RATING_ICONS = [Frown, Annoyed, Meh, Smile, Laugh] as const
const DEFAULT_LABELS = ["Terrible", "Poor", "Okay", "Good", "Great"] as const

/** Selected-face colourways, worst → best (cream-to-emerald ramp on tokens). */
const RATING_SELECTED_THEMES = [
  "bg-danger-soft text-danger-text ring-danger",
  "bg-warning-soft text-warning-text ring-warning",
  "bg-primary-soft text-primary-hover ring-primary",
  "bg-cat-teal-soft text-cat-teal ring-cat-teal",
  "bg-success-soft text-success-text ring-success",
] as const

export interface FeedbackRatingProps {
  value: number | null
  onChange: (value: number) => void
  labels?: string[]
}

/**
 * One face in the satisfaction row. Scale rides the shared spring
 * integrator: hover/focus lifts gently, selection pops a little
 * further and settles — and under reduced motion every spring
 * snaps instantly, so the feedback state is never motion-only.
 */
function RatingFace({
  Icon,
  label,
  selected,
  onSelect,
  index,
}: {
  Icon: (typeof RATING_ICONS)[number]
  label: string
  selected: boolean
  onSelect: () => void
  index: number
}) {
  const [scale, setScale] = useSpringValue(1, "pop")
  const [hovered, setHovered] = React.useState(false)

  React.useEffect(() => {
    setScale(selected ? 1.16 : hovered ? 1.07 : 1)
  }, [selected, hovered, setScale])

  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      onClick={onSelect}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      style={{ transform: `scale(${scale})`, animationDelay: `${index * 55}ms` }}
      className={cn(
        "flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 duration-[var(--motion-hover)] ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1",
        selected
          ? cn("ring-2 shadow-sm", RATING_SELECTED_THEMES[index])
          : "text-text-muted hover:bg-hover-subtle hover:text-foreground",
      )}
    >
      <Icon
        aria-hidden="true"
        className="size-6 shrink-0 sm:size-7"
        strokeWidth={selected ? 2.4 : 1.75}
      />
      <span className="sr-only text-xs leading-tight font-medium sm:not-sr-only">{label}</span>
    </button>
  )
}

/**
 * Five-option satisfaction control (faces, 1–5). Natively focusable
 * buttons in a radiogroup; entrance cascades left-to-right and the
 * selected face springs to attention.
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
        return (
          <RatingFace
            key={rating}
            Icon={Icon}
            index={index}
            label={optionLabels[index] ?? DEFAULT_LABELS[index]}
            selected={value === rating}
            onSelect={() => onChange(rating)}
          />
        )
      })}
    </div>
  )
}
