import type { ReactNode } from "react"
import { AlertTriangle } from "lucide-react"
import { cn } from "@/shared/lib/utils"

/**
 * Consistent error surface (Phase 11.8 §12): "page" for full-view failures,
 * "inline" for feature-level failures that keep the surrounding app usable.
 * Persistent errors stay visible near the affected operation with an
 * explicit recovery action — never a toast-only failure.
 */
export function ErrorState({
  title,
  description,
  actions,
  variant = "page",
  className,
  icon,
}: {
  title: string
  description?: string
  actions?: ReactNode
  variant?: "page" | "inline"
  className?: string
  icon?: ReactNode
}) {
  if (variant === "inline") {
    return (
      <div
        role="alert"
        className={cn(
          "flex flex-wrap items-center gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm",
          className,
        )}
      >
        <AlertTriangle aria-hidden="true" className="size-4 shrink-0 text-destructive" />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-foreground">{title}</p>
          {description ? (
            <p className="text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {actions}
      </div>
    )
  }

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={cn("flex w-full items-center justify-center bg-background p-6", className)}
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-7 text-center shadow-elev-2 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)]">
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-gradient-to-br from-destructive/15 to-warning-soft text-destructive ring-1 ring-destructive/20 motion-safe:animate-pulse motion-reduce:animate-none">
          {icon ?? <AlertTriangle className="size-5" aria-hidden="true" />}
        </div>
        <h1 className="font-heading text-lg font-semibold text-foreground">{title}</h1>
        {description ? (
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
        ) : null}
        {actions ? <div className="mt-5">{actions}</div> : null}
      </div>
    </div>
  )
}
