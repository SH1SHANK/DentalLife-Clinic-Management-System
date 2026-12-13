import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/shared/lib/utils"

// Adapted from Tremor Badge [v1.0.0] with DentalLife semantic status tokens
const badgeVariants = cva(
  "inline-flex items-center gap-x-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-meta font-medium ring-1 ring-inset w-fit shrink-0 [&>svg]:size-3 [&>svg]:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 transition-[background-color,color,box-shadow] duration-150 overflow-hidden",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)] ring-[var(--color-primary)]/30",
        secondary:
          "bg-gray-50 text-gray-800 ring-gray-500/25 dark:bg-gray-400/10 dark:text-gray-300 dark:ring-gray-400/20",
        destructive:
          "bg-[var(--color-danger-soft)] text-[var(--color-danger-text)] ring-[var(--color-danger)]/25",
        outline:
          "bg-white text-foreground ring-gray-300 dark:bg-transparent dark:ring-gray-700",
        scheduled:
          "bg-[var(--status-scheduled-bg)] text-[var(--status-scheduled-fg)] ring-[var(--status-scheduled-fg)]/20",
        "checked-in":
          "bg-[var(--status-checked-in-bg)] text-[var(--status-checked-in-fg)] ring-[var(--status-checked-in-fg)]/25",
        "in-chair":
          "bg-[var(--status-in-chair-bg)] text-[var(--status-in-chair-fg)] ring-[var(--status-in-chair-fg)]/20",
        completed:
          "bg-[var(--status-completed-bg)] text-[var(--status-completed-fg)] ring-[var(--status-completed-fg)]/25",
        pending:
          "bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)] ring-gray-500/20",
        "follow-up-due":
          "bg-[var(--status-follow-up-due-bg)] text-[var(--status-follow-up-due-fg)] ring-[var(--status-follow-up-due-fg)]/25",
        cancelled:
          "bg-[var(--status-cancelled-bg)] text-[var(--status-cancelled-fg)] ring-[var(--status-cancelled-fg)]/20",
        "no-show":
          "bg-[var(--status-no-show-bg)] text-[var(--status-no-show-fg)] ring-gray-500/20",
        success:
          "bg-[var(--color-success-soft)] text-[var(--color-success-text)] ring-[var(--color-success)]/25",
        warning:
          "bg-[var(--color-warning-soft)] text-[var(--color-warning-text)] ring-[var(--color-warning)]/25",
        danger:
          "bg-[var(--color-danger-soft)] text-[var(--color-danger-text)] ring-[var(--color-danger)]/25",
        neutral:
          "bg-gray-50 text-gray-700 ring-gray-500/25",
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
