// Tremor Badge [v1.0.0]

import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/shared/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center gap-x-1 whitespace-nowrap rounded-sm px-2 py-1 text-xs font-medium ring-1 ring-inset w-fit shrink-0 transition-[background-color,color] duration-[var(--motion-hover)] [&>svg]:size-3 [&>svg]:pointer-events-none",
  {
    variants: {
      variant: {
        default:
          "bg-primary-soft text-primary-hover ring-primary/25",
        secondary:
          "bg-surface-low text-text ring-border-standard/70",
        neutral:
          "bg-surface-low text-text ring-border-standard/70",
        success:
          "bg-success-soft text-success-text ring-success/30",
        warning:
          "bg-warning-soft text-warning-text ring-warning/30",
        destructive:
          "bg-danger-soft text-danger-text ring-danger/25",
        danger:
          "bg-danger-soft text-danger-text ring-danger/25",
        outline:
          "bg-surface text-text ring-border-standard",
        scheduled:
          "bg-primary-soft text-[var(--status-scheduled-fg)] ring-primary/25",
        "checked-in":
          "bg-warning-soft text-[var(--status-checked-in-fg)] ring-warning/30",
        "in-chair":
          "bg-brand-tertiary-soft text-[var(--status-in-chair-fg)] ring-brand-tertiary/25",
        completed:
          "bg-success-soft text-[var(--status-completed-fg)] ring-success/30",
        pending:
          "bg-surface-low text-text-muted ring-border-standard/70",
        "follow-up-due":
          "bg-warning-soft text-[var(--status-follow-up-due-fg)] ring-warning/30",
        cancelled:
          "bg-danger-soft text-[var(--status-cancelled-fg)] ring-danger/25",
        "no-show":
          "bg-surface-low text-[var(--status-no-show-fg)] ring-border-standard/70",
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
