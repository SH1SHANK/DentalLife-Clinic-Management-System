import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/shared/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center justify-center rounded-sm border px-2 py-0.5 text-xs font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none focus-visible:border-ring focus-visible:ring-ring/40 focus-visible:ring-2 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive transition-[color,box-shadow] overflow-hidden",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground [a&]:hover:bg-primary/90",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90",
        destructive:
          "border-transparent bg-destructive text-white [a&]:hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60",
        outline:
          "text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
        scheduled:
          "border-transparent bg-[var(--status-scheduled-bg)] text-[var(--status-scheduled-fg)]",
        "checked-in":
          "border-transparent bg-[var(--status-checked-in-bg)] text-[var(--status-checked-in-fg)]",
        "in-chair":
          "border-transparent bg-[var(--status-in-chair-bg)] text-[var(--status-in-chair-fg)]",
        completed:
          "border-transparent bg-[var(--status-completed-bg)] text-[var(--status-completed-fg)]",
        pending:
          "border-[var(--color-outline-light)] bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]",
        "follow-up-due":
          "border-transparent bg-[var(--status-follow-up-due-bg)] text-[var(--status-follow-up-due-fg)]",
        cancelled:
          "border-transparent bg-[var(--status-cancelled-bg)] text-[var(--status-cancelled-fg)]",
        "no-show":
          "border-[var(--color-outline-light)] bg-[var(--status-no-show-bg)] text-[var(--status-no-show-fg)]",
        success:
          "border-transparent bg-[var(--color-success-soft)] text-[var(--color-success)]",
        warning:
          "border-transparent bg-[var(--color-warning-soft)] text-[var(--color-warning)]",
        danger:
          "border-transparent bg-[var(--color-danger-soft)] text-[var(--color-danger)]",
        neutral:
          "border-[var(--color-outline-light)] bg-[var(--color-surface-low)] text-[var(--color-text-muted)]",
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
