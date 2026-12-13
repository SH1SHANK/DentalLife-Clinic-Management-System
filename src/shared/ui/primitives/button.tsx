import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/shared/lib/utils"
import { Spinner } from "@/shared/ui/primitives/spinner"

// Adapted from Tremor Button [v1.0.0] with DentalLife size/variant contracts
const buttonVariants = cva(
  "relative inline-flex cursor-pointer touch-manipulation items-center justify-center gap-2 whitespace-nowrap rounded-md border text-center text-sm font-medium shadow-xs transition-[background-color,border-color,color,box-shadow,transform] duration-100 ease-in-out active:scale-[0.985] motion-reduce:active:scale-100 pointer-coarse:min-h-11 disabled:pointer-events-none disabled:shadow-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25 focus-visible:ring-offset-1 aria-invalid:ring-destructive/20 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-white hover:bg-(--color-primary-hover) active:bg-(--color-primary-active)",
        primary:
          "border-transparent bg-(--shell-accent) text-(--shell-accent-foreground) hover:bg-(--shell-accent-hover) active:bg-(--color-primary-active) focus-visible:ring-(--shell-ring)",
        secondary:
          "border-gray-300 bg-white text-gray-900 hover:bg-gray-50 active:bg-gray-100 data-[state=open]:bg-gray-50 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-50 dark:hover:bg-gray-900/60",
        muted:
          "shadow-none border-transparent bg-gray-200/80 text-gray-900 hover:bg-gray-300/70 dark:bg-gray-900 dark:text-gray-50",
        destructive:
          "border-transparent bg-red-600 text-white hover:bg-red-700 focus-visible:ring-destructive/25",
        danger:
          "border-transparent bg-(--shell-danger-solid) text-white hover:bg-(--shell-danger-solid-hover) focus-visible:ring-(--shell-ring)",
        outline:
          "border-gray-300 bg-white text-gray-900 hover:bg-gray-50 active:bg-gray-100 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-50",
        ghost:
          "shadow-none border-transparent bg-transparent text-gray-900 hover:bg-gray-100 active:bg-gray-200/70 dark:text-gray-50 dark:hover:bg-gray-800/80",
        link: "shadow-none border-transparent text-primary underline-offset-4 hover:underline active:scale-100",
      },
      size: {
        default: "h-9 px-3.5 py-2 has-[>svg]:px-3",
        sm: "h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5",
        md: "h-8 rounded-md gap-1.5 px-2.5 text-sm leading-none [&_svg]:size-4",
        compact:
          "h-[30px] rounded-md gap-1.5 px-[9px] text-xs leading-none [&_svg]:size-3",
        lg: "h-10 rounded-md px-5 has-[>svg]:px-4",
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
