import * as React from "react"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <div className="relative">
    <select
      ref={ref}
      className={cn(
        "flex min-h-[40px] w-full appearance-none rounded-[var(--radius-md)] border border-[var(--color-outline-light)] bg-[var(--color-surface)] px-3 py-2 pr-9 text-sm text-[var(--color-text)] transition-colors hover:border-[var(--color-input-border-hover)] focus-visible:border-[var(--color-primary)] focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)] disabled:cursor-not-allowed disabled:opacity-55",
        className
      )}
      {...props}
    >
      {children}
    </select>
    <ChevronDown
      className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-muted)]"
      aria-hidden="true"
    />
  </div>
))
Select.displayName = "Select"
