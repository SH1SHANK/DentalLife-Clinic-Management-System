import { ChevronDown } from "lucide-react"
import { cn } from "@/shared/lib/utils"
import { Button } from "@/shared/ui/primitives/button"
import {
  Menu,
  MenuContent,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@/shared/ui/composites/menu"

export type FilterOption = { value: string; label: string }

export type FilterMenuProps = {
  label?: string
  value: string
  options: FilterOption[]
  onValueChange: (value: string) => void
  align?: "start" | "end"
  className?: string
}

export function FilterMenu({
  label,
  value,
  options,
  onValueChange,
  align = "start",
  className,
}: FilterMenuProps) {
  const currentLabel =
    options.find((option) => option.value === value)?.label ?? value

  return (
    <Menu>
      <MenuTrigger asChild>
        <Button
          variant="secondary"
          size="compact"
          aria-label={label ? `${label}: ${currentLabel}` : undefined}
          className={cn("group gap-0 overflow-hidden px-0", className)}
        >
          {label && (
            <>
              <span className="px-[9px] font-normal text-(--shell-text-subtle)">
                {label}
              </span>
              <span aria-hidden className="h-full w-px bg-(--shell-border)" />
            </>
          )}
          <span className="flex items-center gap-1.5 px-[9px]">
            {currentLabel}
            <ChevronDown
              aria-hidden
              className="text-(--shell-text-subtle) transition-transform duration-200 group-data-[state=open]:rotate-180"
            />
          </span>
        </Button>
      </MenuTrigger>
      <MenuContent align={align} className="min-w-44">
        {label && <MenuLabel>{label}</MenuLabel>}
        <MenuRadioGroup value={value} onValueChange={onValueChange}>
          {options.map((option) => (
            <MenuRadioItem key={option.value} value={option.value}>
              {option.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  )
}
