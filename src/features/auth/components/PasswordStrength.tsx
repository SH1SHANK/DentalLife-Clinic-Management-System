import { usePasswordStrength } from "@/shared/lib/usePasswordStrength"
import { cn } from "@/shared/lib/utils"

/** Filled-segment colour per level: danger → warning → teal → emerald. */
const LEVEL_CLASS = ["", "bg-danger", "bg-warning", "bg-cat-teal", "bg-success"] as const

export interface PasswordRequirement {
  id: string
  label: string
  satisfied: boolean
  /** Shown with a "(required)" suffix; enforced rules block submission. */
  enforced?: boolean
}

/**
 * Animated password-strength indicator (D3 settle via color crossfade):
 * segmented bar, strength label, one contextual guidance line, and the
 * caller's enforced-requirements checklist with spring-drawn checks.
 *
 * Advisory only — never renders on an untouched (empty) field, never
 * blocks submission, and evaluates everything locally in memory.
 */
export function PasswordStrengthMeter({
  password,
  requirements,
  userInputs,
}: {
  password: string
  requirements?: PasswordRequirement[]
  /** Email/display name penalized as guessable context by the estimator. */
  userInputs?: string[]
}) {
  const strength = usePasswordStrength(password, userInputs)
  if (!password || !strength) return null
  const level = strength.level
  // Level-4 tailored copy lives in the UI layer (estimator stays generic).
  const guidance =
    level === 4
      ? "Excellent strength. Keep this password unique to DentalLife."
      : strength.guidance
  const checks: PasswordRequirement[] = requirements ?? [
    { id: "length", label: "At least 8 characters", satisfied: password.length >= 8, enforced: true },
  ]

  return (
    <div className="space-y-2 pt-1" aria-live="polite">
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1.5" aria-hidden="true">
          {[1, 2, 3, 4].map((segment) => (
            <span
              key={segment}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors duration-300 motion-reduce:transition-none",
                segment <= level ? LEVEL_CLASS[level] : "bg-border-strong/40",
              )}
            />
          ))}
        </div>
        <span className="shrink-0 text-xs font-medium text-text-muted tabular-nums">
          {strength.label}
        </span>
      </div>
      {guidance ? (
        <p className="text-xs leading-relaxed text-text-muted">{guidance}</p>
      ) : null}
      <ul className="space-y-1">
        {checks.map((rule) => (
          <li key={rule.id} className="flex items-center gap-2 text-xs">
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              className={cn(
                "size-3.5 shrink-0 transition-colors duration-300 motion-reduce:transition-none",
                rule.satisfied ? "text-success-text" : "text-text-muted",
              )}
              fill="none"
            >
              <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
              <path
                d="M5.2 8.2l2 2 3.6-4"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength={1}
                style={{
                  strokeDasharray: 1,
                  strokeDashoffset: rule.satisfied ? 0 : 1,
                  transition: "stroke-dashoffset 300ms ease-out",
                }}
              />
            </svg>
            <span className={rule.satisfied ? "text-text" : "text-text-muted"}>
              {rule.label}
              {rule.enforced ? <span className="text-text-muted"> (required)</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
