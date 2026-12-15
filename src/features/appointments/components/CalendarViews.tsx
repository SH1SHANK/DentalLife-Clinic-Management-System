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
import { notifyWarning } from "@/shared/lib/toast"
import {
  AUTO_SCROLL_EDGE_PX,
  DRAG_ACTIVATION_PX,
  TOUCH_HOLD_MS,
  appointmentRangeMinutes,
  autoScrollDeltaPx,
  columnIndexAtX,
  formatDragDuration,
  hasPassedThreshold,
  isCalendarAppointmentDraggable,
  minutesToTime24,
  resolveCreateRange,
  resolveMoveRange,
  resolveResizeEndRange,
  resolveResizeStartRange,
  validateDragRange,
  type CalendarDragMode,
  type DragDropRequest,
  type DragInvalidReason,
  type DragRangeAppointment,
} from "./calendar-drag"
import {
  AppointmentEventActions,
  type AppointmentActionCaps,
} from "./AppointmentActions"

const BASE_PIXELS_PER_MINUTE = 1.6

/**
 * Root font-size scale (1 at the 16px standard). Text-size prefs scale
 * rem type/padding (15px small … 20px xlarge) while the time grid is
 * px geometry, so pill heights must scale with the root font or the
 * second text line clips inside a fixed 48px 30-minute pill at large
 * text. Browser zoom scales px and rem together and needs no help.
 */
function rootFontScale(): number {
  if (typeof window === "undefined" || typeof document === "undefined") return 1
  const px = Number.parseFloat(
    window.getComputedStyle(document.documentElement).fontSize,
  )
  if (!Number.isFinite(px) || px <= 0) return 1
  return Math.min(1.5, Math.max(0.9, px / 16))
}

const SLOT_MINUTES = 30
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

export function localDate(dateStr: string) {
  const [year, month, day] = dateStr.split("-").map(Number)
  return new Date(year, month - 1, day, 12)
}

export function dateKey(date: Date) {
  return format(date, "yyyy-MM-dd")
}

/**
 * "+N more" overflow for a month cell. Controlled so selecting an
 * appointment closes the popover (an uncontrolled Radix popover
 * stayed open over the details it just opened).
 */
function MonthMorePopover({
  day,
  dayAppointments,
  highlightedAppointmentId,
  onSelect,
}: {
  day: Date
  dayAppointments: CalendarAppointment[]
  highlightedAppointmentId?: string | null
  onSelect: (appointment: CalendarAppointment) => void
}) {
  const [open, setOpen] = React.useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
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
              onClick={() => {
                setOpen(false)
                onSelect(appointment)
              }}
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
  )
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
                  <MonthMorePopover
                    day={day}
                    dayAppointments={dayAppointments}
                    highlightedAppointmentId={highlightedAppointmentId}
                    onSelect={onSelect}
                  />
                )}
              </div>
              <button
                type="button"
                onClick={() => onCreate(key)}
                aria-label={`New appointment on ${format(day, "MMMM d")}`}
                className="mt-1 hidden text-kicker text-primary opacity-0 hover:underline focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100 sm:block"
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

/**
 * Month-view pills are intentionally NOT draggable: dragging is a
 * TimeGrid (day/week) interaction only. Month pills keep click-to-select.
 */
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

type DragPhase = "pending" | "active" | "settling" | "snapback"

