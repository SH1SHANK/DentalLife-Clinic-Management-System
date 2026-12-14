import * as React from "react"
import { CalendarDays, ChevronsLeft, ChevronsRight } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { Calendar } from "@/shared/ui/primitives/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/ui/composites"
import { addMonths, formatDateIN, isValidDateKey } from "@/shared/lib/date"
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
 * Date field built on the Tremor Calendar primitive in a Popover.
 * Matches standard input dimensions (40px, 8px radius, no shadow);
 * year steppers keep distant dates (e.g. DOB) efficient to reach.
 * Disabled fields render as a refined read-only surface with the actual
 * value — never an empty-looking disabled input.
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

  if (disabled) {
    return (
      <div
        id={id}
        aria-readonly="true"
        className={cn(
          "flex h-10 w-full min-w-0 items-center truncate rounded-lg border border-border bg-surface-low px-3 text-sm text-text tabular-nums",
          className,
        )}
      >
        {selected ? formatDateIN(value) : placeholder}
      </div>
    )
  }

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
          aria-haspopup="dialog"
          aria-label={selected ? formatDateIN(value) : placeholder}
          className={cn(
            "h-10 w-full min-w-0 justify-between gap-2 rounded-lg px-3 text-sm font-normal shadow-none",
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
        <div className="flex items-center justify-between border-t border-border px-2 py-1.5">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Previous year"
              title="Previous year"
              onClick={() => setMonth((m) => addMonths(m, -12))}
            >
              <ChevronsLeft aria-hidden="true" className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Next year"
              title="Next year"
              onClick={() => setMonth((m) => addMonths(m, 12))}
            >
              <ChevronsRight aria-hidden="true" className="size-4" />
            </Button>
          </div>
          {selected && (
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
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
