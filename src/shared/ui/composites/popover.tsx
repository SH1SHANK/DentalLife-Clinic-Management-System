import * as PopoverPrimitive from "@radix-ui/react-popover"
import { useContext, type ComponentProps } from "react"
import { cn } from "@/shared/lib/utils"
import {
  ScopedDarkContext,
  layerClassName,
} from "@/shared/ui/lib/layer-surface"

export type PopoverProps = ComponentProps<typeof PopoverPrimitive.Root>

export const Popover = PopoverPrimitive.Root
export const PopoverTrigger = PopoverPrimitive.Trigger

export type PopoverContentProps = ComponentProps<typeof PopoverPrimitive.Content>

export function PopoverContent({
  className,
  children,
  align = "center",
  sideOffset = 6,
  ...props
}: PopoverContentProps) {
  const isDark = useContext(ScopedDarkContext)

  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(
          layerClassName,
          isDark && "dark",
          "w-72 origin-(--radix-popover-content-transform-origin)",
          className,
        )}
        {...props}
      >
        {children}
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  )
}
