import * as React from "react"
import { Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

interface EmptyStateProps {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex min-h-[180px] flex-col items-center justify-center px-6 py-10 text-center text-[var(--color-text-muted)]",
        className
      )}
    >
      {icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
          {icon}
        </div>
      )}
      <h4 className="font-[var(--font-heading)] text-base font-bold text-[var(--color-text)]">
        {title}
      </h4>
      {description && (
        <p className="mt-1 max-w-sm text-sm text-[var(--color-text-muted)]">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function LoadingState({
  label = "Loading clinic data...",
  className,
}: {
  label?: string
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex min-h-[160px] flex-col items-center justify-center gap-2.5 px-6 py-8 text-sm text-[var(--color-text-muted)]",
        className
      )}
    >
      <Loader2 className="h-6 w-6 animate-spin text-[var(--color-primary)]" />
      <span>{label}</span>
    </div>
  )
}
