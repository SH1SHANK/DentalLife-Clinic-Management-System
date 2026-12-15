import { currentDate } from "@/shared/lib/date"
import * as React from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { cn } from "@/shared/lib/utils"
import { haptic } from "@/shared/lib/haptics"
import { buttonVariants } from "@/shared/ui/primitives/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select"
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  formatCalendarDate,
  startOfMonth,
  startOfWeek,
} from "@/shared/lib/date"

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export interface CalendarProps {
  mode?: "single"
  selected?: Date
  month?: Date
  onMonthChange?: (date: Date) => void
  onSelect?: (date: Date | undefined) => void
  modifiers?: { hasAppointments?: Date[] }
  modifiersClassNames?: { hasAppointments?: string }
  /** Days that cannot be selected (rendered disabled); keyboard focus still passes over them. */
  disabled?: (date: Date) => boolean
  weekStartsOn?: number
  showOutsideDays?: boolean
  /**
   * When set, the caption becomes month/year selects bounded to this range
   * (jump-to-date and DOB pickers); otherwise a static "MMMM yyyy" caption.
   */
  yearRange?: { from: number; to: number }
  className?: string
  classNames?: {
    root?: string
    month_caption?: string
    button_previous?: string
    button_next?: string
    weekday?: string
    day?: string
    today?: string
    selected?: string
    outside?: string
    disabled?: string
  }
}

/**
 * Native single-month calendar (Phase 10.2): replaces react-day-picker so
 * date-fns leaves the dependency tree entirely. Keyboard-operable through
 * native buttons; selection and month are controlled by the caller.
 */
