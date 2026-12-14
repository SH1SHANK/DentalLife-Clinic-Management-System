"use client"

import * as React from "react"
import * as ToggleGroupPrimitive from "@radix-ui/react-toggle-group"
import { LayoutGroup, motion } from "motion/react"
import { type VariantProps } from "class-variance-authority"

import { cn } from "@/shared/lib/utils"
import { springs } from "@/shared/lib/motion"
import { toggleVariants } from "@/shared/ui/primitives/toggle"

const ToggleGroupContext = React.createContext<
  VariantProps<typeof toggleVariants> & {
    spacing?: number
    groupId?: string
    value?: string
  }
>({
  size: "default",
  variant: "default",
  spacing: 0,
})

function ToggleGroup({
  className,
  variant,
  size,
  spacing = 0,
  children,
  value,
  defaultValue,
  onValueChange,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root> &
  VariantProps<typeof toggleVariants> & {
    spacing?: number
  }) {
  const groupId = React.useId().replace(/:/g, "")
  // Shared-pill tracking targets single-select groups (the only mode used
  // in this app); multiple-select groups still render via Radix untouched.
  const singleValue = typeof value === "string" ? value : undefined
  const [innerValue, setInnerValue] = React.useState(
    singleValue ?? (typeof defaultValue === "string" ? defaultValue : ""),
  )
  const currentValue = singleValue ?? innerValue
  const handleValueChange = (next: string) => {
    if (singleValue === undefined) setInnerValue(next)
    onValueChange?.(next as never)
  }

  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      data-variant={variant}
      data-size={size}
      data-spacing={spacing}
      value={singleValue as never}
      defaultValue={defaultValue as never}
      onValueChange={handleValueChange as never}
      style={{ "--gap": spacing } as React.CSSProperties}
      className={cn(
        "group/toggle-group flex w-fit items-center gap-[--spacing(var(--gap))] rounded-lg data-[spacing=0]:bg-surface-low data-[spacing=0]:p-0.5 data-[spacing=0]:border data-[spacing=0]:border-(--color-border-subtle) data-[spacing=default]:data-[variant=outline]:shadow-none",
        className,
      )}
      {...props}
    >
      <ToggleGroupContext.Provider value={{ variant, size, spacing, groupId, value: currentValue }}>
        <LayoutGroup id={groupId}>{children}</LayoutGroup>
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive.Root>
  )
}

function ToggleGroupItem({
  className,
  children,
  variant,
  size,
  value,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item> &
  VariantProps<typeof toggleVariants>) {
  const context = React.useContext(ToggleGroupContext)
  const segmented = (context.spacing ?? 0) === 0
  const showPill = segmented && context.value !== undefined && context.value !== "" && context.value === value

  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      data-variant={context.variant || variant}
      data-size={context.size || size}
      data-spacing={context.spacing}
      value={value}
      className={cn(
        toggleVariants({
          variant: context.variant || variant,
          size: context.size || size,
        }),
        "relative w-auto min-w-0 shrink-0 px-3 transition-[background-color,color,box-shadow,transform] duration-[var(--motion-press)] ease-[var(--ease-out)] active:scale-[0.97] active:duration-[var(--motion-ack)] motion-reduce:active:scale-100 focus:z-10 focus-visible:z-10",
        "data-[spacing=0]:rounded-md data-[spacing=0]:shadow-none data-[spacing=0]:border-0 data-[spacing=0]:data-[state=on]:text-foreground",
        className,
      )}
      {...props}
    >
      {showPill && (
        <motion.span
          layoutId="toggle-pill"
          transition={springs.responsive}
          aria-hidden="true"
          className="absolute inset-0 rounded-md bg-surface shadow-elev-1"
        />
      )}
      <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
    </ToggleGroupPrimitive.Item>
  )
}

export { ToggleGroup, ToggleGroupItem }
