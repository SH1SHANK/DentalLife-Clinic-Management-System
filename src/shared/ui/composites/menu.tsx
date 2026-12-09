import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu"
import { Check } from "lucide-react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { useContext, type ComponentProps, type FocusEvent } from "react"
import { cn } from "@/shared/lib/utils"
import {
  HoverHighlightContext,
  LayerOpenContext,
  ScopedDarkContext,
  layerClassName,
  layerMotion,
  useControllableState,
} from "@/shared/ui/lib/layer-surface"
import { HoverHighlightList } from "@/shared/ui/composites/hover-highlight"

export type MenuProps = ComponentProps<typeof DropdownMenuPrimitive.Root>

export function Menu({
  open,
  defaultOpen = false,
  onOpenChange,
  ...props
}: MenuProps) {
  const [isOpen, setIsOpen] = useControllableState(
    open,
    defaultOpen,
    onOpenChange,
  )
  return (
    <LayerOpenContext.Provider value={isOpen}>
      <DropdownMenuPrimitive.Root
        open={isOpen}
        onOpenChange={setIsOpen}
        {...props}
      />
    </LayerOpenContext.Provider>
  )
}

export const MenuTrigger = DropdownMenuPrimitive.Trigger

export type MenuContentProps = Omit<
  ComponentProps<typeof DropdownMenuPrimitive.Content>,
  "asChild" | "forceMount"
>

export function MenuContent({
  className,
  children,
  sideOffset = 6,
  ...props
}: MenuContentProps) {
  const isOpen = useContext(LayerOpenContext)
  const isDark = useContext(ScopedDarkContext)
  const reduceMotion = Boolean(useReducedMotion())

  return (
    <AnimatePresence>
      {isOpen && (
        <DropdownMenuPrimitive.Portal forceMount>
          <DropdownMenuPrimitive.Content
            forceMount
            asChild
            sideOffset={sideOffset}
            {...props}
          >
            <motion.div
              {...layerMotion(reduceMotion)}
              className={cn(
                layerClassName,
                isDark && "dark",
                "app-shell-scroll max-h-(--radix-dropdown-menu-content-available-height) min-w-40 origin-(--radix-dropdown-menu-content-transform-origin) overflow-y-auto overscroll-contain",
                className,
              )}
            >
              <HoverHighlightList highlightClassName="rounded-md bg-(--shell-menu-highlight)">
                {children}
              </HoverHighlightList>
            </motion.div>
          </DropdownMenuPrimitive.Content>
        </DropdownMenuPrimitive.Portal>
      )}
    </AnimatePresence>
  )
}

const menuItemClassName =
  "relative flex h-8 cursor-pointer select-none items-center gap-2 rounded-md px-2.5 text-xs leading-none text-(--shell-text-muted) outline-none transition-[color,scale] duration-150 ease-[cubic-bezier(0.25,1,0.5,1)] active:scale-[0.97] active:duration-75 data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:text-(--shell-foreground) [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0"

function useHighlightOnFocus(
  onFocus?: (event: FocusEvent<HTMLDivElement>) => void,
  onBlur?: (event: FocusEvent<HTMLDivElement>) => void,
) {
  const highlight = useContext(HoverHighlightContext)
  return {
    onFocus: (event: FocusEvent<HTMLDivElement>) => {
      onFocus?.(event)
      highlight?.show(event.currentTarget)
    },
    onBlur: (event: FocusEvent<HTMLDivElement>) => {
      onBlur?.(event)
      highlight?.hide()
    },
  }
}

export function MenuItem({
  className,
  onFocus,
  onBlur,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.Item>) {
  const focusHandlers = useHighlightOnFocus(onFocus, onBlur)
  return (
    <DropdownMenuPrimitive.Item
      className={cn(menuItemClassName, className)}
      {...focusHandlers}
      {...props}
    />
  )
}

export const MenuRadioGroup = DropdownMenuPrimitive.RadioGroup

export function MenuRadioItem({
  className,
  children,
  onFocus,
  onBlur,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.RadioItem>) {
  const focusHandlers = useHighlightOnFocus(onFocus, onBlur)
  return (
    <DropdownMenuPrimitive.RadioItem
      className={cn(
        menuItemClassName,
        "pr-8 data-[state=checked]:font-medium data-[state=checked]:text-(--shell-foreground)",
        className,
      )}
      {...focusHandlers}
      {...props}
    >
      {children}
      <DropdownMenuPrimitive.ItemIndicator className="absolute right-2.5 flex">
        <Check aria-hidden className="size-3.5!" />
      </DropdownMenuPrimitive.ItemIndicator>
    </DropdownMenuPrimitive.RadioItem>
  )
}

export function MenuLabel({
  className,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.Label>) {
  return (
    <DropdownMenuPrimitive.Label
      className={cn(
        "px-2.5 pb-2 pt-2.5 text-[11px] font-medium uppercase leading-none tracking-[1px] text-(--shell-text-subtle)",
        className,
      )}
      {...props}
    />
  )
}

export function MenuSeparator({
  className,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return (
    <DropdownMenuPrimitive.Separator
      className={cn("-mx-1 my-1 h-px bg-(--shell-border)", className)}
      {...props}
    />
  )
}