interface TimeGridDragState {
  pointerId: number
  mode: CalendarDragMode
  pointerType: string
  appointment: CalendarAppointment | null
  originDate: string
  originStart: number
  originEnd: number
  grabOffsetMinutes: number
  anchorDate: string
  anchorMinutes: number
  startX: number
  startY: number
  lastX: number
  lastY: number
  scrollTopAtStart: number
  scrollLeftAtStart: number
  captureEl: HTMLElement | null
  activated: boolean
  phase: DragPhase
  targetDate: string
  targetStart: number
  targetEnd: number
  valid: boolean
  invalidReason: DragInvalidReason | null
  invalidMessage: string | null
  snapDx: number
  snapDy: number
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
  canDragAppointments = false,
  onMoveAppointment,
  onResizeAppointment,
  onUnchangedAppointmentDrop,
  appointmentActions,
}: {
  days: Date[]
  view: "day" | "week"
  selectedDateStr: string
  todayStr: string
  appointmentsByDate: Map<string, CalendarAppointment[]>
  onCreate: (date: string, time?: string, endTime?: string) => void
  onSelect: (appointment: CalendarAppointment) => void
  selectedAppointmentId?: string | null
  highlightedAppointmentId?: string | null
  /** Clinic hours from settings; defaults preserve the deployment hours. */
  openingMinutes?: number
  closingMinutes?: number
  /**
   * Whether the viewer may drag/resize appointments at all (CalendarPage
   * passes its booking capability). Individual eligibility additionally
   * requires isCalendarAppointmentDraggable().
   */
  canDragAppointments?: boolean
  /** CTA callbacks: resolve true when the drop was applied, false to snap back. */
  onMoveAppointment?: (request: DragDropRequest) => Promise<boolean>
  onResizeAppointment?: (request: DragDropRequest) => Promise<boolean>
  /**
   * Fired when a move/resize drop lands back on the origin slot (a silent
   * snapback), so the parent can refresh — the underlying row may have
   * changed concurrently and the stale snapshot must not stay on screen.
   */
  onUnchangedAppointmentDrop?: () => void
  /**
   * Existing CalendarPage handlers/permissions for the hover card,
   * overflow menu and context menu (see AppointmentActions). When
   * omitted, events render without action chrome.
   */
  appointmentActions?: AppointmentActionCaps
}) {
  // Scaled grid geometry (see rootFontScale): every PIXELS_PER_MINUTE
  // use below — pointer conversion, snap offsets, pill/slot/hour
  // heights, positionAppointments — resolves to this local value.
  const PIXELS_PER_MINUTE = BASE_PIXELS_PER_MINUTE * rootFontScale()
  const pixelsPerMinuteScale = PIXELS_PER_MINUTE / BASE_PIXELS_PER_MINUTE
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

  // Native passive scroll listener (instead of a synthetic onScroll):
  // the handler never prevents default, schedules one rAF, and must
  // never block the scroll it observes.
  React.useEffect(() => {
    const container = scrollContainerRef.current
    if (!container) return
    container.addEventListener("scroll", handleGridScroll, {
      passive: true,
    })
    return () => container.removeEventListener("scroll", handleGridScroll)
  }, [handleGridScroll])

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

  // ---- Pointer drag: move / resize / create-select (TimeGrid only) ----
  // Pixel deltas live in refs and are applied directly to the dragged
  // element's transform; React state (`drag`) changes only at snap-step
  // granularity. No writes happen during movement: on drop, the parent
  // callback owns confirmation + mutation and resolves true/false.
  const dragEligibilityNowMs = currentEpochMs()
  const [drag, setDrag] = React.useState<TimeGridDragState | null>(null)
  const dragRef = React.useRef<TimeGridDragState | null>(null)
  const gridContentRef = React.useRef<HTMLDivElement>(null)
  const pointerDeltaRef = React.useRef({ dx: 0, dy: 0 })
  const holdTimerRef = React.useRef<number | null>(null)
  const autoScrollRafRef = React.useRef<number | null>(null)
  const autoScrollLastTsRef = React.useRef<number | null>(null)
  // Container rect cached per drag: internal scrollTop changes do not
  // move the container's own top/bottom, so the per-frame tick avoids
  // a getBoundingClientRect layout read against its own scroll writes.
  // Cleared on stop and on window resize (see drag effect below).
  const autoScrollRectRef = React.useRef<{
    top: number
    bottom: number
  } | null>(null)
  const snapbackTimerRef = React.useRef<number | null>(null)
  const suppressTimerRef = React.useRef<number | null>(null)
  const suppressClickRef = React.useRef<
    { kind: "appointment"; id: string } | { kind: "slot" } | null
  >(null)
  // Reauth suspension marker element, cached for the lifetime of one
  // drag (see isReauthSuspendedDuringDrag).
  const reauthMarkerRef = React.useRef<Element | null>(null)
  const [announcement, setAnnouncement] = React.useState("")
  const announcementAltRef = React.useRef(false)
  // Column rects + per-day appointment ranges are cached for the lifetime
  // of one drag (see getColumnRects/computeDragTarget): pointermove runs
  // at up to display rate, and neither geometry nor the day's ranges
  // change while a pointer is down except for container scroll, which
  // the rect cache adjusts for analytically.
  const columnRectCacheRef = React.useRef<{
    rects: Array<{ date: string; left: number; right: number; top: number }>
    scrollTop: number
    scrollLeft: number
  } | null>(null)
  const dayRangeCacheRef = React.useRef<{
    source: Map<string, CalendarAppointment[]>
    rangesByDate: Map<string, DragRangeAppointment[]>
  } | null>(null)
  const appointmentsByDateRef = React.useRef(appointmentsByDate)
  const dragCallbacksRef = React.useRef({
    onCreate,
    onMoveAppointment,
    onResizeAppointment,
    onUnchangedAppointmentDrop,
  })
  React.useEffect(() => {
    appointmentsByDateRef.current = appointmentsByDate
    dragCallbacksRef.current = {
      onCreate,
      onMoveAppointment,
      onResizeAppointment,
      onUnchangedAppointmentDrop,
    }
  }, [
    appointmentsByDate,
    onCreate,
    onMoveAppointment,
    onResizeAppointment,
    onUnchangedAppointmentDrop,
  ])

  const prefersReducedMotion = () =>
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
  }
  const stopAutoScroll = () => {
    if (autoScrollRafRef.current !== null) {
      window.cancelAnimationFrame(autoScrollRafRef.current)
      autoScrollRafRef.current = null
    }
    autoScrollLastTsRef.current = null
    autoScrollRectRef.current = null
  }
  const releaseDragCapture = (state: TimeGridDragState) => {
    try {
      if (
        state.captureEl &&
        state.captureEl.hasPointerCapture(state.pointerId)
      ) {
        state.captureEl.releasePointerCapture(state.pointerId)
      }
    } catch {
      // Pointer already released (e.g. pointerup retargeting).
    }
  }
  const setDragBoth = (next: TimeGridDragState | null) => {
    dragRef.current = next
    setDrag(next)
  }
  const scheduleDragClearAfterSnapback = (state: TimeGridDragState) => {
    const next: TimeGridDragState = { ...state, phase: "snapback" }
    setDragBoth(next)
    if (snapbackTimerRef.current !== null) {
      window.clearTimeout(snapbackTimerRef.current)
    }
    // 150ms matches the event button's transform transition (the
    // snapback travel), so the clear lands as the animation ends and
    // the exit is never slower than the 150ms settling entrance.
    const delay = prefersReducedMotion() ? 0 : 150
    snapbackTimerRef.current = window.setTimeout(() => {
      snapbackTimerRef.current = null
      if (dragRef.current?.pointerId === state.pointerId) setDragBoth(null)
    }, delay)
  }
  const dragCancelAnnouncement = (mode: CalendarDragMode) =>
    mode === "create-select"
      ? "Selection cancelled"
      : mode === "move"
        ? "Move cancelled"
        : "Resize cancelled"

  // Re-announcing the identical string twice in a row (two cancelled
  // drags, two moves to the same slot) does not re-fire a polite live
  // region. Alternate a trailing no-break space so the text node always
  // changes while the spoken text stays the same.
  const announceDrag = (message: string) => {
    announcementAltRef.current = !announcementAltRef.current
    setAnnouncement(
      announcementAltRef.current ? `${message}\u00A0` : message,
    )
  }

  const suppressNextClick = (state: TimeGridDragState) => {
    suppressClickRef.current = state.appointment
      ? { kind: "appointment", id: state.appointment.id }
      : { kind: "slot" }
    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current)
    }
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = null
      suppressTimerRef.current = null
    }, 700)
  }

  // Session-expiry hardening: while the route guard suspends the
  // workspace for reauthentication it marks the wrapper with
  // [data-reauth-suspended] and makes it inert, but pointer capture and
  // the window-level pointerup fallback live outside that wrapper, so a
  // drag could otherwise commit behind the overlay. The marker element
  // is cached per drag: the guard toggles the attribute on the same
  // wrapper element, so a cached hit re-checks hasAttribute (cheap)
  // instead of re-querying. Presence aborts via cancelActiveDrag — the
  // exact Escape-cancel path (snap-back, click suppressed, no commit).
  const isReauthSuspendedDuringDrag = () => {
    if (typeof document === "undefined") return false
    const cached = reauthMarkerRef.current
    if (cached) {
      if (document.contains(cached)) {
        return cached.hasAttribute("data-reauth-suspended")
      }
      reauthMarkerRef.current = null
    }
    const marker = document.querySelector("[data-reauth-suspended]")
    if (marker) reauthMarkerRef.current = marker
    return marker !== null
  }

  const cancelActiveDrag = () => {
    const state = dragRef.current
    if (!state) return
    clearHoldTimer()
    stopAutoScroll()
    releaseDragCapture(state)
    // An activated drag cancelled by Escape/pointercancel must not turn
    // into a click (details/create dialog) when the pointer later lifts.
    if (state.activated) suppressNextClick(state)
    announceDrag(dragCancelAnnouncement(state.mode))
    if (state.activated && state.mode !== "create-select") {
      scheduleDragClearAfterSnapback(state)
    } else {
      setDragBoth(null)
    }
  }

  React.useEffect(() => {
    return () => {
      clearHoldTimer()
      stopAutoScroll()
      if (snapbackTimerRef.current !== null) {
        window.clearTimeout(snapbackTimerRef.current)
        snapbackTimerRef.current = null
      }
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current)
        suppressTimerRef.current = null
      }
      // A settling drop's async continuation checks dragRef by pointerId;
      // nulling it here stops it touching state after unmount.
      dragRef.current = null
      suppressClickRef.current = null
      columnRectCacheRef.current = null
      autoScrollRectRef.current = null
      dayRangeCacheRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  interface ColumnRect {
    date: string
    left: number
    right: number
    top: number
  }
  const getColumnRects = (): ColumnRect[] => {
    const root = gridContentRef.current
    if (!root) return []
    const container = scrollContainerRef.current
    const cache = columnRectCacheRef.current
    if (cache && dragRef.current) {
      const deltaTop =
        (container?.scrollTop ?? cache.scrollTop) - cache.scrollTop
      const deltaLeft =
        (container?.scrollLeft ?? cache.scrollLeft) - cache.scrollLeft
      return cache.rects.map((rect) => ({
        ...rect,
        top: rect.top - deltaTop,
        left: rect.left - deltaLeft,
        right: rect.right - deltaLeft,
      }))
    }
    const rects = Array.from(
      root.querySelectorAll<HTMLElement>("[data-date]"),
    ).map((el) => {
      const rect = el.getBoundingClientRect()
      return { date: el.dataset.date ?? "", left: rect.left, right: rect.right, top: rect.top }
    })
    if (dragRef.current) {
      columnRectCacheRef.current = {
        rects,
        scrollTop: container?.scrollTop ?? 0,
        scrollLeft: container?.scrollLeft ?? 0,
      }
    }
    return rects
  }

  const computeDragTarget = (clientX: number, clientY: number) => {
    const state = dragRef.current
    if (!state) return null
    const columns = getColumnRects()
    if (columns.length === 0) return null
    const index = columnIndexAtX(clientX, columns)
    if (index < 0) return null
    const column = columns[index]
    const pointerMinutes =
      openingMinutes + (clientY - column.top) / PIXELS_PER_MINUTE
    let range: { startMinutes: number; endMinutes: number }
    if (state.mode === "move") {
      range = resolveMoveRange({
        pointerMinutes,
        grabOffsetMinutes: state.grabOffsetMinutes,
        durationMinutes: state.originEnd - state.originStart,
        intervalMinutes: SLOT_MINUTES,
        openingMinutes,
        closingMinutes,
      })
    } else if (state.mode === "resize-end") {
      range = resolveResizeEndRange({
        pointerMinutes,
        fixedStartMinutes: state.originStart,
        intervalMinutes: SLOT_MINUTES,
        openingMinutes,
        closingMinutes,
        minDurationMinutes: SLOT_MINUTES,
      })
    } else if (state.mode === "resize-start") {
      range = resolveResizeStartRange({
        pointerMinutes,
        fixedEndMinutes: state.originEnd,
        intervalMinutes: SLOT_MINUTES,
        openingMinutes,
        closingMinutes,
        minDurationMinutes: SLOT_MINUTES,
      })
    } else {
      range = resolveCreateRange({
        anchorMinutes: state.anchorMinutes,
        pointerMinutes,
        intervalMinutes: SLOT_MINUTES,
        openingMinutes,
        closingMinutes,
      })
    }
    const sourceByDate = appointmentsByDateRef.current
    if (
      !dayRangeCacheRef.current ||
      dayRangeCacheRef.current.source !== sourceByDate
    ) {
      dayRangeCacheRef.current = {
        source: sourceByDate,
        rangesByDate: new Map(),
      }
    }
    let dayAppointments = dayRangeCacheRef.current.rangesByDate.get(
      column.date,
    )
    if (!dayAppointments) {
      dayAppointments = (sourceByDate.get(column.date) ?? []).map(
        (appointment) => {
          const rangeMinutes = appointmentRangeMinutes(appointment)
          return {
            id: appointment.id,
            startMinutes: rangeMinutes.startMinutes,
            endMinutes: rangeMinutes.endMinutes,
            status: appointment.status,
            label: appointment.patient_name,
          }
        },
      )
      dayRangeCacheRef.current.rangesByDate.set(column.date, dayAppointments)
    }
    const validation = validateDragRange({
      date: column.date,
      startMinutes: range.startMinutes,
      endMinutes: range.endMinutes,
      openingMinutes,
      closingMinutes,
      minDurationMinutes: SLOT_MINUTES,
      todayStr,
      // Fresh clock at validation time, not the render-time snapshot:
      // a pointer held still across a minute boundary must not keep
      // validating against the minute the drag started in.
      nowMinutes: parseTimeToMinutes(getCurrentTimeInKolkata()),
      dayAppointments,
      excludeAppointmentId:
        state.mode === "create-select" ? null : state.appointment?.id,
    })
    return {
      date: column.date,
      startMinutes: range.startMinutes,
      endMinutes: range.endMinutes,
      valid: validation.valid,
      reason: validation.reason,
      message: validation.message,
    }
  }

  const applyDragSnap = (clientX: number, clientY: number) => {
    const state = dragRef.current
    if (!state) return
    const target = computeDragTarget(clientX, clientY)
    if (!target) return
    if (
      state.targetDate === target.date &&
      state.targetStart === target.startMinutes &&
      state.targetEnd === target.endMinutes &&
      state.valid === target.valid &&
      state.invalidReason === target.reason &&
      state.invalidMessage === target.message
    ) {
      state.lastX = clientX
      state.lastY = clientY
      return
    }
    setDragBoth({
      ...state,
      targetDate: target.date,
      targetStart: target.startMinutes,
      targetEnd: target.endMinutes,
      valid: target.valid,
      invalidReason: target.reason,
      invalidMessage: target.message,
      lastX: clientX,
      lastY: clientY,
    })
  }

  // Background-refetch hardening: placeholderData swaps
  // appointmentsByDate mid-drag. (1) If the DRAGGED appointment's
  // fresh row changed scheduling fields (or vanished from the
  // visible/filtered data), the snapshot's origin/grab offset no
  // longer describe it — cancel via the Escape path instead of
  // dragging a stale ghost over fresh data. (2) Otherwise recompute
  // the snap at the held pointer position so overlap/past validity
  // reflects fresh neighbours, not the pre-refetch cache. The
  // day-range cache invalidates on source identity, so the recompute
  // reads fresh ranges. Settling drops are excluded (save in flight).
  React.useEffect(() => {
    const state = dragRef.current
    if (!state || state.phase !== "active") return
    if (state.mode !== "create-select" && state.appointment) {
      const fresh = Array.from(appointmentsByDate.values())
        .flat()
        .find((row) => row.id === state.appointment?.id)
      const snapshot = state.appointment
      if (
        !fresh ||
        fresh.date !== snapshot.date ||
        fresh.start_at !== snapshot.start_at ||
        fresh.end_at !== snapshot.end_at ||
        fresh.status !== snapshot.status ||
        fresh.visit_id !== snapshot.visit_id
      ) {
        cancelActiveDrag()
        return
      }
    }
    applyDragSnap(state.lastX, state.lastY)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appointmentsByDate])

  const updateMoveTransform = (clientX: number, clientY: number) => {
    const state = dragRef.current
    const container = scrollContainerRef.current
    if (!state?.captureEl || state.mode !== "move") return
    const dx =
      clientX - state.startX + (container ? container.scrollLeft - state.scrollLeftAtStart : 0)
    const dy =
      clientY - state.startY + (container ? container.scrollTop - state.scrollTopAtStart : 0)
    pointerDeltaRef.current = { dx, dy }
    state.captureEl.style.transform = `translate(${dx}px, ${dy}px)`
  }

  const autoScrollTick = (timestamp: number) => {
    const state = dragRef.current
    if (!state || !state.activated || state.phase !== "active") {
      autoScrollRafRef.current = null
      return
    }
    if (isReauthSuspendedDuringDrag()) {
      cancelActiveDrag()
      autoScrollRafRef.current = null
      return
    }
    const lastTs = autoScrollLastTsRef.current
    autoScrollLastTsRef.current = timestamp
    const dtMs = lastTs === null ? 16 : Math.min(100, timestamp - lastTs)
    const container = scrollContainerRef.current
    if (container) {
      if (!autoScrollRectRef.current) {
        const rect = container.getBoundingClientRect()
        autoScrollRectRef.current = { top: rect.top, bottom: rect.bottom }
      }
      const rect = autoScrollRectRef.current
      const delta = autoScrollDeltaPx({
        pointerY: state.lastY,
        containerTop: rect.top,
        containerBottom: rect.bottom,
        dtMs,
        edgePx: AUTO_SCROLL_EDGE_PX,
      })
      if (delta !== 0) {
        container.scrollTop += delta
        if (state.mode === "move") updateMoveTransform(state.lastX, state.lastY)
        applyDragSnap(state.lastX, state.lastY)
      }
    }
    autoScrollRafRef.current = window.requestAnimationFrame(autoScrollTick)
  }
  const startAutoScroll = () => {
    if (autoScrollRafRef.current !== null) return
    autoScrollLastTsRef.current = null
    autoScrollRafRef.current = window.requestAnimationFrame(autoScrollTick)
  }

  const activateDrag = () => {
    const state = dragRef.current
    if (!state || state.activated) return
    if (isReauthSuspendedDuringDrag()) {
      cancelActiveDrag()
      return
    }
    try {
      state.captureEl?.setPointerCapture(state.pointerId)
    } catch {
      // Pointer already gone; moves still arrive via bubbling while over the grid.
    }
    const container = scrollContainerRef.current
    setDragBoth({
      ...state,
      activated: true,
      phase: "active",
      scrollTopAtStart: container?.scrollTop ?? state.scrollTopAtStart,
      scrollLeftAtStart: container?.scrollLeft ?? state.scrollLeftAtStart,
    })
    applyDragSnap(state.lastX, state.lastY)
    if (state.mode === "move") updateMoveTransform(state.lastX, state.lastY)
    startAutoScroll()
  }

  const startHoldTimer = (pointerId: number) => {
    clearHoldTimer()
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null
      if (dragRef.current?.pointerId === pointerId) activateDrag()
    }, TOUCH_HOLD_MS)
  }

  const handleAppointmentPointerDown = (
    event: React.PointerEvent<HTMLElement>,
    appointment: CalendarAppointment,
    mode: CalendarDragMode,
  ) => {
    if (event.pointerType === "mouse" && event.button !== 0) return
    if (dragRef.current || !canDragAppointments) return
    if (!isCalendarAppointmentDraggable(appointment, currentEpochMs())) return
    const columnEl = event.currentTarget.closest<HTMLElement>("[data-date]")
    const rect = columnEl?.getBoundingClientRect()
    const range = appointmentRangeMinutes(appointment)
    const pointerMinutes = rect
      ? openingMinutes + (event.clientY - rect.top) / PIXELS_PER_MINUTE
      : range.startMinutes
    const container = scrollContainerRef.current
    const state: TimeGridDragState = {
      pointerId: event.pointerId,
      mode,
      pointerType: event.pointerType,
      appointment,
      originDate: appointment.date,
      originStart: range.startMinutes,
      originEnd: range.endMinutes,
      grabOffsetMinutes: mode === "move" ? pointerMinutes - range.startMinutes : 0,
      anchorDate: appointment.date,
      anchorMinutes: range.startMinutes,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      scrollTopAtStart: container?.scrollTop ?? 0,
      scrollLeftAtStart: container?.scrollLeft ?? 0,
      captureEl: event.currentTarget,
      activated: false,
      phase: "pending",
      targetDate: appointment.date,
      targetStart: range.startMinutes,
      targetEnd: range.endMinutes,
      valid: true,
      invalidReason: null,
      invalidMessage: null,
      snapDx: 0,
      snapDy: 0,
    }
    pointerDeltaRef.current = { dx: 0, dy: 0 }
    columnRectCacheRef.current = null
    reauthMarkerRef.current = null
    setDragBoth(state)
    if (event.pointerType === "touch") startHoldTimer(event.pointerId)
  }

  const handleSlotPointerDown = (
    event: React.PointerEvent<HTMLElement>,
    date: string,
    slotMinutes: number,
  ) => {
    if (event.pointerType === "mouse" && event.button !== 0) return
    if (dragRef.current || !canDragAppointments) return
    if (date < todayStr || (date === todayStr && slotMinutes < nowMinutes)) return
    const container = scrollContainerRef.current
    const state: TimeGridDragState = {
      pointerId: event.pointerId,
      mode: "create-select",
      pointerType: event.pointerType,
      appointment: null,
      originDate: date,
      originStart: slotMinutes,
      originEnd: slotMinutes + SLOT_MINUTES,
      grabOffsetMinutes: 0,
      anchorDate: date,
      anchorMinutes: slotMinutes,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      scrollTopAtStart: container?.scrollTop ?? 0,
      scrollLeftAtStart: container?.scrollLeft ?? 0,
      captureEl: event.currentTarget,
      activated: false,
      phase: "pending",
      targetDate: date,
      targetStart: slotMinutes,
      targetEnd: slotMinutes + SLOT_MINUTES,
      valid: true,
      invalidReason: null,
      invalidMessage: null,
      snapDx: 0,
      snapDy: 0,
    }
    columnRectCacheRef.current = null
    reauthMarkerRef.current = null
    setDragBoth(state)
    if (event.pointerType === "touch") startHoldTimer(event.pointerId)
  }

  const handleDragPointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const state = dragRef.current
    if (!state || event.pointerId !== state.pointerId) return
    if (isReauthSuspendedDuringDrag()) {
      cancelActiveDrag()
      return
    }
    state.lastX = event.clientX
    state.lastY = event.clientY
    if (!state.activated) {
      if (state.pointerType === "touch") {
        // Moving before the hold means scroll intent: the browser also
        // fires pointercancel on scroll takeover, handled separately.
        if (
          hasPassedThreshold(state.startX, state.startY, event.clientX, event.clientY, 10)
        ) {
          clearHoldTimer()
          setDragBoth(null)
        }
        return
      }
      if (
        !hasPassedThreshold(
          state.startX,
          state.startY,
          event.clientX,
          event.clientY,
          DRAG_ACTIVATION_PX,
        )
      ) {
        return
      }
      activateDrag()
    }
    const current = dragRef.current
    if (!current?.activated || current.phase !== "active") return
    if (event.cancelable) event.preventDefault()
    if (current.mode === "move") updateMoveTransform(event.clientX, event.clientY)
    applyDragSnap(event.clientX, event.clientY)
  }

  const handleDragPointerUp = (event: React.PointerEvent<HTMLElement>) => {
    let state = dragRef.current
    if (!state || event.pointerId !== state.pointerId) return
    // Already cancelled (Escape/pointercancel put us in snapback, which
    // also suppresses the trailing click) or settling on the server:
    // a late pointerup for this pointer must not turn into a drop.
    if (state.phase === "snapback" || state.phase === "settling") return
    // Drop/commit re-check: suspension may have begun after the last
    // move (pointer held still, then lifted behind the overlay).
    if (isReauthSuspendedDuringDrag()) {
      cancelActiveDrag()
      return
    }
    clearHoldTimer()
    stopAutoScroll()
    if (!state.activated) {
      setDragBoth(null)
      return
    }
    // Recompute the target at the held pointer position before any
    // commit decision: data may have refetched (or the clock crossed
    // a slot boundary) since the last pointermove while the pointer
    // was held still, and the move-time valid/target snapshot must
    // not be trusted for the drop. The settling/create branches
    // below all read this refreshed state.
    const freshTarget = computeDragTarget(state.lastX, state.lastY)
    if (!freshTarget) {
      // Fail closed: the pointer was released outside the columns
      // (or the grid unmounted), so no current target exists. Never
      // commit the move-time snapshot, which may predate a refetch —
      // route through the proven Escape-cancel path instead.
      cancelActiveDrag()
      return
    }
    state = {
      ...state,
      targetDate: freshTarget.date,
      targetStart: freshTarget.startMinutes,
      targetEnd: freshTarget.endMinutes,
      valid: freshTarget.valid,
      invalidReason: freshTarget.reason,
      invalidMessage: freshTarget.message,
    }
    setDragBoth(state)
    suppressNextClick(state)
    releaseDragCapture(state)

    if (state.mode === "create-select") {
      const { targetDate, targetStart, targetEnd, valid, invalidMessage } = state
      setDragBoth(null)
      if (!valid || targetEnd <= targetStart) {
        announceDrag("Selection cancelled")
        notifyWarning(invalidMessage ?? "That slot isn't available. Choose another time.")
        return
      }
      announceDrag(
        `New appointment ${format(localDate(targetDate), "EEEE")} ${minutesToTime24(targetStart)} to ${minutesToTime24(targetEnd)}`,
      )
      dragCallbacksRef.current.onCreate(
        targetDate,
        minutesToTime24(targetStart),
        minutesToTime24(targetEnd),
      )
      return
    }

    const appointment = state.appointment
    if (!appointment) {
      setDragBoth(null)
      return
    }
    const unchanged =
      state.targetDate === state.originDate &&
      state.targetStart === state.originStart &&
      state.targetEnd === state.originEnd
    if (!state.valid || unchanged) {
      if (!unchanged && !state.valid) {
        announceDrag(dragCancelAnnouncement(state.mode))
        notifyWarning(state.invalidMessage ?? "That slot isn't available. Choose another time.")
      }
      if (unchanged) {
        // Reconcile the grid against the server: the row may have
        // changed concurrently, and snapping back to this snapshot
        // alone would leave stale data on screen.
        dragCallbacksRef.current.onUnchangedAppointmentDrop?.()
      }
      scheduleDragClearAfterSnapback(state)
      return
    }

    const columns = getColumnRects()
    const originColumn = columns.find((column) => column.date === state.originDate)
    const targetColumn = columns.find((column) => column.date === state.targetDate)
    const snapDx = originColumn && targetColumn
      ? targetColumn.left - originColumn.left +
        (state.targetStart - state.originStart) * PIXELS_PER_MINUTE
      : 0
    const snapDy = (state.targetStart - state.originStart) * PIXELS_PER_MINUTE
    const target = {
      date: state.targetDate,
      startTime24: minutesToTime24(state.targetStart),
      endTime24: minutesToTime24(state.targetEnd),
      startMinutes: state.targetStart,
      endMinutes: state.targetEnd,
    }
    setDragBoth({ ...state, phase: "settling", snapDx, snapDy })
    const callback =
      state.mode === "move"
        ? dragCallbacksRef.current.onMoveAppointment
        : dragCallbacksRef.current.onResizeAppointment
    void (async () => {
      let applied = false
      try {
        applied = callback
          ? await callback({ appointment, ...target })
          : false
      } catch {
        applied = false
      }
      const current = dragRef.current
      if (!current || current.pointerId !== state.pointerId) return
      if (applied) {
        setDragBoth(null)
        announceDrag(
          state.mode === "move"
            ? `Appointment moved to ${format(localDate(target.date), "EEE")} ${target.startTime24}`
            : `Appointment resized to ${target.startTime24} to ${target.endTime24}`,
        )
      } else {
        announceDrag(dragCancelAnnouncement(state.mode))
        scheduleDragClearAfterSnapback(current)
      }
    })()
  }

  const handleDragPointerCancel = (event: React.PointerEvent<HTMLElement>) => {
    const state = dragRef.current
    if (!state || event.pointerId !== state.pointerId) return
    if (state.phase === "snapback" || state.phase === "settling") return
    if (!state.activated) {
      clearHoldTimer()
      setDragBoth(null)
      return
    }
    cancelActiveDrag()
  }

  const dragPhase = drag?.phase
  React.useEffect(() => {
    if (dragPhase !== "pending" && dragPhase !== "active") return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      const state = dragRef.current
      if (!state || (state.phase !== "pending" && state.phase !== "active")) return
      event.preventDefault()
      cancelActiveDrag()
    }
    // Fallbacks for endings the element handlers can miss: a mouse
    // release outside the grid before capture is taken (pending), or a
    // window blur (Alt-Tab) mid-drag. The element handlers run first in
    // bubble order and update dragRef synchronously, so these only act
    // when the drag is still pending/active for the same pointer.
    const onWindowPointerUp = (event: PointerEvent) => {
      const state = dragRef.current
      if (!state || event.pointerId !== state.pointerId) return
      if (state.phase !== "pending" && state.phase !== "active") return
      handleDragPointerUp(
        event as unknown as React.PointerEvent<HTMLElement>,
      )
    }
    const onWindowPointerCancel = (event: PointerEvent) => {
      const state = dragRef.current
      if (!state || event.pointerId !== state.pointerId) return
      if (state.phase !== "pending" && state.phase !== "active") return
      handleDragPointerCancel(
        event as unknown as React.PointerEvent<HTMLElement>,
      )
    }
    const onWindowBlur = () => {
      const state = dragRef.current
      if (!state || (state.phase !== "pending" && state.phase !== "active")) return
      cancelActiveDrag()
    }
    const onWindowResize = () => {
      columnRectCacheRef.current = null
      autoScrollRectRef.current = null
    }
    window.addEventListener("keydown", onKeyDown)
    window.addEventListener("pointerup", onWindowPointerUp)
    window.addEventListener("pointercancel", onWindowPointerCancel)
    window.addEventListener("blur", onWindowBlur)
    window.addEventListener("resize", onWindowResize)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("pointerup", onWindowPointerUp)
      window.removeEventListener("pointercancel", onWindowPointerCancel)
      window.removeEventListener("blur", onWindowBlur)
      window.removeEventListener("resize", onWindowResize)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragPhase])


  const handleAppointmentClick = (
    appointment: CalendarAppointment,
    event: React.MouseEvent,
  ) => {
    void event
    const suppressed = suppressClickRef.current
    if (suppressed?.kind === "appointment" && suppressed.id === appointment.id) {
      suppressClickRef.current = null
      return
    }
    if (dragRef.current && !dragRef.current.activated) {
      clearHoldTimer()
      setDragBoth(null)
    }
    onSelect(appointment)
  }

  const handleSlotClick = (date: string, time: string) => {
    const suppressed = suppressClickRef.current
    if (suppressed?.kind === "slot") {
      suppressClickRef.current = null
      return
    }
    if (
      dragRef.current &&
      !dragRef.current.activated &&
      dragRef.current.mode === "create-select"
    ) {
      clearHoldTimer()
      setDragBoth(null)
    }
    onCreate(date, time)
  }

  const dragReasonShortLabel = (reason: DragInvalidReason | null) => {
    switch (reason) {
      case "past":
        return "In the past"
      case "overlap":
        return "Overlaps another appointment"
      case "outside-hours":
        return "Outside clinic hours"
      case "too-short":
        return "Too short"
      case "cross-midnight":
        return "Past midnight"
      default:
        return "Unavailable"
    }
  }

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
  }, [days, nowMinutes, openingMinutes, todayStr, PIXELS_PER_MINUTE])

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-surface">
      <div
        ref={scrollContainerRef}
        className="calendar-time-scroll min-h-0 flex-1 overflow-auto"
      >
        <div
          ref={gridContentRef}
          className={cn(view === "day" ? "min-w-0" : "min-w-[760px]")}
        >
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
            {(view === "day" ? [days[0]] : days).map((day, columnIndex) => {
              const key = dateKey(day)
              const dayAppointments = appointmentsByDate.get(key) ?? []
              const showNow =
                key === todayStr &&
                nowMinutes >= openingMinutes &&
                nowMinutes <= closingMinutes
              const positionedAppointments = positionAppointments(
                dayAppointments,
                PIXELS_PER_MINUTE,
                openingMinutes,
                closingMinutes,
              )
              const dragAppointmentId =
                drag && drag.phase !== "pending" ? drag.appointment?.id : undefined
              return (
                <div
                  key={key}
                  data-date={key}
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
                          onPointerDown={(event) =>
                            handleSlotPointerDown(event, key, slotMinutes)
                          }
                          onPointerMove={handleDragPointerMove}
                          onPointerUp={handleDragPointerUp}
                          onPointerCancel={handleDragPointerCancel}
                          onClick={() => handleSlotClick(key, time)}
                          aria-label={`New appointment ${format(day, "EEEE, MMMM d")} at ${formatMinutes12h(slotMinutes)}`}
                          className={cn(
                            "absolute inset-x-0 z-0 select-none border-b border-dashed border-border/40 transition-colors duration-150 hover:bg-primary/[0.08] focus-visible:bg-primary/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent",
                            drag?.mode === "create-select" &&
                              drag.phase === "active"
                              ? "touch-none"
                              : view === "day"
                                ? "touch-pan-y"
                                : // Week view scrolls horizontally inside the
                                  // overflow container; pan-y alone would
                                  // block touch horizontal scrolling from
                                  // the grid surface.
                                  "touch-auto",
                          )}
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
                  {dragAppointmentId &&
                    drag?.originDate === key &&
                    positionedAppointments.map((pos) =>
                      pos.appointment.id === dragAppointmentId ? (
                        <div
                          key={`drag-placeholder-${pos.appointment.id}`}
                          aria-hidden="true"
                          className="pointer-events-none absolute z-[15] rounded-md border border-dashed border-border-strong bg-muted/50"
                          style={{
                            top: pos.top,
                            height: pos.height,
                            left: `calc(${(pos.lane * 100) / pos.laneCount}% + 3px)`,
                            width: `calc(${100 / pos.laneCount}% - 6px)`,
                          }}
                        />
                      ) : null,
                    )}
                  {drag &&
                    drag.phase !== "pending" &&
                    drag.mode !== "resize-start" &&
                    drag.mode !== "resize-end" &&
                    drag.targetDate === key && (
                      <div
                        aria-hidden="true"
                        className={cn(
                          "pointer-events-none absolute right-1.5 left-1.5 z-20 rounded-md border border-dashed",
                          drag.valid
                            ? "border-primary bg-primary/10"
                            : "border-destructive bg-destructive/10",
                        )}
                        style={{
                          top:
                            (drag.targetStart - openingMinutes) *
                              PIXELS_PER_MINUTE +
                            2,
                          height: Math.max(
                            18,
                            (drag.targetEnd - drag.targetStart) *
                              PIXELS_PER_MINUTE -
                              4,
                          ),
                        }}
                      >
                        <span
                          className={cn(
                            "absolute top-1 left-1.5 flex flex-wrap gap-x-1 text-[10px] font-semibold tabular-nums",
                            !drag.valid && "text-destructive",
                          )}
                        >
                          {formatMinutes12h(drag.targetStart)}–
                          {formatMinutes12h(drag.targetEnd)} ·{" "}
                          {formatDragDuration(drag.targetEnd - drag.targetStart)}
                          {!drag.valid && (
                            <span>· {dragReasonShortLabel(drag.invalidReason)}</span>
                          )}
                        </span>
                      </div>
                    )}
                  {positionedAppointments.map(
                    ({ appointment, top, height, lane, laneCount }) => {
                      const status = getStatusMeta(appointment.status)
                      const laneWidth = 100 / laneCount
                      const eligible =
                        canDragAppointments &&
                        isCalendarAppointmentDraggable(
                          appointment,
                          dragEligibilityNowMs,
                        )
                      const isDragged =
                        drag?.appointment?.id === appointment.id &&
                        drag.phase !== "pending"
                      let dragTop = top
                      let dragHeight = height
                      let dragTransform: string | undefined
                      let dragTransition: string | undefined
                      if (isDragged && drag) {
                        if (
                          drag.mode === "resize-end" &&
                          (drag.phase === "active" || drag.phase === "settling")
                        ) {
                          dragHeight = Math.max(
                            18,
                            (drag.targetEnd - drag.targetStart) *
                              PIXELS_PER_MINUTE -
                              4,
                          )
                        } else if (
                          drag.mode === "resize-start" &&
                          (drag.phase === "active" || drag.phase === "settling")
                        ) {
                          dragTop =
                            (drag.targetStart - openingMinutes) *
                              PIXELS_PER_MINUTE +
                            2
                          dragHeight = Math.max(
                            18,
                            (drag.targetEnd - drag.targetStart) *
                              PIXELS_PER_MINUTE -
                              4,
                          )
                        }
                        if (drag.mode === "move") {
                          if (drag.phase === "active") {
                            dragTransform = `translate(${pointerDeltaRef.current.dx}px, ${pointerDeltaRef.current.dy}px)`
                            dragTransition = "none"
                          } else if (drag.phase === "settling" || drag.phase === "snapback") {
                            // The drop handler now resolves only after
                            // the refreshed range settles, so the
                            // refetched row may already render at the
                            // target while this drag is still settling.
                            // Applying the snap offset on top of the
                            // true position would overshoot; render at
                            // the row's own position with no transition.
                            const rowRange = appointmentRangeMinutes(appointment)
                            const rowAtDragTarget =
                              appointment.date === drag.targetDate &&
                              rowRange.startMinutes === drag.targetStart &&
                              rowRange.endMinutes === drag.targetEnd
                            if (rowAtDragTarget && drag.phase === "settling") {
                              dragTransition = "none"
                            } else if (drag.phase === "settling") {
                              dragTransform = `translate(${drag.snapDx}px, ${drag.snapDy}px)`
                              // JS-driven spatial settle: no travel at all
                              // under reduced motion (the global guard only
                              // shortens CSS transitions to 60ms).
                              if (prefersReducedMotion())
                                dragTransition = "none"
                            } else {
                              dragTransform = "translate(0px, 0px)"
                              if (prefersReducedMotion() || rowAtDragTarget)
                                dragTransition = "none"
                            }
                          }
                        }
                      }
                      return (
                        <AppointmentEventActions
                          key={appointment.id}
                          appointment={appointment}
                          caps={appointmentActions ?? {}}
                          nowMs={dragEligibilityNowMs}
                          hideChrome={isDragged || !appointmentActions}
                          showHoverCard={Boolean(appointmentActions)}
                          hoverCardAlignEnd={
                            // Last TWO week columns: at the grid's
                            // minimum width the second-to-last column's
                            // left-anchored 224px card also overruns
                            // the content's right edge.
                            view === "week" && columnIndex >= days.length - 2
                          }
                          hoverCardPlacement={
                            // Near the opening edge the above-card
                            // would clip past the scroll content top.
                            top < 180 * pixelsPerMinuteScale ? "below" : "above"
                          }
                          className={cn("absolute z-10", isDragged && "z-30")}
                          style={{
                            top: dragTop,
                            height: dragHeight,
                            left: `calc(${lane * laneWidth}% + 3px)`,
                            width: `calc(${laneWidth}% - 6px)`,
                          }}
                        >
                        <button
                          type="button"
                          data-appointment-id={appointment.id}
                          onPointerDown={(event) =>
                            handleAppointmentPointerDown(event, appointment, "move")
                          }
                          onPointerMove={handleDragPointerMove}
                          onPointerUp={handleDragPointerUp}
                          onPointerCancel={handleDragPointerCancel}
                          onClick={(event) =>
                            handleAppointmentClick(appointment, event)
                          }
                          aria-label={`${appointment.patient_name}, ${appointment.timeLabel} to ${appointment.endLabel}, ${status.label}`}
                          className={cn(
                            "group relative flex h-full w-full flex-col items-start overflow-hidden rounded-md border-l-[3px] px-2 py-1 text-left text-xs leading-tight shadow-elev-1 transition-[background-color,box-shadow,transform] duration-150 ease-[var(--ease-out)] hover:-translate-y-px hover:shadow-elev-2 hover:brightness-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:hover:translate-y-0",
                            status.tone,
                            appointment.id === selectedAppointmentId &&
                              "ring-2 ring-primary ring-offset-1",
                            appointment.id === highlightedAppointmentId &&
                              "bg-primary/15 ring-2 ring-primary ring-offset-1",
                            eligible &&
                              (view === "day"
                                ? "cursor-grab touch-pan-y select-none"
                                : "cursor-grab touch-auto select-none"),
                            isDragged && "z-30 shadow-elev-3 select-none",
                            // Hover must never move the dragged element
                            // (ux-motion #9); the 1px hover lift is
                            // neutralised for every drag mode/phase.
                            isDragged && "hover:translate-y-0",
                            isDragged &&
                              drag?.phase === "active" &&
                              "touch-none",
                            isDragged &&
                              drag?.phase === "active" &&
                              drag.mode === "move" &&
                              "cursor-grabbing",
                            isDragged &&
                              drag &&
                              !drag.valid &&
                              (drag.mode === "resize-start" ||
                                drag.mode === "resize-end") &&
                              "ring-2 ring-destructive ring-offset-1",
                          )}
                          style={{
                            borderLeftColor: status.fg,
                            boxShadow: `0 1px 1px rgb(39 45 53 / 0.08), inset 0 0 0 1px color-mix(in srgb, ${status.fg} 32%, transparent)`,
                            ...(dragTransform ? { transform: dragTransform } : {}),
                            ...(dragTransition ? { transition: dragTransition } : {}),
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
                          {/*
                            Resize handles are pointer-only aria-hidden
                            spans (not nested interactives/focusables
                            inside the event button). Keyboard and
                            switch users change times via the same edit
                            dialog: focus the event, then Reschedule/Edit
                            (overflow menu) or View details → Reschedule /
                            edit. Touch users get the same dialog path
                            from the always-visible overflow button.
                          */}
                          {eligible && height >= 28 && (
                            <>
                              <span
                                aria-hidden="true"
                                data-resize-handle="start"
                                onPointerDown={(event) => {
                                  event.stopPropagation()
                                  handleAppointmentPointerDown(
                                    event,
                                    appointment,
                                    "resize-start",
                                  )
                                }}
                                className={cn(
                                  "absolute inset-x-0 top-0 z-20 flex h-3 cursor-ns-resize items-start justify-center opacity-40 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100",
                                  // Match the event/slot touch-action per
                                  // view: pan-y in day view, free pan
                                  // (incl. horizontal container scroll)
                                  // in week view; touch-none once active.
                                  view === "day" ? "touch-pan-y" : "touch-auto",
                                  // Coarse pointers get a taller grab
                                  // strip once the event is tall enough
                                  // that a >=24px move strip remains
                                  // (24px strip on >=72px events, 16px
                                  // on >=56px); at the 44px minimum
                                  // event height the 12px strips are the
                                  // accepted trade-off vs. move area —
                                  // duration stays editable in the dialog.
                                  height >= 72
                                    ? "pointer-coarse:h-6"
                                    : height >= 56
                                      ? "pointer-coarse:h-4"
                                      : undefined,
                                  isDragged &&
                                    drag?.mode === "resize-start" &&
                                    drag.phase === "active" &&
                                    "touch-none opacity-100",
                                )}
                              >
                                <span className="mt-[3px] block h-[3px] w-8 rounded-full bg-current opacity-70" />
                              </span>
                              <span
                                aria-hidden="true"
                                data-resize-handle="end"
                                onPointerDown={(event) => {
                                  event.stopPropagation()
                                  handleAppointmentPointerDown(
                                    event,
                                    appointment,
                                    "resize-end",
                                  )
                                }}
                                className={cn(
                                  "absolute inset-x-0 bottom-0 z-20 flex h-3 cursor-ns-resize items-end justify-center opacity-40 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100",
                                  view === "day" ? "touch-pan-y" : "touch-auto",
                                  height >= 72
                                    ? "pointer-coarse:h-6"
                                    : height >= 56
                                      ? "pointer-coarse:h-4"
                                      : undefined,
                                  isDragged &&
                                    drag?.mode === "resize-end" &&
                                    drag.phase === "active" &&
                                    "touch-none opacity-100",
                                )}
                              >
                                <span className="mb-[3px] block h-[3px] w-8 rounded-full bg-current opacity-70" />
                              </span>
                            </>
                          )}
                          {isDragged &&
                            drag &&
                            (drag.mode === "resize-start" ||
                              drag.mode === "resize-end") &&
                            (drag.phase === "active" ||
                              drag.phase === "settling") && (
                              <span
                                className={cn(
                                  "pointer-events-none absolute inset-x-1 bottom-1 z-20 truncate text-[10px] font-semibold tabular-nums",
                                  !drag.valid && "text-destructive",
                                )}
                              >
                                {formatMinutes12h(drag.targetStart)}–
                                {formatMinutes12h(drag.targetEnd)} ·{" "}
                                {formatDragDuration(
                                  drag.targetEnd - drag.targetStart,
                                )}
                                {!drag.valid &&
                                  ` · ${dragReasonShortLabel(drag.invalidReason)}`}
                              </span>
                            )}
                        </button>
                        </AppointmentEventActions>
                      )
                    },
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <span aria-live="polite" className="sr-only">
        {announcement}
      </span>
      {showNowLine && !nowLineVisible && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={jumpToNow}
          aria-label="Jump to current time"
          className="absolute right-3 bottom-3 z-30 shadow-elev-3 pointer-coarse:min-h-11"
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
