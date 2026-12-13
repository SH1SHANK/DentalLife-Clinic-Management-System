// Tremor Badge [v1.0.0]

import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/shared/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center gap-x-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset w-fit shrink-0 [&>svg]:size-3 [&>svg]:pointer-events-none",
  {
    variants: {
      variant: {
        default:
          "bg-primary-soft text-primary-hover ring-primary/25 dark:bg-blue-400/10 dark:text-blue-400 dark:ring-blue-400/30",
        secondary:
          "bg-surface-low text-text ring-border-standard/70 dark:bg-gray-400/10 dark:text-gray-400 dark:ring-gray-400/20",
        neutral:
          "bg-surface-low text-text ring-border-standard/70 dark:bg-gray-400/10 dark:text-gray-400 dark:ring-gray-400/20",
        success:
          "bg-success-soft text-success-text ring-success/30 dark:bg-emerald-400/10 dark:text-emerald-400 dark:ring-emerald-400/20",
        warning:
          "bg-warning-soft text-warning-text ring-warning/30 dark:bg-yellow-400/10 dark:text-yellow-500 dark:ring-yellow-400/20",
        destructive:
          "bg-danger-soft text-danger-text ring-danger/25 dark:bg-red-400/10 dark:text-red-400 dark:ring-red-400/20",
        danger:
          "bg-danger-soft text-danger-text ring-danger/25 dark:bg-red-400/10 dark:text-red-400 dark:ring-red-400/20",
        outline:
          "bg-surface text-text ring-border-standard dark:bg-gray-950 dark:text-gray-100 dark:ring-gray-700",
        scheduled:
          "bg-primary-soft text-[var(--status-scheduled-fg)] ring-primary/25 dark:bg-blue-400/10 dark:text-blue-400",
        "checked-in":
          "bg-warning-soft text-[var(--status-checked-in-fg)] ring-warning/30 dark:bg-yellow-400/10 dark:text-yellow-500",
        "in-chair":
          "bg-brand-tertiary-soft text-[var(--status-in-chair-fg)] ring-brand-tertiary/25 dark:bg-purple-400/10 dark:text-purple-400",
        completed:
          "bg-success-soft text-[var(--status-completed-fg)] ring-success/30 dark:bg-emerald-400/10 dark:text-emerald-400",
        pending:
          "bg-surface-low text-text-muted ring-border-standard/70 dark:bg-gray-400/10 dark:text-gray-400",
        "follow-up-due":
          "bg-warning-soft text-[var(--status-follow-up-due-fg)] ring-warning/30 dark:bg-yellow-400/10 dark:text-yellow-500",
        cancelled:
          "bg-danger-soft text-[var(--status-cancelled-fg)] ring-danger/25 dark:bg-red-400/10 dark:text-red-400",
        "no-show":
          "bg-surface-low text-[var(--status-no-show-fg)] ring-border-standard/70 dark:bg-gray-400/10 dark:text-gray-400",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
)

function Badge({
  className,
  variant,
  asChild = false,
  dot = false,
  children,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean; dot?: boolean }) {
  const Comp = asChild ? Slot : "span"

  return (
    <Comp
      data-slot="badge"
      tremor-id="tremor-raw"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    >
      {dot && (
        <span
          aria-hidden="true"
          className="size-1.5 rounded-full bg-current shrink-0"
        />
      )}
      {children}
    </Comp>
  )
}

export { Badge, badgeVariants }
