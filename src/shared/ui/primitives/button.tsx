import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/shared/lib/utils"
import { Spinner } from "@/shared/ui/primitives/spinner"

const buttonVariants = cva(
  "inline-flex cursor-pointer touch-manipulation items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-[var(--motion-press)] ease-[var(--ease-out)] active:translate-y-[0.5px] active:scale-[0.985] active:duration-[var(--motion-ack)] motion-reduce:active:translate-y-0 motion-reduce:active:scale-100 pointer-coarse:min-h-11 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-primary focus-visible:ring-primary/20 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.16),0_1px_2px_rgb(15_23_42/0.12)] hover:bg-(--color-primary-hover) active:bg-(--color-primary-active)",
        primary:
          "bg-(--shell-accent) text-(--shell-accent-foreground) shadow-[inset_0_1px_0_rgb(255_255_255/0.16),0_1px_2px_rgb(15_23_42/0.14)] hover:bg-(--shell-accent-hover) active:bg-(--color-primary-active) active:shadow-[0_1px_1px_rgb(15_23_42/0.1)] focus-visible:ring-(--shell-ring)",
        secondary:
          "border border-(--color-border-standard) bg-surface text-(--shell-foreground) shadow-[0_1px_2px_rgb(15_23_42/0.05)] hover:bg-[#f8fafc] hover:border-(--color-border-strong) active:bg-[#f1f5f9] data-[state=open]:bg-[#f8fafc] focus-visible:ring-(--shell-ring)",
        muted:
          "bg-[#eef2f6] text-(--shell-foreground) hover:bg-[#e4eaf1] active:bg-[#dce4ed] focus-visible:ring-(--shell-ring)",
        destructive:
          "bg-destructive text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.16),0_1px_2px_rgb(15_23_42/0.14)] hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60",
        danger:
          "bg-(--shell-danger-solid) text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.16),0_1px_2px_rgb(15_23_42/0.16)] hover:bg-(--shell-danger-solid-hover) focus-visible:ring-(--shell-ring)",
        outline:
          "border border-(--color-border-standard) bg-surface text-foreground shadow-[0_1px_2px_rgb(15_23_42/0.04)] hover:bg-[#f8fafc] hover:border-(--color-border-strong) active:bg-[#f1f5f9] dark:bg-input/30 dark:border-input dark:hover:bg-input/50",
        ghost:
          "hover:bg-slate-900/[0.05] hover:text-foreground active:bg-slate-900/[0.08] dark:hover:bg-accent/50",
        link: "text-primary underline-offset-4 hover:underline active:translate-y-0 active:scale-100",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        sm: "h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5",
        md: "h-8 rounded-md gap-1.5 px-2.5 text-sm leading-none [&_svg]:size-4",
        compact:
          "h-[30px] rounded-md gap-1.5 px-[9px] text-xs leading-none [&_svg]:size-3",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9 rounded-md pointer-coarse:size-11 active:scale-[0.94]",
        "icon-sm": "size-8 rounded-md pointer-coarse:size-11 active:scale-[0.94]",
        "compact-icon": "size-[30px] rounded-md pointer-coarse:size-11 active:scale-[0.94] [&_svg]:size-4",
        "icon-lg": "size-10 rounded-md pointer-coarse:size-11 active:scale-[0.94]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
)

export type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    /** Pending state: disables re-submission, sets aria-busy, shows spinner. */
    loading?: boolean
  }

function Button({
  className,
  variant,
  size,
  asChild = false,
  type,
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button"

  return (
    <Comp
      data-slot="button"
      type={asChild ? type : (type ?? "button")}
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={asChild ? disabled : (disabled ?? loading)}
      aria-busy={loading || undefined}
      {...props}
    >
      {/* Slot (asChild) requires a single child — spinner only when not slotting. */}
      {loading && !asChild ? (
        <>
          <Spinner data-icon="inline-start" aria-hidden="true" />
          {children}
        </>
      ) : (
        children
      )}
    </Comp>
  )
}

export { Button, buttonVariants }
