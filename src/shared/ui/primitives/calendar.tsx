import * as React from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { cn } from "@/shared/lib/utils"
import { haptic } from "@/shared/lib/haptics"
import { buttonVariants } from "@/shared/ui/primitives/button"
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
  weekStartsOn?: number
  showOutsideDays?: boolean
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
  weekStartsOn = 0,
  showOutsideDays = true,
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

  const today = new Date()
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

  return (
    <div
      data-slot="calendar"
      className={cn("bg-background group/calendar p-3", className)}
    >
      <div className="flex flex-col w-full gap-4">
        <div className="flex items-center justify-center h-(--cell-size) w-full px-(--cell-size) relative">
          <span
            className={cn(
              "text-sm font-medium",
              classNames?.month_caption,
            )}
            aria-live="polite"
          >
            {formatCalendarDate(visibleMonth, "MMMM yyyy")}
          </span>
          <div className="absolute inset-x-0 flex items-center justify-between">
            <button
              type="button"
              aria-label="Previous month"
              className={cn(
                buttonVariants({ variant: "ghost" }),
                "size-(--cell-size) select-none",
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
                "size-(--cell-size) select-none",
                classNames?.button_next,
              )}
              onClick={() => changeMonth(addMonths(visibleMonth, 1))}
            >
              <ChevronRightIcon className="size-4" />
            </button>
          </div>
        </div>
        <table className="w-full table-fixed border-collapse" role="grid" aria-label={formatCalendarDate(visibleMonth, "MMMM yyyy")} onKeyDown={onGridKeyDown}>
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
