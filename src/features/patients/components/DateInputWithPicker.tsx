import * as React from "react"
import { CalendarDays } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { Calendar } from "@/shared/ui/primitives/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/ui/composites"
import { formatDateIN, isValidDateKey } from "@/shared/lib/date"
import { cn } from "@/shared/lib/utils"

interface DateInputWithPickerProps {
  id: string
  name?: string
  /** YYYY-MM-DD, or "" when unset. */
  value: string
  onChange: (isoDate: string) => void
  disabled?: boolean
  placeholder?: string
  /** Inclusive YYYY-MM-DD bounds; out-of-range days cannot be selected. */
  min?: string
  max?: string
  className?: string
}

function parseDateKey(key: string): Date | null {
  if (!isValidDateKey(key)) return null
  const [y, m, d] = key.split("-").map(Number)
  return new Date(y, m - 1, d, 12)
}

function toDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

/**
 * Date field built on the Tremor Calendar primitive in a Popover
 * (Phase 13.6.2): replaces the native date input so selection looks and
 * behaves like the rest of the system. Value stays YYYY-MM-DD.
 */
export function DateInputWithPicker({
  id,
  name,
  value,
  onChange,
  disabled,
  placeholder = "Select date",
  min,
  max,
  className,
}: DateInputWithPickerProps) {
  const [open, setOpen] = React.useState(false)
  const selected = parseDateKey(value)
  const [month, setMonth] = React.useState<Date>(() => selected ?? new Date())

  React.useEffect(() => {
    if (open) setMonth(selected ?? new Date())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const handleSelect = (date: Date | undefined) => {
    if (!date) return
    const key = toDateKey(date)
    if (min && key < min) return
    if (max && key > max) return
    onChange(key)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          id={id}
          name={name}
          variant="outline"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-label={selected ? formatDateIN(value) : placeholder}
          className={cn(
            "h-11 w-full min-w-0 justify-between gap-2 bg-white px-3 text-base font-normal",
            !selected && "text-muted-foreground",
            className,
          )}
        >
          <span className="truncate tabular-nums">
            {selected ? formatDateIN(value) : placeholder}
          </span>
          <CalendarDays
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          mode="single"
          weekStartsOn={1}
          selected={selected ?? undefined}
          month={month}
          onMonthChange={setMonth}
          onSelect={handleSelect}
          className="[--cell-size:--spacing(9)]"
        />
        {selected && !disabled && (
          <div className="border-t border-border px-3 py-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-text-muted"
              onClick={() => {
                onChange("")
                setOpen(false)
              }}
            >
              Clear date
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
