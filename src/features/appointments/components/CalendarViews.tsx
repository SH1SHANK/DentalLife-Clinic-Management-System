import * as React from "react"
import {
  OPD_END_HOUR,
  OPD_START_HOUR,
  formatCalendarDate as format,
  formatKolkataDateTime,
  formatMinutes12h,
  getCurrentTimeInKolkata,
  getTodayInKolkata,
  isSameMonth,
  parseTimeToMinutes,
  currentEpochMs,
} from "@/shared/lib/date"
import { Clock3, UserRound } from "lucide-react"
import { Link } from "react-router"
import {
  ConfirmDialog,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/ui/composites"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import {
  isValidInviteEmail,
  positionAppointments,
  type AppointmentStatus,
  type NormalizedAppointment as CalendarAppointment,
} from "@/features/appointments/api/appointments"
import { getStatusMeta } from "@/features/appointments/api/status"
import { cn } from "@/shared/lib/utils"

const PIXELS_PER_MINUTE = 1.6
const SLOT_MINUTES = 30
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

export function localDate(dateStr: string) {
  const [year, month, day] = dateStr.split("-").map(Number)
  return new Date(year, month - 1, day, 12)
}

export function dateKey(date: Date) {
  return format(date, "yyyy-MM-dd")
}

export function MonthCalendar({
  days,
  cursorDate,
  todayStr,
  appointmentsByDate,
  onDateClick,
  onCreate,
  onSelect,
  highlightedAppointmentId,
}: {
  days: Date[]
  cursorDate: Date
  todayStr: string
  appointmentsByDate: Map<string, CalendarAppointment[]>
  onDateClick: (date: Date) => void
  onCreate: (date: string) => void
  onSelect: (appointment: CalendarAppointment) => void
  highlightedAppointmentId?: string | null
}) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-lg border border-border bg-surface">
      <div className="grid shrink-0 grid-cols-7 border-b border-border bg-surface-low">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="px-1 py-2 text-center text-xs font-medium text-text-muted sm:px-2 sm:text-left"
          >
            {day}
          </div>
        ))}
      </div>
      <div className="grid flex-1 auto-rows-fr grid-cols-7">
        {days.map((day) => {
          const key = dateKey(day)
          const dayAppointments = appointmentsByDate.get(key) ?? []
          return (
            <div
              key={key}
              className={cn(
                "group relative min-h-0 border-b border-r border-border p-1 [&:nth-child(7n)]:border-r-0 sm:p-2",
                !isSameMonth(day, cursorDate) && "bg-muted/20",
              )}
            >
              <button
                type="button"
                onClick={() => onDateClick(day)}
                onDoubleClick={() => onCreate(key)}
                aria-label={`${format(day, "EEEE, MMMM d")}, ${dayAppointments.length} appointments`}
                className={cn(
                  "mb-1 flex size-7 items-center justify-center rounded-full text-xs font-medium tabular-nums hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  key === todayStr &&
                    "bg-primary text-primary-foreground hover:bg-primary/90",
                  key === dateKey(cursorDate) &&
                    key !== todayStr &&
                    "ring-1 ring-primary/50",
                  !isSameMonth(day, cursorDate) && "text-muted-foreground",
                )}
              >
                {format(day, "d")}
              </button>
              <div className="flex flex-col gap-1">
                {dayAppointments.slice(0, 3).map((appointment) => (
                  <AppointmentPill
                    key={appointment.id}
                    appointment={appointment}
                    highlighted={appointment.id === highlightedAppointmentId}
                    onClick={() => onSelect(appointment)}
                  />
                ))}
                {dayAppointments.length > 3 && (
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className="px-1 text-left text-kicker font-medium text-muted-foreground hover:text-foreground"
                      >
                        +{dayAppointments.length - 3} more
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="w-64 p-2" align="start">
                      <p className="mb-2 text-xs font-semibold text-foreground">
                        {format(day, "EEEE, MMM d")}
                      </p>
                      <div className="flex flex-col gap-1">
                        {dayAppointments.map((appointment) => (
                          <button
                            key={appointment.id}
                            type="button"
                            data-appointment-id={appointment.id}
                            aria-label={`${appointment.timeLabel}, ${appointment.patient_name}, ${getStatusMeta(appointment.status).label}`}
                            onClick={() => onSelect(appointment)}
                            className={cn(
                              "flex items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-muted",
                              appointment.id === highlightedAppointmentId &&
                                "bg-primary/15 ring-2 ring-primary ring-inset",
                            )}
                          >
                            <span className="tabular-nums text-muted-foreground">
                              {appointment.timeLabel}
                            </span>
                            <span className="truncate font-medium">
                              {appointment.patient_name}
                            </span>
                          </button>
                        ))}
                      </div>
                    </PopoverContent>
                  </Popover>
                )}
              </div>
              <button
                type="button"
                onClick={() => onCreate(key)}
                aria-label={`New appointment on ${format(day, "MMMM d")}`}
                className="mt-1 hidden text-kicker text-primary opacity-0 hover:underline focus-visible:opacity-100 group-hover:opacity-100 sm:block"
              >
                + Add
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Mobile month grid (Pass III): compact date cells with status dots
 * instead of clipped appointment cards. The selected day's agenda
 * renders beneath it (CalendarPage). Horizontal swipes change month;
 * the toolbar arrows remain the accessible alternative.
 */
export function MobileMonthCalendar({
  days,
  cursorDate,
  todayStr,
  appointmentsByDate,
  onDateClick,
  onSwipeMonth,
}: {
  days: Date[]
  cursorDate: Date
  todayStr: string
  appointmentsByDate: Map<string, CalendarAppointment[]>
  onDateClick: (date: Date) => void
  onSwipeMonth: (direction: 1 | -1) => void
}) {
  const touchStartXRef = React.useRef<number | null>(null)
  const cursorKey = dateKey(cursorDate)
  return (
    <div
      className="overflow-hidden rounded-xl border border-border bg-surface"
      onTouchStart={(event) => {
        touchStartXRef.current = event.touches[0]?.clientX ?? null
      }}
      onTouchEnd={(event) => {
        const startX = touchStartXRef.current
        touchStartXRef.current = null
        if (startX === null) return
        const endX = event.changedTouches[0]?.clientX ?? startX
        const delta = endX - startX
        if (Math.abs(delta) < 48) return
        onSwipeMonth(delta < 0 ? 1 : -1)
      }}
    >
      <div className="grid grid-cols-7 border-b border-border-subtle bg-surface-low/60">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            aria-hidden="true"
            className="py-1.5 text-center text-[11px] font-medium tracking-wide text-text-muted uppercase"
          >
            {day}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const key = dateKey(day)
          const dayAppointments = appointmentsByDate.get(key) ?? []
          const outside = !isSameMonth(day, cursorDate)
          const isToday = key === todayStr
          const isSelected = key === cursorKey
          return (
            <button
              key={key}
              type="button"
              onClick={() => onDateClick(day)}
              aria-label={`${format(day, "EEEE, MMMM d")}, ${dayAppointments.length} appointment${dayAppointments.length === 1 ? "" : "s"}${isToday ? ", today" : ""}`}
              aria-pressed={isSelected}
              className={cn(
                "flex min-h-[46px] flex-col items-center gap-1 px-0.5 pt-1.5 pb-1 outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                outside && "text-text-muted/50",
                isSelected && !isToday && "bg-primary-soft/70",
                isToday && "bg-primary/[0.06]",
              )}
            >
              <span
                className={cn(
                  "flex size-7 items-center justify-center rounded-full text-sm tabular-nums",
                  isToday
                    ? "bg-primary font-semibold text-on-primary"
                    : isSelected
                      ? "font-semibold text-primary-hover ring-1 ring-primary/60"
                      : outside
                        ? "text-text-muted/60"
                        : "font-medium text-foreground",
                )}
              >
                {format(day, "d")}
              </span>
              {dayAppointments.length > 0 && (
                <span className="flex h-2 items-center gap-[3px]" aria-hidden="true">
                  {dayAppointments.slice(0, 3).map((appointment) => (
                    <span
                      key={appointment.id}
                      className="size-1.5 rounded-full"
                      style={{
                        backgroundColor: getStatusMeta(appointment.status).fg,
                      }}
                    />
                  ))}
                  {dayAppointments.length > 3 && (
                    <span className="text-[9px] leading-3 font-semibold text-text-muted tabular-nums">
                      +{dayAppointments.length - 3}
                    </span>
                  )}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function AppointmentPill({
  appointment,
  onClick,
  highlighted = false,
}: {
  appointment: CalendarAppointment
  onClick: () => void
  highlighted?: boolean
}) {
  const status = getStatusMeta(appointment.status)
  return (
    <button
      type="button"
      data-appointment-id={appointment.id}
      onClick={onClick}
      aria-label={`${appointment.timeLabel}, ${appointment.patient_name}, ${status.label}`}
      className={cn(
        "flex min-w-0 flex-col items-start gap-0.5 rounded-md border-l-[3px] px-1.5 py-1 text-left shadow-elev-1 transition-[background-color,box-shadow,transform] duration-150 ease-[var(--ease-out)] hover:-translate-y-px hover:shadow-elev-2 hover:brightness-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 motion-reduce:hover:translate-y-0",
        status.tone,
        highlighted && "bg-primary/15 ring-2 ring-primary ring-offset-1",
      )}
      style={{
        borderLeftColor: status.fg,
        boxShadow: `0 1px 1px rgb(39 45 53 / 0.08), inset 0 0 0 1px color-mix(in srgb, ${status.fg} 32%, transparent)`,
      }}
    >
      <span className="w-full truncate text-xs leading-tight font-semibold">
        {appointment.patient_name}
      </span>
      <span className="w-full truncate text-[10px] leading-tight tabular-nums opacity-80">
        {appointment.timeLabel.replace(/^0/, "")}
        {appointment.reason ? ` · ${appointment.reason}` : ""}
      </span>
      {appointment.invitation_status === "failed" && (
        <span className="w-full truncate text-[10px] font-semibold text-warning">
          Invite failed
        </span>
      )}
      {appointment.invitation_status === "pending" && (
        <span className="w-full truncate text-[10px] text-text-muted">
          Invite pending
        </span>
      )}
    </button>
  )
}

export function TimeGrid({
  days,
  view,
  selectedDateStr,
  todayStr,
  appointmentsByDate,
  onCreate,
  onSelect,
  selectedAppointmentId,
  highlightedAppointmentId,
  openingMinutes = OPD_START_HOUR * 60,
  closingMinutes = OPD_END_HOUR * 60,
}: {
  days: Date[]
  view: "day" | "week"
  selectedDateStr: string
  todayStr: string
  appointmentsByDate: Map<string, CalendarAppointment[]>
  onCreate: (date: string, time?: string) => void
  onSelect: (appointment: CalendarAppointment) => void
  selectedAppointmentId?: string | null
  highlightedAppointmentId?: string | null
  /** Clinic hours from settings; defaults preserve the deployment hours. */
  openingMinutes?: number
  closingMinutes?: number
}) {
  const nowMinutes = parseTimeToMinutes(getCurrentTimeInKolkata())
  const scrollContainerRef = React.useRef<HTMLDivElement>(null)
  const headerRef = React.useRef<HTMLDivElement>(null)
  const nowLineRef = React.useRef<HTMLDivElement>(null)
  const didInitialScrollRef = React.useRef(false)
  const [nowLineVisible, setNowLineVisible] = React.useState(true)
  const nowLineVisibleRef = React.useRef(true)
  const scrollRafRef = React.useRef<number | null>(null)
  const includesToday = days.some((d) => dateKey(d) === todayStr)
  const showNowLine =
    includesToday &&
    nowMinutes >= openingMinutes &&
    nowMinutes <= closingMinutes

  const updateNowLineVisibility = React.useCallback(() => {
    const container = scrollContainerRef.current
    const line = nowLineRef.current
    let visible = true
    if (container && line && showNowLine) {
      const containerRect = container.getBoundingClientRect()
      const lineRect = line.getBoundingClientRect()
      const headerHeight = headerRef.current?.offsetHeight ?? 58
      visible =
        lineRect.top >= containerRect.top + headerHeight &&
        lineRect.top <= containerRect.bottom
    } else if (showNowLine) {
      visible = false
    }
    if (visible !== nowLineVisibleRef.current) {
      nowLineVisibleRef.current = visible
      setNowLineVisible(visible)
    }
  }, [showNowLine])

  const handleGridScroll = React.useCallback(() => {
    if (scrollRafRef.current !== null) return
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null
      updateNowLineVisibility()
    })
  }, [updateNowLineVisibility])

  React.useEffect(() => {
    updateNowLineVisibility()
    window.addEventListener("resize", updateNowLineVisibility)
    return () => {
      window.removeEventListener("resize", updateNowLineVisibility)
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current)
        scrollRafRef.current = null
      }
    }
  }, [updateNowLineVisibility, days, view])

  const jumpToNow = () => {
    const container = scrollContainerRef.current
    const line = nowLineRef.current
    if (!container || !line) return
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches
    const containerRect = container.getBoundingClientRect()
    const lineRect = line.getBoundingClientRect()
    const top =
      container.scrollTop +
      (lineRect.top - containerRect.top) -
      container.clientHeight / 2
    container.scrollTo({
      top: Math.max(0, top),
      behavior: reducedMotion ? "auto" : "smooth",
    })
  }
  const gridMinutes = Math.max(0, closingMinutes - openingMinutes)
  const firstHour = Math.ceil(openingMinutes / 60)
  const lastHour = Math.floor(closingMinutes / 60)
  const hourMarks = Array.from(
    { length: Math.max(0, lastHour - firstHour + 1) },
    (_, i) => firstHour + i,
  )

  React.useEffect(() => {
    if (didInitialScrollRef.current) return
    const el = scrollContainerRef.current
    if (!el) return
    const includesToday = days.some((d) => dateKey(d) === todayStr)
    if (includesToday && nowMinutes > openingMinutes + 60) {
      const targetTop = Math.max(
        0,
        (nowMinutes - openingMinutes - 60) * PIXELS_PER_MINUTE,
      )
      el.scrollTop = targetTop
    }
    didInitialScrollRef.current = true
  }, [days, nowMinutes, openingMinutes, todayStr])

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-surface">
      <div
        ref={scrollContainerRef}
        onScroll={handleGridScroll}
        className="calendar-time-scroll min-h-0 flex-1 overflow-auto"
      >
        <div className={cn(view === "day" ? "min-w-0" : "min-w-[760px]")}>
          <div
            ref={headerRef}
            className={cn(
              "sticky top-0 z-20 grid grid-cols-[64px_repeat(7,minmax(96px,1fr))] border-b border-border bg-surface sm:grid-cols-[84px_repeat(7,minmax(96px,1fr))]",
              view === "day" && "grid-cols-[64px_minmax(0,1fr)] sm:grid-cols-[84px_minmax(0,1fr)]",
            )}
          >
            <div className="sticky left-0 z-30 border-r border-border bg-surface" />
            {(view === "day" ? [days[0]] : days).map((day, index) => {
              const weekday =
                view === "day" ? format(day, "EEEE") : WEEKDAYS[index]
              const key = dateKey(day)
              return (
                <div
                  key={key}
                  className={cn(
                    "flex h-[58px] flex-col items-center justify-center border-r border-border",
                    key === selectedDateStr &&
                      key !== todayStr &&
                      "bg-primary/[0.04]",
                    key === todayStr && "bg-primary/[0.035]",
                  )}
                >
                  <span className="text-kicker font-medium uppercase tracking-wide text-muted-foreground">
                    {view === "day" ? format(day, "EEEE") : weekday}
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 flex size-8 items-center justify-center rounded-full text-section font-semibold tabular-nums",
                      key === todayStr && "bg-primary text-primary-foreground",
                    )}
                  >
                    {format(day, "d")}
                  </span>
                  {(appointmentsByDate.get(key)?.length ?? 0) > 0 && (
                    <span className="mt-0.5 text-[10px] leading-none text-text-muted tabular-nums">
                      {appointmentsByDate.get(key)?.length} appt
                      {(appointmentsByDate.get(key)?.length ?? 0) === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
          <div
            className={cn(
              "grid grid-cols-[64px_repeat(7,minmax(96px,1fr))] sm:grid-cols-[84px_repeat(7,minmax(96px,1fr))]",
              view === "day" && "grid-cols-[64px_minmax(0,1fr)] sm:grid-cols-[84px_minmax(0,1fr)]",
            )}
            style={{ height: gridMinutes * PIXELS_PER_MINUTE }}
          >
            <div className="sticky left-0 z-10 border-r border-border bg-surface">
              <div className="relative h-full">
                {hourMarks.map((hour) => (
                  <div
                    key={hour}
                    className="absolute inset-x-0 border-b border-border/45"
                    style={{
                      top: (hour * 60 - openingMinutes) * PIXELS_PER_MINUTE,
                      height: 60 * PIXELS_PER_MINUTE,
                    }}
                  >
                    <span
                      className={cn(
                        "absolute right-1.5 whitespace-nowrap px-0.5 text-[10px] tabular-nums text-muted-foreground sm:right-2 sm:text-kicker",
                        hour === firstHour ? "top-1" : "-top-2",
                      )}
                    >
                      {formatMinutes12h(hour * 60)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            {(view === "day" ? [days[0]] : days).map((day) => {
              const key = dateKey(day)
              const dayAppointments = appointmentsByDate.get(key) ?? []
              const showNow =
                key === todayStr &&
                nowMinutes >= openingMinutes &&
                nowMinutes <= closingMinutes
              return (
                <div
                  key={key}
                  className={cn(
                    "relative border-r border-border/60",
                    key === selectedDateStr &&
                      key !== todayStr &&
                      "bg-primary/[0.025]",
                    key === todayStr && "bg-primary/[0.025]",
                  )}
                  style={{ height: gridMinutes * PIXELS_PER_MINUTE }}
                >
                  {Array.from(
                    { length: Math.floor(gridMinutes / SLOT_MINUTES) },
                    (_, i) => {
                      const offset = i * SLOT_MINUTES
                      const slotMinutes = openingMinutes + offset
                      const time = `${String(Math.floor(slotMinutes / 60)).padStart(2, "0")}:${String(slotMinutes % 60).padStart(2, "0")}`
                      return (
                        <button
                          key={time}
                          type="button"
                          disabled={
                            key < todayStr ||
                            (key === todayStr && slotMinutes < nowMinutes)
                          }
                          onClick={() => onCreate(key, time)}
                          aria-label={`New appointment ${format(day, "EEEE, MMMM d")} at ${formatMinutes12h(slotMinutes)}`}
                          className="absolute inset-x-0 z-0 border-b border-dashed border-border/40 transition-colors duration-150 hover:bg-primary/[0.08] focus-visible:bg-primary/[0.08] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                          style={{
                            top: offset * PIXELS_PER_MINUTE,
                            height: SLOT_MINUTES * PIXELS_PER_MINUTE,
                          }}
                        />
                      )
                    },
                  )}
                  {hourMarks.slice(1, -1).map((hour) => (
                    <div
                      key={hour}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 border-t border-border/55"
                      style={{
                        top: (hour * 60 - openingMinutes) * PIXELS_PER_MINUTE,
                      }}
                    />
                  ))}
                  {showNow && (
                    <div
                      ref={nowLineRef}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 right-0 z-[5] border-t-2 border-primary"
                      style={{
                        top:
                          (nowMinutes - openingMinutes) *
                          PIXELS_PER_MINUTE,
                      }}
                    >
                      <span className="absolute -left-1 -top-[5px] size-2 rounded-full bg-primary" />
                    </div>
                  )}
                  {positionAppointments(
                    dayAppointments,
                    PIXELS_PER_MINUTE,
                    openingMinutes,
                    closingMinutes,
                  ).map(
                    ({ appointment, top, height, lane, laneCount }) => {
                      const status = getStatusMeta(appointment.status)
                      const laneWidth = 100 / laneCount
                      return (
                        <button
                          key={appointment.id}
                          type="button"
                          data-appointment-id={appointment.id}
                          onClick={() => onSelect(appointment)}
                          aria-label={`${appointment.patient_name}, ${appointment.timeLabel} to ${appointment.endLabel}, ${status.label}`}
                          className={cn(
                            "absolute z-10 flex flex-col items-start overflow-hidden rounded-md border-l-[3px] px-2 py-1 text-left text-xs leading-tight shadow-elev-1 transition-[background-color,box-shadow,transform] duration-150 ease-[var(--ease-out)] hover:-translate-y-px hover:shadow-elev-2 hover:brightness-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:hover:translate-y-0",
                            status.tone,
                            appointment.id === selectedAppointmentId &&
                              "ring-2 ring-primary ring-offset-1",
                            appointment.id === highlightedAppointmentId &&
                              "bg-primary/15 ring-2 ring-primary ring-offset-1",
                          )}
                          style={{
                            top,
                            height,
                            left: `calc(${lane * laneWidth}% + 3px)`,
                            width: `calc(${laneWidth}% - 6px)`,
                            borderLeftColor: status.fg,
                            boxShadow: `0 1px 1px rgb(39 45 53 / 0.08), inset 0 0 0 1px color-mix(in srgb, ${status.fg} 32%, transparent)`,
                          }}
                        >
                          <span className="flex w-full items-center gap-1.5 font-semibold leading-snug">
                            <span
                              aria-hidden="true"
                              className="size-1.5 shrink-0 rounded-full"
                              style={{ backgroundColor: status.fg }}
                            />
                            <span className="truncate">{appointment.patient_name}</span>
                            {appointment.invitation_status === "failed" && (
                              <span className="shrink-0 text-[10px] font-semibold text-warning">
                                Invite failed
                              </span>
                            )}
                          </span>
                          {height >= 30 && (
                            <span className="w-full tabular-nums opacity-80 line-clamp-2">
                              {appointment.timeLabel} ·{" "}
                              {laneCount === 1
                                ? `${appointment.patient_op}${appointment.reason ? ` · ${appointment.reason}` : ""}`
                                : appointment.reason || status.label}
                            </span>
                          )}
                        </button>
                      )
                    },
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
      {showNowLine && !nowLineVisible && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={jumpToNow}
          aria-label="Jump to current time"
          className="absolute right-3 bottom-3 z-30 shadow-elev-3"
        >
          <Clock3 aria-hidden="true" className="size-4" />
          Jump to now
        </Button>
      )}
    </div>
  )
}

export function AppointmentDetailsContent({
  appointment,
  saving,
  onEdit,
  onStatusChange,
  onRetryInvitation,
  retryingInvitation,
  onStartVisit,
  onBookFollowUp,
  onResolve,
  canStartVisit = false,
  hasVisit,
}: {
  appointment: CalendarAppointment | null
  saving: boolean
  onEdit: (appointment: CalendarAppointment) => void
  onStatusChange: (status: AppointmentStatus) => void
  onRetryInvitation: () => void
  retryingInvitation: boolean
  /** Opens the consultation workspace for this appointment (Phase 13.7). */
  onStartVisit?: (appointment: CalendarAppointment) => void
  /** Opens a prefilled booking dialog for a follow-up / rebooking. */
  onBookFollowUp?: (appointment: CalendarAppointment) => void
  /** Opens past-due resolution options (no implicit visit binding). */
  onResolve?: (appointment: CalendarAppointment) => void
  canStartVisit?: boolean
  /** Whether a visit is already linked; undefined = not loaded yet. */
  hasVisit?: boolean
}) {
  const [cancelConfirmOpen, setCancelConfirmOpen] = React.useState(false)
  const status = appointment ? getStatusMeta(appointment.status) : null
  const todayKey = getTodayInKolkata()
  const isTodayAppt = Boolean(appointment) && appointment!.date === todayKey
  const isPastDueAppt =
    Boolean(appointment) &&
    appointment!.status === "scheduled" &&
    new Date(appointment!.end_at).getTime() <= currentEpochMs()

  if (!appointment || !status) return null

  return (
    <>
      <div className="flex flex-col gap-4">
                <Badge
                  variant="outline"
                  className={cn("w-fit ring-1 ring-inset", status.tone)}
                >
                  {status.label}
                </Badge>
                <dl className="grid grid-cols-[92px_1fr] gap-x-3 gap-y-3 text-sm">
                  <dt className="text-muted-foreground">Date</dt>
                  <dd className="font-medium">
                    {format(localDate(appointment.date), "EEEE, d MMMM yyyy")}
                  </dd>
                  <dt className="text-muted-foreground">Time</dt>
                  <dd className="flex items-center gap-1.5 font-medium tabular-nums">
                    <Clock3
                      aria-hidden="true"
                      className="size-4 text-muted-foreground"
                    />
                    {appointment.timeLabel}–{appointment.endLabel}
                  </dd>
                  <dt className="text-muted-foreground">Reason</dt>
                  <dd>{appointment.reason || "No reason recorded"}</dd>
                  <dt className="text-muted-foreground">Notes</dt>
                  <dd className="whitespace-pre-wrap">
                    {appointment.notes || "No notes"}
                  </dd>
                  <dt className="text-muted-foreground">Invitation</dt>
                  <dd className="space-y-1">
                    {(() => {
                      const validEmail = isValidInviteEmail(appointment.patient_email)
                      const label = retryingInvitation ? "Sending…" :
                        appointment.invitation_status === "sent" ? "Invitation requested" :
                        appointment.invitation_status === "cancelled" ? "Cancellation requested successfully" :
                        !appointment.patient_email ? "No email address" :
                        !validEmail ? "Email address invalid" :
                        appointment.invitation_status === "failed" ? "Request failed" :
                        appointment.invitation_status === "pending" ? "Sending…" : "Not sent"
                      const canRetry = validEmail &&
                        (appointment.status === "scheduled" || appointment.status === "cancelled") &&
                        (appointment.invitation_status === "failed" || appointment.invitation_status === "pending")
                      const canSend = validEmail && appointment.status === "scheduled" &&
                        appointment.invitation_status === "not_sent"
                      return (
                        <>
                          <span className="font-medium">{label}</span>
                          {!appointment.patient_email && appointment.invitation_status !== "sent" && appointment.invitation_status !== "cancelled" && (
                            <p className="text-sm text-muted-foreground">Add an email address to send invitations.</p>
                          )}
                          {appointment.patient_email && !validEmail && appointment.invitation_status !== "sent" && appointment.invitation_status !== "cancelled" && (
                            <p className="text-sm text-muted-foreground">Correct the patient's email address to send invitations.</p>
                          )}
                          {appointment.invitation_error && <p className="text-sm text-destructive">{appointment.invitation_error}</p>}
                          {appointment.invitation_status === "sent" && appointment.invitation_sent_at &&
                            <p className="text-sm text-muted-foreground">{formatKolkataDateTime(appointment.invitation_sent_at)} · Delivery unconfirmed</p>}
                          {(canRetry || canSend) &&
                            <Button variant="outline" size="sm" disabled={retryingInvitation} onClick={onRetryInvitation}>
                              {appointment.status === "cancelled" ? "Retry cancellation" : appointment.invitation_status === "not_sent" ? "Send invitation" : "Retry invitation"}
                            </Button>}
                        </>
                      )
                    })()}
                  </dd>
                </dl>
                <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                  {appointment.status === "scheduled" && isPastDueAppt && onResolve && (
                    <Button size="sm" onClick={() => onResolve(appointment)}>
                      Resolve
                    </Button>
                  )}
                  {appointment.status === "scheduled" &&
                    !isPastDueAppt &&
                    isTodayAppt &&
                    canStartVisit &&
                    onStartVisit && (
                      <Button size="sm" onClick={() => onStartVisit(appointment)}>
                        Start visit
                      </Button>
                    )}
                  {appointment.status === "completed" &&
                    (hasVisit === false && canStartVisit && onStartVisit ? (
                      <Button size="sm" onClick={() => onStartVisit(appointment)}>
                        Record visit
                      </Button>
                    ) : (
                      <Button asChild size="sm">
                        <Link to={`/patients/${appointment.patient_id}`}>
                          View visit
                        </Link>
                      </Button>
                    ))}
                  {appointment.status === "cancelled" && onBookFollowUp && (
                    <Button size="sm" onClick={() => onBookFollowUp(appointment)}>
                      Book again
                    </Button>
                  )}
                  {appointment.status === "no_show" && onBookFollowUp && (
                    <Button size="sm" onClick={() => onBookFollowUp(appointment)}>
                      Reschedule
                    </Button>
                  )}
                  {appointment.status === "completed" && onBookFollowUp && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onBookFollowUp(appointment)}
                    >
                      Book follow-up
                    </Button>
                  )}
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/patients/${appointment.patient_id}`}>
                      <UserRound aria-hidden="true" />
                      View patient
                    </Link>
                  </Button>
                  {appointment.status === "scheduled" && (
                    <Button
                      variant={!isPastDueAppt && !isTodayAppt ? "primary" : "secondary"}
                      size="sm"
                      onClick={() => onEdit(appointment)}
                    >
                      Reschedule / edit
                    </Button>
                  )}
                  {appointment.status === "scheduled" &&
                    !isPastDueAppt &&
                    !isTodayAppt &&
                    canStartVisit &&
                    onStartVisit && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onStartVisit(appointment)}
                      >
                        Start visit
                      </Button>
                    )}
                </div>
                {appointment.status === "scheduled" && !isPastDueAppt && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={saving}
                      onClick={() => onStatusChange("completed")}
                    >
                      Complete without visit
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={saving}
                      onClick={() => onStatusChange("no_show")}
                    >
                      Mark no-show
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={saving}
                      className="text-destructive"
                      onClick={() => setCancelConfirmOpen(true)}
                    >
                      Cancel appointment
                    </Button>
                  </div>
                )}
      </div>
      <ConfirmDialog
        open={cancelConfirmOpen}
        onOpenChange={setCancelConfirmOpen}
        title="Cancel appointment?"
        description={`This will cancel the appointment for ${appointment?.patient_name ?? "this patient"}.`}
        confirmLabel="Cancel appointment"
        cancelLabel="Keep appointment"
        tone="danger"
        onConfirm={() => onStatusChange("cancelled")}
      />
    </>
  )
}


/** Mobile/sheet variant of the appointment details (desktop uses the panel). */
export function AppointmentDetailsDialog(
  props: Parameters<typeof AppointmentDetailsContent>[0] & {
    onOpenChange: (open: boolean) => void
  },
) {
  const { appointment, onOpenChange, ...contentProps } = props
  return (
    <Dialog open={Boolean(appointment)} onOpenChange={onOpenChange}>
      <DialogContent mobileSheet className="max-w-md">
        {appointment && (
          <>
            <DialogHeader>
              <DialogTitle>{appointment.patient_name}</DialogTitle>
              <DialogDescription>
                OP No. {appointment.patient_op || "Not available"}
              </DialogDescription>
            </DialogHeader>
            <AppointmentDetailsContent appointment={appointment} {...contentProps} />
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
