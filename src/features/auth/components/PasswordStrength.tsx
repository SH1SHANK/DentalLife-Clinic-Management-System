import { passwordStrength } from "@/shared/lib/password-strength"
import { cn } from "@/shared/lib/utils"

const LEVEL_CLASS = ["bg-border-strong", "bg-danger", "bg-warning", "bg-primary", "bg-success"] as const

/**
 * Advisory password-strength meter (Pass II, D3 pattern 19): segmented
 * bar + rule checklist with drawn SVG checks. Visual guidance only —
 * the enforced policy (>= 8 chars + match) lives in the form schemas.
 */
export function PasswordStrengthMeter({ password }: { password: string }) {
  if (!password) return null
  const strength = passwordStrength(password)

  return (
    <div className="space-y-2 pt-1" aria-live="polite">
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1.5" aria-hidden="true">
          {[1, 2, 3, 4].map((segment) => (
            <span
              key={segment}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors duration-300 motion-reduce:transition-none",
                segment <= strength.level ? LEVEL_CLASS[strength.level] : "bg-border-strong/40",
              )}
            />
          ))}
        </div>
        <span className="shrink-0 text-xs font-medium text-text-muted tabular-nums">
          {strength.label}
        </span>
      </div>
      <ul className="space-y-1">
        {strength.rules.map((rule) => (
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
