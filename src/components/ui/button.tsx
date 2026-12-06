import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-md)] text-sm font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)] disabled:pointer-events-none disabled:opacity-55 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--color-primary)] text-[var(--color-on-primary)] shadow-[var(--shadow-sm)] hover:bg-[var(--color-primary-hover)]",
        secondary:
          "bg-[var(--color-secondary)] text-[var(--color-on-secondary)] shadow-[var(--shadow-sm)] hover:bg-[var(--color-secondary-hover)]",
        outline:
          "border border-[var(--color-outline-light)] bg-[var(--color-surface)] text-[var(--color-text)] hover:bg-[var(--color-surface-low)] hover:border-[var(--color-outline)]",
        ghost:
          "text-[var(--color-text-muted)] hover:bg-[var(--color-surface-low)] hover:text-[var(--color-primary)]",
        destructive:
          "bg-[var(--color-danger)] text-white shadow-[var(--shadow-sm)] hover:opacity-90",
        link: "text-[var(--color-secondary)] underline-offset-4 hover:underline min-h-0 px-0",
      },
      size: {
        default: "min-h-[40px] px-4 py-2",
        sm: "min-h-[34px] px-3 py-1.5 text-xs",
        lg: "min-h-[46px] px-6 py-2.5 text-base",
        icon: "h-[36px] w-[36px] p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"
