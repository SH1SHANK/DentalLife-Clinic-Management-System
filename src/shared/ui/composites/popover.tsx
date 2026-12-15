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
          // Popovers stack above dialogs/dropdowns (--z-popover), unlike menus.
          "z-[var(--z-popover)]",
          isDark && "dark",
          "w-72 origin-(--radix-popover-content-transform-origin) data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-1 data-[side=top]:slide-in-from-bottom-1 data-[side=left]:slide-in-from-right-1 data-[side=right]:slide-in-from-left-1 duration-[var(--motion-menu)] ease-[var(--ease-out)] data-[state=closed]:duration-[var(--motion-menu-exit)] data-[state=closed]:ease-[var(--ease-exit)]",
          className,
        )}
        {...props}
      >
        {children}
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  )
}
