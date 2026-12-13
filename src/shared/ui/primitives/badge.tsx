import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/shared/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center justify-center rounded-md border px-2 py-0.5 text-meta font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1.5 [&>svg]:pointer-events-none focus-visible:border-primary focus-visible:ring-primary/20 focus-visible:ring-2 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive transition-[background-color,border-color,color,box-shadow] duration-[var(--motion-hover)] ease-[var(--ease-out)] overflow-hidden",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground [a&]:hover:bg-primary/90",
        secondary:
          "border-(--color-border-subtle) bg-[#f1f5f9] text-foreground [a&]:hover:bg-[#e7edf4]",
        destructive:
          "border-transparent bg-destructive text-white [a&]:hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60",
        outline:
          "border-(--color-border-standard) text-foreground [a&]:hover:bg-[#f8fafc]",
        scheduled:
          "border-(--status-scheduled-fg)/15 bg-[var(--status-scheduled-bg)] text-[var(--status-scheduled-fg)]",
        "checked-in":
          "border-(--status-checked-in-fg)/15 bg-[var(--status-checked-in-bg)] text-[var(--status-checked-in-fg)]",
        "in-chair":
          "border-(--status-in-chair-fg)/15 bg-[var(--status-in-chair-bg)] text-[var(--status-in-chair-fg)]",
        completed:
          "border-(--status-completed-fg)/15 bg-[var(--status-completed-bg)] text-[var(--status-completed-fg)]",
        pending:
          "border-(--color-border-subtle) bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]",
        "follow-up-due":
          "border-(--status-follow-up-due-fg)/15 bg-[var(--status-follow-up-due-bg)] text-[var(--status-follow-up-due-fg)]",
        cancelled:
          "border-(--status-cancelled-fg)/15 bg-[var(--status-cancelled-bg)] text-[var(--status-cancelled-fg)]",
        "no-show":
          "border-(--color-border-subtle) bg-[var(--status-no-show-bg)] text-[var(--status-no-show-fg)]",
        success:
          "border-(--color-success-text)/15 bg-[var(--color-success-soft)] text-[var(--color-success-text)]",
        warning:
          "border-(--color-warning-text)/15 bg-[var(--color-warning-soft)] text-[var(--color-warning-text)]",
        danger:
          "border-(--color-danger-text)/15 bg-[var(--color-danger-soft)] text-[var(--color-danger-text)]",
        neutral:
          "border-(--color-border-subtle) bg-[#f4f7fa] text-(--color-text-muted)",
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
