import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 py-1 text-xs font-bold leading-tight whitespace-nowrap",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-[var(--color-primary-soft)] text-[var(--color-primary)]",
        secondary:
          "border-transparent bg-[var(--color-secondary-soft)] text-[var(--color-secondary)]",
        purple:
          "border-transparent bg-[var(--color-tertiary-soft)] text-[var(--color-tertiary)]",
        gold:
          "border-transparent bg-[var(--color-accent-soft)] text-[#8c681d]",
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
      variant: "neutral",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}
