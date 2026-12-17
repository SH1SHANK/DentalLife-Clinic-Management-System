import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu"
import { Check } from "lucide-react"
import { useContext, type ComponentProps, type FocusEvent } from "react"
import { cn } from "@/shared/lib/utils"
import {
  ScopedDarkContext,
  layerClassName,
} from "@/shared/ui/lib/layer-surface"
import {
  HoverHighlightContext,
  HoverHighlightList,
} from "@/shared/ui/composites/hover-highlight"

export type MenuProps = ComponentProps<typeof DropdownMenuPrimitive.Root>

export const Menu = DropdownMenuPrimitive.Root
export const MenuTrigger = DropdownMenuPrimitive.Trigger

export type MenuContentProps = ComponentProps<typeof DropdownMenuPrimitive.Content>

export function MenuContent({
  className,
  children,
  sideOffset = 6,
  ...props
}: MenuContentProps) {
  const isDark = useContext(ScopedDarkContext)

  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        sideOffset={sideOffset}
        className={cn(
          layerClassName,
          isDark && "dark",
          "app-shell-scroll max-h-(--radix-dropdown-menu-content-available-height) min-w-40 origin-(--radix-dropdown-menu-content-transform-origin) overflow-y-auto overscroll-contain data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-1 data-[side=top]:slide-in-from-bottom-1 data-[side=left]:slide-in-from-right-1 data-[side=right]:slide-in-from-left-1 duration-[var(--motion-menu)] ease-[var(--ease-out)] data-[state=closed]:duration-[var(--motion-menu-exit)] data-[state=closed]:ease-[var(--ease-exit)]",
          className,
        )}
        {...props}
      >
        <HoverHighlightList highlightClassName="rounded-md bg-(--shell-menu-highlight)">
          {children}
        </HoverHighlightList>
      </DropdownMenuPrimitive.Content>
    </DropdownMenuPrimitive.Portal>
  )
}

const menuItemClassName =
  "relative flex h-8 cursor-pointer select-none items-center gap-2 rounded-md px-2.5 text-[13px] font-medium leading-none text-(--shell-foreground) outline-none transition-[color,scale] duration-150 ease-[cubic-bezier(0.25,1,0.5,1)] active:scale-[0.97] active:duration-75 data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-(--shell-menu-highlight) [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-text-muted data-[highlighted]:[&_svg]:text-(--shell-foreground)"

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
        "px-2.5 pb-2 pt-2.5 text-meta font-medium leading-none text-(--shell-text-subtle)",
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
