// Tremor RadioGroup [v1.0.0]

import * as React from "react"
import * as RadioGroupPrimitive from "@radix-ui/react-radio-group"
import { cn } from "@/shared/lib/utils"

function RadioGroup({
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="radio-group"
      tremor-id="tremor-raw"
      className={cn("grid w-full gap-2", className)}
      {...props}
    />
  )
}

function RadioGroupItem({
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-group-item"
      className={cn(
        "peer relative inline-flex size-4 shrink-0 appearance-none items-center justify-center rounded-full shadow-elev-recessed outline-hidden ring-1 ring-inset transition duration-[var(--motion-select)] ease-[var(--ease-out)] enabled:cursor-pointer",
        "bg-surface text-white ring-border-standard dark:bg-surface-high dark:ring-border-strong",
        "disabled:bg-surface-disabled disabled:ring-border-standard",
        "data-[state=checked]:bg-primary data-[state=checked]:ring-0",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-1",
        "aria-invalid:ring-danger",
        className,
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator
        data-slot="radio-group-indicator"
        className="flex size-full items-center justify-center animate-in fade-in-0 zoom-in-50 duration-[var(--motion-select)]"
      >
        <span className="size-1.5 rounded-full bg-white" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  )
}

export { RadioGroup, RadioGroupItem }
