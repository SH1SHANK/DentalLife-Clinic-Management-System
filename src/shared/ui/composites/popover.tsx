import * as PopoverPrimitive from "@radix-ui/react-popover"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { useContext, type ComponentProps } from "react"
import { cn } from "@/shared/lib/utils"
import {
  LayerOpenContext,
  ShellDarkContext,
  layerClassName,
  layerMotion,
  useControllableState,
} from "@/shared/ui/shell/shell-context"

export type PopoverProps = ComponentProps<typeof PopoverPrimitive.Root>

export function Popover({
  open,
  defaultOpen = false,
  onOpenChange,
  ...props
}: PopoverProps) {
  const [isOpen, setIsOpen] = useControllableState(
    open,
    defaultOpen,
    onOpenChange,
  )
  return (
    <LayerOpenContext.Provider value={isOpen}>
      <PopoverPrimitive.Root
        open={isOpen}
        onOpenChange={setIsOpen}
        {...props}
      />
    </LayerOpenContext.Provider>
  )
}

export const PopoverTrigger = PopoverPrimitive.Trigger

export type PopoverContentProps = Omit<
  ComponentProps<typeof PopoverPrimitive.Content>,
  "asChild" | "forceMount"
>

export function PopoverContent({
  className,
  children,
  align = "center",
  sideOffset = 6,
  ...props
}: PopoverContentProps) {
  const isOpen = useContext(LayerOpenContext)
  const isDark = useContext(ShellDarkContext)
  const reduceMotion = Boolean(useReducedMotion())

  return (
    <AnimatePresence>
      {isOpen && (
        <PopoverPrimitive.Portal forceMount>
          <PopoverPrimitive.Content
            forceMount
            asChild
            align={align}
            sideOffset={sideOffset}
            {...props}
          >
            <motion.div
              {...layerMotion(reduceMotion)}
              className={cn(
                layerClassName,
                isDark && "dark",
                "w-72 origin-(--radix-popover-content-transform-origin)",
                className,
              )}
            >
              {children}
            </motion.div>
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      )}
    </AnimatePresence>
  )
}
