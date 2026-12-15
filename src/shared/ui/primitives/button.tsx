// Tremor Button [v1.0.0]

import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { Check } from "lucide-react"

import { cn } from "@/shared/lib/utils"
import { Spinner } from "@/shared/ui/primitives/spinner"

const buttonVariants = cva(
  "relative inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md border text-center text-sm font-medium shadow-elev-1 transition-[background-color,border-color,color,box-shadow,transform] duration-[var(--motion-hover)] ease-[var(--ease-out)] active:scale-[0.99] motion-reduce:active:scale-100 disabled:pointer-events-none disabled:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-1 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-on-primary shadow-elev-2 hover:bg-primary-hover active:bg-primary-active active:shadow-elev-1 disabled:bg-primary/35 disabled:text-white",
        primary:
          "border-transparent bg-primary text-on-primary shadow-elev-2 hover:bg-primary-hover active:bg-primary-active active:shadow-elev-1 disabled:bg-primary/35 disabled:text-white",
        secondary:
          "border-border-standard bg-surface text-text hover:bg-hover-subtle active:bg-surface-low disabled:text-outline",
        destructive:
          "border-transparent bg-danger text-white hover:bg-danger/90 active:bg-danger/80 disabled:bg-danger/40 disabled:text-white",
        danger:
          "border-transparent bg-danger text-white hover:bg-danger/90 active:bg-danger/80 disabled:bg-danger/40 disabled:text-white",
        outline:
          "border-border-standard bg-surface text-text hover:bg-hover-subtle disabled:text-outline",
        ghost:
          "shadow-none border-transparent bg-transparent text-text hover:bg-hover-subtle disabled:text-outline",
      },
      // Coarse pointers get a 44px floor (ui-principles-3 #2); fine-pointer
      // sizes are unchanged. compact-icon uses min-h/min-w rather than
      // size-11: it sits in dense shell toolbars, so on coarse pointers it
      // only gains the 44px floor (a larger explicit caller size still
      // wins) instead of forcing an exact size over neighbour layout.
      size: {
        default: "h-9 px-3 py-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11",
        sm: "h-8 rounded-md gap-1.5 px-2.5 text-xs pointer-coarse:min-h-11 pointer-coarse:min-w-11",
        md: "h-8 rounded-md gap-1.5 px-2.5 text-sm pointer-coarse:min-h-11 pointer-coarse:min-w-11",
        icon: "size-9 rounded-md pointer-coarse:size-11",
        "icon-sm": "size-8 rounded-md pointer-coarse:size-11",
        "compact-icon":
          "size-[30px] rounded-md pointer-coarse:min-h-11 pointer-coarse:min-w-11 [&_svg]:size-4",
        "icon-lg": "size-10 rounded-md pointer-coarse:size-11",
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
    /**
     * Confirmed-success flash (pair with useSavedFlash): swaps the leading
     * spinner slot for a check of the same size and announces "Saved".
     * The caller owns timing and confirmation — Button never sets this
     * itself, and a still-pending `loading` state takes precedence so
     * unconfirmed work is never shown as settled.
     */
    saved?: boolean
  }

function Button({
  className,
  variant,
  size,
  asChild = false,
  type,
  loading = false,
  saved = false,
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
      disabled={asChild ? disabled : (disabled || loading)}
      aria-busy={loading || undefined}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading ? (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          ) : saved ? (
            <Check data-icon="inline-start" aria-hidden="true" className="size-4 shrink-0" />
          ) : null}
          {children}
          {/* Live region is always mounted (non-asChild) so assistive tech
              registers it before the text arrives; loading wins over saved. */}
          <span className="sr-only" aria-live="polite">
            {saved && !loading ? " Saved" : ""}
          </span>
        </>
      )}
    </Comp>
  )
}

export { Button, buttonVariants }
