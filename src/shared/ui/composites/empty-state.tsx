import type { ReactNode } from "react"
import { cn } from "@/shared/lib/utils"

/**
 * Purpose-built empty state (Experience Polish). One consistent shape —
 * contextual icon, clear title, short description, optional actions and
 * tip — in two sizes: "compact" for in-page sections (dashed surface)
 * and "full" for whole-view empties (centered, roomier). Callers own the
 * permission gating of actions: only pass actions the viewer may use.
 * Never use for loading or error states (see LoadingState / ErrorState).
 */
export function EmptyState({
  icon,
  title,
  description,
  hint,
  action,
  secondaryAction,
  tip,
  variant = "compact",
  className,
}: {
  icon?: ReactNode
  title: string
  description?: string
  /** Back-compat alias for description (earlier local implementations). */
  hint?: string
  action?: ReactNode
  secondaryAction?: ReactNode
  tip?: string
  variant?: "compact" | "full"
  className?: string
}) {
  const body = description ?? hint
  return (
    <div
      className={cn(
        "flex animate-in flex-col items-center text-center fade-in duration-300 motion-reduce:animate-none",
        variant === "full"
          ? "min-h-64 justify-center px-4 py-10"
          : "rounded-lg border border-dashed border-border-strong/70 px-4 py-5",
        className,
      )}
    >
      {icon ? <span className="text-outline [&_svg]:size-6">{icon}</span> : null}
      <p className={cn("font-medium", variant === "full" ? "mt-3 text-base" : "text-sm")}>{title}</p>
      {body ? (
        <p className={cn("max-w-sm text-text-muted", variant === "full" ? "mt-1 text-sm leading-relaxed" : "mt-0.5 text-sm")}>
          {body}
        </p>
      ) : null}
      {action || secondaryAction ? (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          {action}
          {secondaryAction}
        </div>
      ) : null}
      {tip ? <p className="mt-2 text-xs text-text-muted">{tip}</p> : null}
    </div>
  )
}