function Calendar({
  selected,
  month,
  onMonthChange,
  onSelect,
  modifiers,
  modifiersClassNames,
  disabled,
  weekStartsOn = 0,
  showOutsideDays = true,
  yearRange,
  className,
  classNames,
}: CalendarProps) {
  const [uncontrolledMonth, setUncontrolledMonth] = React.useState<Date>(
    () => new Date(),
  )
  const visibleMonth = month ?? uncontrolledMonth
  const changeMonth = React.useCallback(
    (date: Date) => {
      if (onMonthChange) onMonthChange(date)
      else setUncontrolledMonth(date)
    },
    [onMonthChange],
  )

  const [today] = React.useState(() => currentDate())
  // Roving tabindex grid navigation (Phase 11.2): one Tab stop for the whole
  // grid; arrows move by day/week, Home/End to week bounds, PageUp/PageDown
  // by month. Focus date defaults to the selection, else today.
  const [focusDate, setFocusDate] = React.useState<Date>(() => selected ?? today)
  // Keep the tab stop on the selection when the parent moves it externally
  // (e.g. CalendarPage "Today"); arrow navigation does not change `selected`
  // until a day is chosen, so this cannot fight keyboard navigation.
  // Render-phase adjustment (React-endorsed prop-sync pattern).
  const [prevSelected, setPrevSelected] = React.useState(selected)
  if (selected && selected !== prevSelected) {
    setPrevSelected(selected)
    setFocusDate(selected)
  }
  const focusRequested = React.useRef(false)
  const dayRefs = React.useRef(new Map<string, HTMLButtonElement>())
  React.useEffect(() => {
    if (!focusRequested.current) return
    focusRequested.current = false
    dayRefs.current.get(focusDate.toDateString())?.focus()
  }, [focusDate, visibleMonth])
  const moveFocus = React.useCallback(
    (next: Date) => {
      setFocusDate(next)
      focusRequested.current = true
      if (next.getMonth() !== visibleMonth.getMonth()) changeMonth(next)
    },
    [visibleMonth, changeMonth],
  )
  const onGridKeyDown = (event: React.KeyboardEvent) => {
    const keys: Record<string, () => Date> = {
      ArrowRight: () => addDays(focusDate, 1),
      ArrowLeft: () => addDays(focusDate, -1),
      ArrowDown: () => addDays(focusDate, 7),
      ArrowUp: () => addDays(focusDate, -7),
      Home: () => addDays(focusDate, -((focusDate.getDay() - weekStartsOn + 7) % 7)),
      End: () => addDays(focusDate, 6 - ((focusDate.getDay() - weekStartsOn + 7) % 7)),
      PageDown: () => addMonths(focusDate, 1),
      PageUp: () => addMonths(focusDate, -1),
    }
    const next = keys[event.key]
    if (!next) return
    event.preventDefault()
    moveFocus(next())
  }
  const firstVisible = startOfWeek(startOfMonth(visibleMonth), {
    weekStartsOn,
  })
  const days = eachDayOfInterval({
    start: firstVisible,
    end: addDays(firstVisible, 41),
  })
  const weekdayHeaders = Array.from({ length: 7 }, (_, i) =>
    addDays(firstVisible, i),
  )
  const appointmentDays = modifiers?.hasAppointments ?? []
  const yearOptions = React.useMemo(() => {
    if (!yearRange) return []
    const years: number[] = []
    for (let y = yearRange.from; y <= yearRange.to; y++) years.push(y)
    const currentYear = visibleMonth.getFullYear()
    if (currentYear < yearRange.from || currentYear > yearRange.to) {
      years.push(currentYear)
      years.sort((a, b) => a - b)
    }
    return years
  }, [yearRange, visibleMonth])

  return (
    <div
      data-slot="calendar"
      className={cn("bg-background group/calendar w-fit p-3 [--cell-size:2.25rem]", className)}
    >
      <div className="flex flex-col gap-4">
        <div className="relative flex h-(--cell-size) items-center justify-center px-(--cell-size)">
          {yearRange ? (
            <div className="flex items-center gap-1.5">
              <Select
                value={String(visibleMonth.getMonth())}
                onValueChange={(value) =>
                  changeMonth(new Date(visibleMonth.getFullYear(), Number(value), 1))
                }
              >
                <SelectTrigger aria-label="Month" className="h-8 w-[118px] px-2 text-[13px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 12 }, (_, m) => (
                    <SelectItem key={m} value={String(m)}>
                      {formatCalendarDate(new Date(visibleMonth.getFullYear(), m, 1), "MMMM")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={String(visibleMonth.getFullYear())}
                onValueChange={(value) =>
                  changeMonth(new Date(Number(value), visibleMonth.getMonth(), 1))
                }
              >
                <SelectTrigger aria-label="Year" className="h-8 w-[84px] px-2 text-[13px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {yearOptions.map((year) => (
                    <SelectItem key={year} value={String(year)}>
                      {year}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <span
              className={cn(
                "text-sm font-medium",
                classNames?.month_caption,
              )}
              aria-live="polite"
            >
              {formatCalendarDate(visibleMonth, "MMMM yyyy")}
            </span>
          )}
          {/* Overlay row must not intercept clicks meant for the centred
              month/year selects: only the chevron buttons take pointer
              events, the transparent middle passes through. */}
          <div className="pointer-events-none absolute inset-x-0 flex items-center justify-between">
            <button
              type="button"
              aria-label="Previous month"
              className={cn(
                buttonVariants({ variant: "ghost" }),
                "pointer-events-auto size-(--cell-size) select-none",
                classNames?.button_previous,
              )}
              onClick={() => changeMonth(addMonths(visibleMonth, -1))}
            >
              <ChevronLeftIcon className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Next month"
              className={cn(
                buttonVariants({ variant: "ghost" }),
                "pointer-events-auto size-(--cell-size) select-none",
                classNames?.button_next,
              )}
              onClick={() => changeMonth(addMonths(visibleMonth, 1))}
            >
              <ChevronRightIcon className="size-4" />
            </button>
          </div>
        </div>
        <table className="table-fixed border-collapse" role="grid" aria-label={formatCalendarDate(visibleMonth, "MMMM yyyy")} onKeyDown={onGridKeyDown}>
          <thead>
            <tr>
              {weekdayHeaders.map((day) => (
                <th
                  key={day.toDateString()}
                  scope="col"
                  className={cn(
                    "rounded-md py-1 text-center font-normal text-meta text-muted-foreground select-none",
                    classNames?.weekday,
                  )}
                >
                  {day.toLocaleDateString("en-US", { weekday: "narrow" })}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 6 }, (_, week) => (
              <tr key={week}>
                {days.slice(week * 7, week * 7 + 7).map((day) => {
                  const outside = day.getMonth() !== visibleMonth.getMonth()
                  const isSelected = selected ? sameDay(day, selected) : false
                  const isToday = sameDay(day, today)
                  const hasAppointments = appointmentDays.some((d) =>
                    sameDay(d, day),
                  )
                  const dayDisabled = disabled?.(day) ?? false
                  if (outside && !showOutsideDays) {
                    return <td key={day.toDateString()} />
                  }
                  return (
                    <td
                      key={day.toDateString()}
                      role="gridcell"
                      aria-selected={isSelected}
                      className="relative p-0 text-center aspect-square select-none"
                    >
                      <button
                        type="button"
                        ref={(el) => {
                          if (el) dayRefs.current.set(day.toDateString(), el)
                          else dayRefs.current.delete(day.toDateString())
                        }}
                        tabIndex={sameDay(day, focusDate) ? 0 : -1}
                        data-day={day.toLocaleDateString()}
                        data-selected-single={isSelected}
                        aria-label={formatCalendarDate(day, "EEEE, d MMMM yyyy")}
                        aria-current={isToday ? "date" : undefined}
                        aria-pressed={isSelected}
                        disabled={dayDisabled || undefined}
                        aria-disabled={dayDisabled || undefined}
                        onClick={() => {
                          setFocusDate(day)
                          haptic("selection")
                          onSelect?.(day)
                        }}
                        onFocus={() => setFocusDate(day)}
                        className={cn(
                          "data-[selected-single=true]:bg-primary data-[selected-single=true]:text-primary-foreground inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors duration-[var(--motion-press)] ease-[var(--ease-out)] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 aria-invalid:border-destructive flex aspect-square size-auto w-full min-w-(--cell-size) flex-col gap-1 leading-none font-normal group-data-[focused=true]/day:ring-[3px]",
                          !outside && "text-foreground",
                          outside &&
                            cn("text-muted-foreground", classNames?.outside),
                          isToday &&
                            cn("bg-accent text-accent-foreground", classNames?.today),
                          isSelected &&
                            cn(
                              "bg-primary text-primary-foreground",
                              classNames?.selected,
                            ),
                          hasAppointments && modifiersClassNames?.hasAppointments,
                          dayDisabled && classNames?.disabled,
                          "transition-transform duration-[var(--motion-press)] ease-[var(--ease-out)] active:scale-95 motion-reduce:active:scale-100",
                          classNames?.day,
                        )}
                      >
                        {day.getDate()}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export { Calendar }
