import * as React from "react"

import { cn } from "@/shared/lib/utils"

/**
 * Determinate progress (Phase 11.2). Extracted from the patient-file upload
 * row so upload/progress UI shares one accessible implementation:
 * role=progressbar with value announcements, transform-based indicator
 * (scaleX, not width — layout-free), reduced-motion safe via global guard.
 */
function Progress({
  className,
  value,
  label,
  ...props
}: React.ComponentProps<"div"> & {
  value: number
  label?: string
}) {
  const clamped = Math.min(100, Math.max(0, value))
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      data-slot="progress"
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-surface-low", className)}
      {...props}
    >
      <div
        data-slot="progress-indicator"
        className="h-full w-full origin-left bg-primary transition-transform duration-200 ease-out"
        style={{ transform: `scaleX(${clamped / 100})` }}
      />
    </div>
  )
}

export { Progress }
