// Tremor Button [v1.0.0]

import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/shared/lib/utils"
import { Spinner } from "@/shared/ui/primitives/spinner"

const buttonVariants = cva(
  "relative inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md border text-center text-sm font-medium shadow-elev-1 transition-[background-color,border-color,color,box-shadow,transform] duration-[var(--motion-hover)] ease-[var(--ease-out)] active:scale-[0.99] motion-reduce:active:scale-100 disabled:pointer-events-none disabled:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-1 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-on-primary shadow-elev-2 hover:bg-primary-hover active:bg-primary-active active:shadow-elev-1 disabled:bg-primary/35 disabled:text-white dark:bg-blue-500 dark:hover:bg-blue-600 dark:disabled:bg-blue-800 dark:disabled:text-blue-400",
        primary:
          "border-transparent bg-primary text-on-primary shadow-elev-2 hover:bg-primary-hover active:bg-primary-active active:shadow-elev-1 disabled:bg-primary/35 disabled:text-white dark:bg-blue-500 dark:hover:bg-blue-600 dark:disabled:bg-blue-800 dark:disabled:text-blue-400",
        secondary:
          "border-border-standard bg-surface text-text hover:bg-hover-subtle active:bg-surface-low disabled:text-outline dark:border-gray-800 dark:bg-gray-950 dark:text-gray-50 dark:hover:bg-gray-900/60 dark:disabled:text-gray-600",
        muted:
          "shadow-none border-transparent bg-surface-low text-text hover:bg-surface-high disabled:bg-surface-low disabled:text-outline dark:bg-gray-900 dark:text-gray-50 dark:hover:bg-gray-800/80 dark:disabled:bg-gray-800 dark:disabled:text-gray-600",
        destructive:
          "border-transparent bg-danger text-white hover:bg-danger/90 active:bg-danger/80 disabled:bg-danger/40 disabled:text-white dark:bg-red-700 dark:hover:bg-red-600 dark:disabled:bg-red-950 dark:disabled:text-red-400",
        danger:
          "border-transparent bg-danger text-white hover:bg-danger/90 active:bg-danger/80 disabled:bg-danger/40 disabled:text-white dark:bg-red-700 dark:hover:bg-red-600 dark:disabled:bg-red-950 dark:disabled:text-red-400",
        outline:
          "border-border-standard bg-surface text-text hover:bg-hover-subtle disabled:text-outline dark:border-gray-800 dark:bg-gray-950 dark:text-gray-50 dark:hover:bg-gray-900/60",
        ghost:
          "shadow-none border-transparent bg-transparent text-text hover:bg-hover-subtle disabled:text-outline dark:text-gray-50 dark:hover:bg-gray-800/80 dark:disabled:text-gray-600",
        link: "shadow-none border-transparent text-primary underline-offset-4 hover:underline dark:text-blue-400",
      },
      size: {
        default: "h-9 px-3 py-2",
        sm: "h-8 rounded-md gap-1.5 px-2.5 text-xs",
        md: "h-8 rounded-md gap-1.5 px-2.5 text-sm",
        compact: "h-[30px] rounded-md gap-1.5 px-2.5 text-xs [&_svg]:size-3",
        lg: "h-10 rounded-md px-4",
        icon: "size-9 rounded-md",
        "icon-sm": "size-8 rounded-md",
        "compact-icon": "size-[30px] rounded-md [&_svg]:size-4",
        "icon-lg": "size-10 rounded-md",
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
      tremor-id="tremor-raw"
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
