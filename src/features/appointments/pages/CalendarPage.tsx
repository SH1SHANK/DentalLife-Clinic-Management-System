import * as React from "react"
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  formatCalendarDate as format,
  getTodayInKolkata,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from "@/shared/lib/date"
import { currentDate, currentEpochMs } from "@/shared/lib/date"
import {
  CalendarDays,
  CalendarPlus,
  Check,
  ClipboardList,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ListFilter,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { useSearchParams } from "react-router"
import { Button } from "@/shared/ui/primitives/button"
import { Dialog, DialogContent } from "@/shared/ui/primitives/dialog"
import { haptic } from "@/shared/lib/haptics"
import {
  AppointmentDialog,
  type AppointmentPatientOption,
  type SavedAppointmentInfo,
} from "@/features/appointments/components/AppointmentDialog"
import { AppointmentResolveDialog } from "@/features/appointments/components/AppointmentResolveDialog"
import {
  ClinicalVisitDialog,
  type ConsultationPatient,
} from "@/features/clinical-records"
import {
  AppointmentDetailsContent,
  AppointmentDetailsDialog,
  MobileMonthCalendar,
  MonthCalendar,
  TimeGrid,
  dateKey,
  localDate,
} from "@/features/appointments/components/CalendarViews"
import { getStatusMeta, isPastDueAppointment } from "@/features/appointments/api/status"
import { Calendar } from "@/shared/ui/primitives/calendar"
import { Input } from "@/shared/ui/primitives/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/ui/composites"
import { EmptyState } from "@/shared/ui/composites/empty-state"
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/primitives/toggle-group"
import { useShellHeader } from "@/shared/ui/shell"
import {
  listAppointmentsInRange,
  listMonthAppointmentDates,
  retryInvitation,
  transitionAppointmentStatus,
  type AppointmentStatus,
  type NormalizedAppointment as CalendarAppointment,
} from "@/features/appointments/api/appointments"
import { isSupabaseConfigured } from "@/shared/config/env"
import { useAuth } from "@/features/auth"
import { useClinicSettings } from "@/features/settings"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { appointmentsKeys, appointmentsPolicy } from "@/features/appointments/api/query-keys"
import {
  applyAppointmentStatus,
  createStatusPatchTracker,
  rollbackAppointmentStatus,
} from "@/features/appointments/api/optimistic-status"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { getWorkspacePreferences, setWorkspacePreference } from "@/shared/lib/preferences"
import { trackCriticalOperation } from "@/shared/lib/critical-operations"
import { cn } from "@/shared/lib/utils"

type CalendarView = "day" | "week" | "month" | "agenda"

const EMPTY_APPOINTMENTS: CalendarAppointment[] = []

function rangeLabel(view: CalendarView, days: Date[]) {
  if (view === "month")
    return format(
      days[days.length > 0 ? Math.floor(days.length / 2) : 0],
      "MMMM yyyy",
    )
  const first = days[0]
  const last = days[days.length - 1]
  // Agenda is anchored at the selected date (list runs forward from it),
  // so its label names that date rather than a week range.
  if (view === "day" || view === "agenda")
    return format(first, "EEEE, MMMM d, yyyy")
  if (isSameMonth(first, last)) {
    return `${format(first, "MMMM d")}–${format(last, "d, yyyy")}`
  }
  return `${format(first, "MMM d")} – ${format(last, "MMM d, yyyy")}`
}

const STATUS_FILTERS = [
  { id: "scheduled", label: "Scheduled", dot: "bg-primary" },
  { id: "completed", label: "Completed", dot: "bg-[var(--status-completed-fg)]" },
  { id: "cancelled", label: "Cancelled", dot: "bg-[var(--status-cancelled-fg)]" },
  { id: "no_show", label: "No show", dot: "bg-text-muted" },
  { id: "pastdue", label: "Past due", dot: "bg-warning" },
] as const

function StatusFilterList({
  hidden,
  counts,
  onToggle,
  onReset,
}: {
  hidden: Set<string>
  counts: Record<string, number>
  onToggle: (status: string) => void
  onReset: () => void
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">Status filters</h3>
        {hidden.size > 0 && (
          <button
            type="button"
            onClick={onReset}
            className="text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Reset filters
          </button>
        )}
      </div>
      <ul className="mt-2 space-y-1">
        {STATUS_FILTERS.map((item) => {
          const isHidden = hidden.has(item.id)
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={!isHidden}
                onClick={() => onToggle(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isHidden ? "text-text-muted opacity-60" : "text-foreground"
                }`}
              >
                <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${item.dot}`} />
                <span className="flex-1">{item.label}</span>
                <span className="text-xs text-text-muted tabular-nums">
                  {counts[item.id] ?? 0}
                </span>
                {!isHidden && <Check aria-hidden="true" className="size-4 text-primary" />}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function AgendaList({
  days,
  appointmentsByDate,
  selectedAppointmentId,
  highlightedAppointmentId,
  onSelect,
  onGoToday,
  onCreate,
}: {
  days: Date[]
  appointmentsByDate: Map<string, CalendarAppointment[]>
  selectedAppointmentId: string | null
  highlightedAppointmentId?: string | null
  onSelect: (appointment: CalendarAppointment) => void
  onGoToday: () => void
  onCreate: () => void
}) {
  const nowMs = currentEpochMs()
  const total = days.reduce(
    (sum, day) => sum + (appointmentsByDate.get(dateKey(day))?.length ?? 0),
    0,
  )
  if (total === 0) {
    const first = days[0]
    const last = days[days.length - 1]
    return (
      <EmptyState
        variant="full"
        className="min-h-0 flex-1 rounded-lg border border-border bg-surface"
        icon={<CalendarDays aria-hidden="true" className="size-6" />}
        title="A little breathing room."
        description={
          first && last
            ? `No appointments from ${format(first, "MMM d")} to ${format(last, "MMM d")}. Try another date, or book a new appointment.`
            : "No appointments in this period. Try another date, or book a new appointment."
        }
        action={
          <Button type="button" variant="secondary" size="sm" onClick={onCreate}>
            <CalendarPlus aria-hidden="true" /> New appointment
          </Button>
        }
        secondaryAction={
          <Button type="button" variant="outline" size="sm" onClick={onGoToday}>
            Go to today
          </Button>
        }
      />
    )
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border bg-surface">
      {days.map((day) => {
        const key = dateKey(day)
        const dayAppointments = appointmentsByDate.get(key) ?? []
        if (dayAppointments.length === 0) return null
        return (
          <section key={key} aria-label={format(day, "EEEE, MMMM d")}>
            <h3 className="sticky top-0 z-10 flex items-baseline gap-2 border-b border-border bg-surface-low/80 px-3 py-2 text-sm font-semibold backdrop-blur">
              {format(day, "EEEE, MMMM d")}
              <span className="text-xs font-normal text-text-muted tabular-nums">
                {dayAppointments.length} appointment{dayAppointments.length === 1 ? "" : "s"}
              </span>
            </h3>
            <ul className="divide-y divide-border">
              {dayAppointments.map((appointment) => {
                const meta = getStatusMeta(appointment.status)
                const pastDue =
                  appointment.status === "scheduled" &&
                  new Date(appointment.end_at).getTime() <= nowMs
                return (
                  <li key={appointment.id}>
                    <button
                      type="button"
                      data-appointment-id={appointment.id}
                      onClick={() => onSelect(appointment)}
                      aria-pressed={appointment.id === selectedAppointmentId}
                      className={`flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left transition-colors hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        appointment.id === highlightedAppointmentId
                          ? "bg-primary/15 ring-2 ring-primary ring-inset"
                          : appointment.id === selectedAppointmentId
                            ? "bg-primary-soft/60"
                            : pastDue
                              ? "bg-warning-soft"
                              : ""
                      }`}
                    >
                      <span className="w-[4.5rem] shrink-0 text-sm font-semibold tabular-nums">
                        {appointment.timeLabel}
                      </span>
                      <span className="min-w-0 flex-[1_1_180px]">
                        <span className="block truncate text-sm font-medium">
                          {appointment.patient_name}
                          <span className="ml-2 text-xs font-normal text-text-muted tabular-nums">
                            {appointment.patient_op}
                          </span>
                        </span>
                        <span className="block truncate text-[13px] text-text-muted">
                          {appointment.reason || "No reason recorded"}
                        </span>
                      </span>
                      {pastDue && (
                        <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning-text">
                          Past due
                        </span>
                      )}
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
                          meta.tone,
                        )}
                      >
                        {meta.label}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

function DailyAgendaPanel({
  date,
  appointments,
  selectedAppointmentId,
  highlightedAppointmentId,
  onSelect,
  className,
}: {
  date: Date
  appointments: CalendarAppointment[]
  selectedAppointmentId: string | null
  highlightedAppointmentId?: string | null
  onSelect: (appointment: CalendarAppointment) => void
  className?: string
}) {
  const nowMs = currentEpochMs()
  const dayAppointments = appointments
    .filter((a) => a.date === dateKey(date))
    .sort((a, b) => a.start_at.localeCompare(b.start_at))
  const groups: { id: string; label: string; items: CalendarAppointment[] }[] = [
    {
      id: "attention",
      label: "Needs attention",
      items: dayAppointments.filter(
        (a) => a.status === "scheduled" && new Date(a.end_at).getTime() <= nowMs,
      ),
    },
    {
      id: "upcoming",
      label: "Upcoming",
      items: dayAppointments.filter(
        (a) => a.status === "scheduled" && new Date(a.end_at).getTime() > nowMs,
      ),
    },
    {
      id: "completed",
      label: "Completed",
      items: dayAppointments.filter((a) => a.status === "completed"),
    },
    {
      id: "other",
      label: "Other",
      items: dayAppointments.filter(
        (a) => a.status === "cancelled" || a.status === "no_show",
      ),
    },
  ]
  return (
    <aside
      aria-label="Daily agenda"
      className={className ?? "hidden w-[320px] shrink-0 overflow-y-auto border-l border-border p-4 lg:block"}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-heading text-base font-semibold">
          {format(date, "EEEE, MMM d")}
        </h3>
        <span className="text-xs text-text-muted tabular-nums">
          {dayAppointments.length} appointment{dayAppointments.length === 1 ? "" : "s"}
        </span>
      </div>
      {dayAppointments.length === 0 ? (
        <p className="mt-4 text-sm text-text-muted">
          Nothing scheduled for this day. Click a time slot to book.
        </p>
      ) : (
        groups.map(
          (group) =>
            group.items.length > 0 && (
              <section key={group.id} className="mt-4" aria-label={group.label}>
                <h4
                  className={`text-xs font-semibold tracking-wide uppercase ${
                    group.id === "attention" ? "text-warning-text" : "text-text-muted"
                  }`}
                >
                  {group.label}
                </h4>
                <ul className="mt-1.5 space-y-1">
                  {group.items.map((appointment) => {
                    const meta = getStatusMeta(appointment.status)
                    return (
                      <li key={appointment.id}>
                        <button
                          type="button"
                          data-appointment-id={appointment.id}
                          onClick={() => onSelect(appointment)}
                          aria-pressed={appointment.id === selectedAppointmentId}
                          className={`flex w-full items-center gap-2.5 rounded-md border-l-[3px] px-2.5 py-2 text-left transition-colors hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            appointment.id === highlightedAppointmentId
                              ? "bg-primary/15 ring-2 ring-primary ring-inset"
                              : appointment.id === selectedAppointmentId
                                ? "bg-primary-soft/70"
                                : "bg-surface-low/50"
                          }`}
                          style={{ borderLeftColor: meta.fg }}
                        >
                          <span className="w-14 shrink-0 text-[13px] font-semibold tabular-nums">
                            {appointment.timeLabel}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">
                              {appointment.patient_name}
                            </span>
                            <span className="block truncate text-xs text-text-muted">
                              {appointment.reason || meta.label}
                            </span>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ),
        )
      )}
    </aside>
  )
}


function MonthYearSelector({
  cursorDate,
  todayStr,
  onSelectMonth,
}: {
  cursorDate: Date
  todayStr: string
  onSelectMonth: (date: Date) => void
}) {
  const [year, setYear] = React.useState(cursorDate.getFullYear())
  const now = currentDate()
  const monthNames = Array.from({ length: 12 }, (_, m) =>
    new Intl.DateTimeFormat("en-IN", { month: "short" }).format(
      new Date(2026, m, 1),
    ),
  )
  return (
    <div className="w-[280px] p-3">
      <div className="flex items-center justify-between">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Previous year"
          onClick={() => setYear((y) => y - 1)}
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
        </Button>
        <span className="font-heading text-base font-semibold tabular-nums">
          {year}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Next year"
          onClick={() => setYear((y) => y + 1)}
        >
          <ChevronRight aria-hidden="true" className="size-4" />
        </Button>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {monthNames.map((name, m) => {
          const isSelected =
            year === cursorDate.getFullYear() && m === cursorDate.getMonth()
          const isCurrent =
            year === now.getFullYear() && m === now.getMonth()
          return (
            <button
              key={name}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelectMonth(new Date(year, m, 1, 12))}
              className={`flex h-10 items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isSelected
                  ? "bg-primary text-primary-foreground"
                  : "text-foreground hover:bg-hover-subtle"
              } ${isCurrent && !isSelected ? "ring-1 ring-primary/50" : ""}`}
            >
              {name}
            </button>
          )
        })}
      </div>
      <p className="mt-2 text-center text-[11px] text-text-muted">
        Today: {format(new Date(`${todayStr}T12:00:00`), "MMMM yyyy")}
      </p>
    </div>
  )
}

export function CalendarPage() {
  const todayStr = getTodayInKolkata()
  const today = React.useMemo(() => localDate(todayStr), [todayStr])
  const { state: authState, can } = useAuth()
  const { settings: clinicSettings } = useClinicSettings()
  const canStartVisit = can("patients.manage")
  const userId = authState.status === "ready" ? authState.userId : "anonymous"
  // Workspace state (13.4): view mode is a non-sensitive persistent
  // preference; the cursor date is session-scoped per signed-in user.
  const [cursorDate, setCursorDate] = React.useState<Date>(() => {
    try {
      const raw = window.sessionStorage.getItem(`dentallife:calendar-date:${userId}`)
      if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return localDate(raw)
    } catch {
      // Ignore storage access errors.
    }
    return today
  })
  const [miniMonth, setMiniMonth] = React.useState<Date>(cursorDate)
  const [view, setView] = React.useState<CalendarView>(() => {
    const stored = getWorkspacePreferences().calendarView
    if (stored) return stored
    // Phones default to Agenda (readable list) when no view was saved.
    return window.matchMedia("(max-width: 639px)").matches ? "agenda" : "week"
  })
  React.useEffect(() => {
    setWorkspacePreference("calendarView", view)
  }, [view])
  React.useEffect(() => {
    try {
      window.sessionStorage.setItem(
        `dentallife:calendar-date:${userId}`,
        dateKey(cursorDate),
      )
    } catch {
      // Ignore storage access errors.
    }
  }, [cursorDate, userId])
  const [sidebarOpen, setSidebarOpen] = React.useState(false)
  const queryClient = useQueryClient()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const savingStatusRef = React.useRef(false)
  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [dialogDate, setDialogDate] = React.useState(todayStr)
  const [dialogTime, setDialogTime] = React.useState<string | undefined>()
  const [editingAppointment, setEditingAppointment] =
    React.useState<CalendarAppointment | null>(null)
  const [selectedAppointmentId, setSelectedAppointmentId] =
    React.useState<string | null>(null)
  const [highlightedAppointmentId, setHighlightedAppointmentId] =
    React.useState<string | null>(null)
  const [pendingLanding, setPendingLanding] = React.useState<{
    appointmentId: string | null
    date: string
    invitationFailed: boolean
    wasEditing: boolean
    suppressToast?: boolean
  } | null>(null)
  const [consultationAppt, setConsultationAppt] =
    React.useState<CalendarAppointment | null>(null)
  const [resolveAppt, setResolveAppt] =
    React.useState<CalendarAppointment | null>(null)
  const [prefillPatient, setPrefillPatient] =
    React.useState<AppointmentPatientOption | null>(null)
  const [savingStatus, setSavingStatus] = React.useState(false)
  const [retryingInvitation, setRetryingInvitation] = React.useState(false)
  const [retryingFailed, setRetryingFailed] = React.useState(false)
  const [search, setSearch] = React.useState("")
  const [hiddenStatuses, setHiddenStatuses] = React.useState<Set<string>>(
    () => new Set(),
  )
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] =
    React.useState<boolean>(() => {
      try {
        return window.localStorage.getItem("dentallife:calendar-sidebar-collapsed") === "1"
      } catch {
        return false
      }
    })
  const [datePickerOpen, setDatePickerOpen] = React.useState(false)
  const [searchOpen, setSearchOpen] = React.useState(false)
  const [agendaOpen, setAgendaOpen] = React.useState(false)
  const [isDesktop, setIsDesktop] = React.useState(
    () => typeof window !== "undefined" && window.matchMedia("(min-width: 1280px)").matches,
  )
  const [isMobileViewport, setIsMobileViewport] = React.useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 639px)").matches,
  )
  React.useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)")
    const onChange = () => setIsMobileViewport(mq.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])
  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)")
    const onChange = () => setIsDesktop(mq.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])

  const visibleDays = React.useMemo(() => {
    if (view === "day") return [cursorDate]
    // Agenda lists appointments forward from the selected date (a full
    // calendar date), not the Mon-Sun week containing it.
    if (view === "agenda") {
      return eachDayOfInterval({
        start: cursorDate,
        end: addDays(cursorDate, 13),
      })
    }
    if (view === "week") {
      return eachDayOfInterval({
        start: startOfWeek(cursorDate, { weekStartsOn: 1 }),
        end: endOfWeek(cursorDate, { weekStartsOn: 1 }),
      })
    }
    return eachDayOfInterval({
      start: startOfWeek(startOfMonth(cursorDate), { weekStartsOn: 1 }),
      end: endOfWeek(endOfMonth(cursorDate), { weekStartsOn: 1 }),
    })
  }, [cursorDate, view])

  const rangeStart = dateKey(visibleDays[0])
  const rangeEnd = dateKey(addDays(visibleDays[visibleDays.length - 1], 1))

  const appointmentsQuery = useQuery({
    queryKey: appointmentsKeys.range(identity, rangeStart, rangeEnd),
    queryFn: () => {
      if (!isSupabaseConfigured) throw new Error("Database client is not configured.")
      return listAppointmentsInRange(rangeStart, rangeEnd)
    },
    enabled: authState.status === "ready",
    placeholderData: (previous) => previous,
    ...appointmentsPolicy,
  })
  const appointments = appointmentsQuery.data ?? EMPTY_APPOINTMENTS
  // Derived from the query data so the details dialog always shows the
  // latest invitation status after a retry or refresh.
  const selectedAppointment =
    appointments.find((appointment) => appointment.id === selectedAppointmentId) ?? null
  const failedInvites = React.useMemo(
    () => appointments.filter((a) => a.invitation_status === "failed"),
    [appointments],
  )
  const retryFailedInvites = async () => {
    if (retryingFailed) return
    setRetryingFailed(true)
    try {
      for (const appt of failedInvites.slice(0, 10)) {
        try {
          await retryInvitation(appt)
        } catch {
          // Keep going; the banner recounts from refreshed data.
        }
      }
    } finally {
      setRetryingFailed(false)
      fetchAppointments()
    }
  }
  const loading = appointmentsQuery.isPending
  const error = appointmentsQuery.isError
    ? appointmentsQuery.error instanceof Error
      ? appointmentsQuery.error.message
      : "Unable to load appointments."
    : null
  const fetchAppointments = React.useCallback(() => {
    void appointmentsQuery.refetch()
  }, [appointmentsQuery])

  // Warm neighbouring ranges during idle time; placeholderData keeps the
  // current range painted while the next one lands.
  React.useEffect(() => {
    if (authState.status !== "ready" || !isSupabaseConfigured) return
    const rangeDays = Math.max(
      1,
      Math.round((Date.parse(rangeEnd) - Date.parse(rangeStart)) / 86_400_000),
    )
    const shift = (iso: string, days: number) =>
      dateKey(addDays(new Date(`${iso}T00:00:00`), days))
    const warm = (fromDays: number) => {
      const from = shift(rangeStart, fromDays)
      const to = shift(rangeEnd, fromDays)
      void queryClient.prefetchQuery({
        queryKey: appointmentsKeys.range(identity, from, to),
        queryFn: () => listAppointmentsInRange(from, to),
        staleTime: appointmentsPolicy.staleTime,
      })
    }
    let cancelled = false
    const run = () => {
      if (!cancelled) {
        warm(-rangeDays)
        warm(rangeDays)
      }
    }
    const ricWindow = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (ricWindow.requestIdleCallback && ricWindow.cancelIdleCallback) {
      const id = ricWindow.requestIdleCallback(run, { timeout: 5000 })
      return () => {
        cancelled = true
        ricWindow.cancelIdleCallback?.(id)
      }
    }
    const timer = window.setTimeout(run, 2000)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [rangeStart, rangeEnd, authState.status, identity, queryClient])

  const miniMonthStart = format(startOfMonth(miniMonth), "yyyy-MM-dd")
  const miniMonthEnd = format(addDays(endOfMonth(miniMonth), 1), "yyyy-MM-dd")
  const miniMonthQuery = useQuery({
    queryKey: appointmentsKeys.monthDates(identity, miniMonthStart, miniMonthEnd),
    queryFn: () => listMonthAppointmentDates(miniMonthStart, miniMonthEnd),
    enabled: authState.status === "ready" && isSupabaseConfigured,
    ...appointmentsPolicy,
  })
  const miniMonthDates = React.useMemo(
    () => (miniMonthQuery.data ?? []).map(localDate),
    [miniMonthQuery.data],
  )

  const refreshCalendar = React.useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: appointmentsKeys.all(identity) })
  }, [identity, queryClient])

  // Confirmed landing (post-save): move the cursor to the saved date and
  // let the landing effect below highlight the appointment once the
  // refetched/filtered data settles. The dialog's own success toast is
  // suppressed for this page, so feedback is exactly one of: highlight,
  // or a single toast with a "View appointment" action.
  const landOnAppointment = React.useCallback(
    (appointmentId: string, date: string) => {
      setSearch("")
      setHiddenStatuses(new Set())
      const target = localDate(date)
      setCursorDate(target)
      setMiniMonth(target)
      setPendingLanding({
        appointmentId,
        date,
        invitationFailed: false,
        wasEditing: false,
        suppressToast: true,
      })
    },
    [],
  )

  const handleAppointmentSaved = React.useCallback(
    (saved: SavedAppointmentInfo) => {
      refreshCalendar()
      if (saved.kind === "cancel") return
      const target = localDate(saved.date)
      setCursorDate(target)
      setMiniMonth(target)
      setPendingLanding({
        appointmentId: saved.appointmentId,
        date: saved.date,
        invitationFailed: saved.invitationFailed,
        wasEditing: saved.wasEditing,
      })
    },
    [refreshCalendar],
  )

  const filteredAppointments = React.useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    const nowMs = currentEpochMs()
    return appointments.filter((appointment) => {
      if (hiddenStatuses.has(appointment.status)) return false
      if (
        hiddenStatuses.has("pastdue") &&
        isPastDueAppointment(appointment, nowMs)
      ) {
        return false
      }
      if (!query) return true
      return [
        appointment.patient_name,
        appointment.patient_op,
        appointment.reason,
        appointment.notes,
        getStatusMeta(appointment.status).label,
      ]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(query))
    })
  }, [appointments, search, hiddenStatuses])

  const toggleStatusFilter = React.useCallback((status: string) => {
    setHiddenStatuses((prev) => {
      const next = new Set(prev)
      if (next.has(status)) next.delete(status)
      else next.add(status)
      return next
    })
  }, [])

  const statusCounts = React.useMemo(() => {
    const counts: Record<string, number> = {
      scheduled: 0,
      completed: 0,
      cancelled: 0,
      no_show: 0,
      pastdue: 0,
    }
    const nowMs = currentEpochMs()
    for (const appointment of appointments) {
      counts[appointment.status] = (counts[appointment.status] ?? 0) + 1
      if (
        isPastDueAppointment(appointment, nowMs)
      ) {
        counts.pastdue++
      }
    }
    return counts
  }, [appointments])

  const selectedDayAppointments = React.useMemo(
    () => appointments.filter((a) => a.date === dateKey(cursorDate)),
    [appointments, cursorDate],
  )
  const dayCounts = React.useMemo(() => {
    const nowMs = currentEpochMs()
    return {
      total: selectedDayAppointments.length,
      upcoming: selectedDayAppointments.filter(
        (a) => a.status === "scheduled" && new Date(a.end_at).getTime() > nowMs,
      ).length,
      completed: selectedDayAppointments.filter((a) => a.status === "completed").length,
      cancelled: selectedDayAppointments.filter((a) => a.status === "cancelled").length,
      noShow: selectedDayAppointments.filter((a) => a.status === "no_show").length,
      pastdue: selectedDayAppointments.filter((a) =>
        isPastDueAppointment(a, nowMs),
      ).length,
      // Completed appointments still missing their clinical documentation
      // (visit linkage is embedded in the range payload).
      noVisitRecorded: selectedDayAppointments.filter(
        (a) => a.status === "completed" && !a.visit_id,
      ).length,
    }
  }, [selectedDayAppointments])
  const nextForSelectedDay = React.useMemo(() => {
    const nowMs = currentEpochMs()
    const scheduled = selectedDayAppointments
      .filter((a) => a.status === "scheduled")
      .sort((a, b) => a.start_at.localeCompare(b.start_at))
    return (
      scheduled.find((a) => new Date(a.start_at).getTime() >= nowMs) ??
      scheduled[0] ??
      null
    )
  }, [selectedDayAppointments])

  const filteredByDate = React.useMemo(() => {
    const byDate = new Map<string, CalendarAppointment[]>()
    filteredAppointments.forEach((appointment) => {
      const list = byDate.get(appointment.date) ?? []
      list.push(appointment)
      byDate.set(appointment.date, list)
    })
    return byDate
  }, [filteredAppointments])

  // Resolve a pending post-save landing once the range containing the
  // saved date has settled: highlight if visible in the filtered data,
  // otherwise one compact toast whose action navigates + highlights.
  // Settles against the appointments query (external system), so the
  // decision lives in an effect rather than render.
  React.useEffect(() => {
    if (!pendingLanding) return
    // Do not decide against placeholder/pre-refetch data: while the range
    // query is fetching, its data may still be the previous range.
    if (appointmentsQuery.isFetching) return
    // Never conclude "not visible" from an errored/suspended query.
    if (appointmentsQuery.isError || authState.status !== "ready") return
    const targetId = pendingLanding.appointmentId
    const isVisible =
      targetId !== null &&
      filteredAppointments.some((appointment) => appointment.id === targetId)
    setPendingLanding(null)
    if (isVisible && targetId) {
      setHighlightedAppointmentId(targetId)
      if (pendingLanding.invitationFailed) {
        notifyError("Appointment saved. Open it in Calendar to retry the invitation.")
      }
      return
    }
    if (pendingLanding.suppressToast) return
    const message = pendingLanding.wasEditing
      ? "Appointment updated."
      : "Appointment added."
    const action = targetId
      ? {
          label: "View appointment",
          onClick: () => landOnAppointment(targetId, pendingLanding.date),
        }
      : undefined
    if (pendingLanding.invitationFailed) {
      notifyError(
        "Appointment saved. Open it in Calendar to retry the invitation.",
        action ? { action } : undefined,
      )
    } else {
      notifySuccess(message, action ? { action } : undefined)
    }
  }, [
    pendingLanding,
    appointmentsQuery.isFetching,
    appointmentsQuery.isError,
    authState.status,
    filteredAppointments,
    landOnAppointment,
  ])

  // One-shot highlight: scroll the confirmed appointment into view and
  // clear the highlight after ~2.5s. Motion respects reduced-motion.
  // Timer/scroll synchronization with the rendered grid (external DOM).
  React.useEffect(() => {
    if (!highlightedAppointmentId) return
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches
    const element = document.querySelector<HTMLElement>(
      `[data-appointment-id="${CSS.escape(highlightedAppointmentId)}"]`,
    )
    element?.scrollIntoView({
      block: "center",
      behavior: reducedMotion ? "auto" : "smooth",
    })
    const timer = window.setTimeout(() => {
      setHighlightedAppointmentId(null)
    }, 2500)
    return () => window.clearTimeout(timer)
  }, [highlightedAppointmentId])

  const [searchParams, setSearchParams] = useSearchParams()
  const handledNewAppointmentRef = React.useRef(false)
  const openCreate = (dateStr = dateKey(cursorDate), time?: string) => {
    setEditingAppointment(null)
    setPrefillPatient(null)
    setDialogDate(dateStr)
    setDialogTime(time)
    setDialogOpen(true)
  }

  // Sidebar Quick Actions deep-link: /calendar?newAppointment=1 opens booking.
  React.useEffect(() => {
    if (handledNewAppointmentRef.current) return
    // Consume the ?newAppointment=1 deep link exactly once (URL is external state).
    if (searchParams.get("newAppointment") === "1") {
      handledNewAppointmentRef.current = true
      openCreate()
      setSearchParams({}, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const openEdit = (appointment: CalendarAppointment) => {
    setSelectedAppointmentId(null)
    setPrefillPatient(null)
    setEditingAppointment(appointment)
    setDialogDate(appointment.date)
    setDialogTime(undefined)
    setDialogOpen(true)
  }

  const openStartVisit = (appointment: CalendarAppointment) => {
    setSelectedAppointmentId(null)
    setConsultationAppt(appointment)
  }

  const openBookFollowUp = (appointment: CalendarAppointment) => {
    setSelectedAppointmentId(null)
    setEditingAppointment(null)
    setPrefillPatient({
      id: appointment.patient_id,
      full_name: appointment.patient_name,
      op_number: appointment.patient_op,
      phone: appointment.patient_phone ?? null,
      email: appointment.patient_email,
    })
    setDialogDate(todayStr)
    setDialogTime(undefined)
    setDialogOpen(true)
  }

  const openFollowUpFromConsultation = (patient: ConsultationPatient) => {
    setEditingAppointment(null)
    setPrefillPatient({
      id: patient.id,
      full_name: patient.full_name,
      op_number: patient.op_number,
      phone: patient.phone,
      email: patient.email ?? null,
    })
    setDialogDate(todayStr)
    setDialogTime(undefined)
    setDialogOpen(true)
  }

  const movePeriod = (direction: -1 | 1) => {
    const move =
      view === "month" ? addMonths : view === "week" || view === "agenda" ? addWeeks : addDays
    const nextDate = move(cursorDate, direction)
    setCursorDate(nextDate)
    setMiniMonth(nextDate)
  }

  /**
   * Applies a provisional status across every cached calendar range and
   * returns a rollback that restores the exact prior snapshots. Month-marker
   * queries (string arrays) are untouched.
   */
  const [statusPatchTracker] = React.useState(createStatusPatchTracker)

  /**
   * Applies a provisional status across every cached calendar range and
   * returns a rollback. Ownership is generation-fenced (Phase 11.12 §21):
   * a newer patch for the same appointment supersedes this operation, and
   * its rollback then no-ops instead of clobbering newer state — including
   * under TanStack structural sharing, which rebuilds object identities.
   */
  const patchAppointmentStatus = React.useCallback(
    (appointmentId: string, status: AppointmentStatus) => {
      const tracker = statusPatchTracker
      const generation = tracker.begin(appointmentId)
      const snapshots = queryClient
        .getQueriesData<CalendarAppointment[]>({
          queryKey: appointmentsKeys.all(identity),
        })
        .filter(([key]) => (key as readonly string[]).includes("range"))
      for (const [key, data] of snapshots) {
        if (data) {
          queryClient.setQueryData(key, applyAppointmentStatus(data, appointmentId, status))
        }
      }
      const rollback = () => {
        if (!tracker.isCurrent(appointmentId, generation)) return
        for (const [key, snapshot] of snapshots) {
          if (!snapshot) continue
          const current = queryClient.getQueryData<CalendarAppointment[]>(key)
          if (current) {
            queryClient.setQueryData(
              key,
              rollbackAppointmentStatus(current, snapshot, appointmentId),
            )
          }
        }
      }
      return {
        rollback,
        release: () => tracker.release(appointmentId, generation),
      }
    },
    [identity, queryClient, statusPatchTracker],
  )

  const changeStatus = async (status: AppointmentStatus) => {
    if (
      !isSupabaseConfigured ||
      !selectedAppointment ||
      savingStatusRef.current
    )
      return
    savingStatusRef.current = true
    setSavingStatus(true)
    // Only the local status is provisional; refresh the invitation and
    // appointment version from the server after a successful transition.
    const patch = patchAppointmentStatus(selectedAppointment.id, status)
    const rollback = () => {
      patch.rollback()
      patch.release()
    }
    try {
      const result = await trackCriticalOperation("appointment-status", () =>
        transitionAppointmentStatus(selectedAppointment, status),
      )
      if (!result.ok) {
        rollback()
        if (result.stale) {
          notifyError("Appointment changed. Reopen it to see the latest details.")
          setSelectedAppointmentId(null)
          refreshCalendar()
        } else {
          notifyError("Could not update appointment status.", {
            description: result.message,
          })
        }
        return
      }
      patch.release()
      refreshCalendar()
      if (result.invitationFailed) {
        notifyError("Appointment cancelled. Reopen it to retry the Google cancellation.")
      } else {
        notifySuccess(`Appointment marked ${getStatusMeta(status).label.toLowerCase()}.`)
      }
      setSelectedAppointmentId(null)
    } catch {
      rollback()
      refreshCalendar()
      notifyError("Could not update appointment status.", {
        description:
          "Connection lost — the change may or may not have been saved. The calendar has been refreshed to check.",
      })
    } finally {
      savingStatusRef.current = false
      setSavingStatus(false)
    }
  }

  const handleRetryInvitation = async () => {
    if (!isSupabaseConfigured || !selectedAppointment || retryingInvitation || savingStatusRef.current) return
    setRetryingInvitation(true)
    try {
      const status = await retryInvitation(selectedAppointment)
      if (status === "sent") notifySuccess("Google accepted the invitation request. Delivery is unconfirmed.")
      else if (status === "cancelled") notifySuccess("The Google Calendar event is cancelled.")
      else if (status === "not_sent") notifyError("No invitation was sent. Check the patient's email address.")
      else if (status === "busy") notifyError("A request is already in progress. Retry in a minute.")
      else if (status === "stale") notifyError("Appointment changed. Reopen it to see the latest details.")
      else notifyError("Request failed. Check the Google Calendar connection and retry.")
    } catch {
      notifyError("Google did not confirm the request. Reopen the appointment to retry.")
    } finally {
      refreshCalendar()
      setRetryingInvitation(false)
    }
  }

  // Calendar keyboard shortcuts: arrows move period, T today, D/W/M/A views.
  // Ignored while typing in any field or while a dialog is open.
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable ||
          target.closest('[role="dialog"]'))
      ) {
        return
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault()
        movePeriod(-1)
      } else if (e.key === "ArrowRight") {
        e.preventDefault()
        movePeriod(1)
      } else if (e.key === "t" || e.key === "T") {
        setCursorDate(today)
        setMiniMonth(today)
      } else if (e.key === "d" || e.key === "D") {
        setView("day")
      } else if (e.key === "w" || e.key === "W") {
        setView("week")
      } else if (e.key === "m" || e.key === "M") {
        setView("month")
      } else if (e.key === "a" || e.key === "A") {
        setView("agenda")
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursorDate, view, today])

  useShellHeader({
    title: "Calendar",
    headerActions: (
      <Button variant="primary" size="md" onClick={() => openCreate()}>
        <Plus aria-hidden="true" />
        New appointment
      </Button>
    ),
  })

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      {/* Toolbar */}
      <div className="flex min-h-[60px] flex-wrap items-center gap-2 border-b border-border px-3 py-2 sm:px-4">
        <div className="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-auto">
          <div className="flex h-9 items-center overflow-hidden rounded-md border border-border">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Previous period"
              className="h-full rounded-none"
              onClick={() => movePeriod(-1)}
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Next period"
              className="h-full rounded-none"
              onClick={() => movePeriod(1)}
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </Button>
          </div>
          {desktopSidebarCollapsed && (
            <Button
              variant="outline"
              size="sm"
              className="hidden h-9 shrink-0 gap-1.5 rounded-md px-2.5 shadow-none transition-all duration-150 hover:border-border-strong active:scale-95 lg:inline-flex"
              aria-label="Show calendar navigation"
              title="Show calendar navigation"
              onClick={() => setDesktopSidebarCollapsed(false)}
            >
              <PanelLeftOpen aria-hidden="true" className="size-4" />
              Calendar
            </Button>
          )}
          <Popover
            open={datePickerOpen}
            onOpenChange={(open) => {
              // Always reopen on the cursor month so the picker month and
              // the selected date never drift apart.
              if (open) setMiniMonth(cursorDate)
              setDatePickerOpen(open)
            }}
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={`Jump to date, currently ${rangeLabel(view, visibleDays)}`}
                className="flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="truncate font-heading text-lg font-semibold tracking-[-0.02em] text-foreground sm:text-xl">
                  <span className="sm:hidden">
                    {view === "month"
                      ? format(visibleDays[Math.floor(visibleDays.length / 2)] ?? cursorDate, "MMM yyyy")
                      : view === "week"
                        ? `${format(visibleDays[0], "MMM d")} – ${format(visibleDays[visibleDays.length - 1], "d")}`
                        : format(visibleDays[0], "EEE, MMM d")}
                  </span>
                  <span className="hidden sm:inline">{rangeLabel(view, visibleDays)}</span>
                </span>
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto p-0">
              {view === "month" ? (
                <MonthYearSelector
                  cursorDate={cursorDate}
                  todayStr={todayStr}
                  onSelectMonth={(date) => {
                    setCursorDate(date)
                    setMiniMonth(date)
                    setDatePickerOpen(false)
                  }}
                />
              ) : (
                <>
                  <Calendar
                    mode="single"
                    weekStartsOn={1}
                    selected={cursorDate}
                    month={miniMonth}
                    onMonthChange={setMiniMonth}
                    onSelect={(date) => {
                      if (!date) return
                      setCursorDate(date)
                      setMiniMonth(date)
                      setDatePickerOpen(false)
                    }}
                    modifiers={{ hasAppointments: miniMonthDates }}
                    modifiersClassNames={{
                      hasAppointments:
                        "after:absolute after:bottom-0.5 after:left-1/2 after:size-1 after:-translate-x-1/2 after:rounded-full after:bg-primary after:content-['']",
                    }}
                    className="p-1 [--cell-size:--spacing(9)]"
                    yearRange={{
                      from: miniMonth.getFullYear() - 10,
                      to: miniMonth.getFullYear() + 10,
                    }}
                    classNames={{
                      day: "relative h-9 w-9 p-0 transition-transform duration-150 hover:scale-110",
                      today: "bg-primary/10 text-primary rounded-full",
                      selected: "bg-primary text-primary-foreground rounded-full",
                    }}
                  />
                  {view === "week" && (
                    <p className="border-t border-border px-3 py-2 text-center text-xs text-text-muted tabular-nums">
                      Week of {format(visibleDays[0], "d MMM")} –{" "}
                      {format(visibleDays[visibleDays.length - 1], "d MMM yyyy")}
                    </p>
                  )}
                </>
              )}
            </PopoverContent>
          </Popover>
        </div>

        <div className="flex basis-full flex-wrap items-center gap-2 sm:ml-auto sm:basis-auto">
          {searchOpen ? (
            <div className="relative w-56">
              <ListFilter
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-text-muted"
              />
              <Input
                autoFocus
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setSearch("")
                    setSearchOpen(false)
                  }
                }}
                placeholder="Search this period…"
                aria-label="Search appointments in this period by patient, OP number, reason or status"
                className="h-9 pl-9 pr-8"
              />
              {search && (
                <span className="absolute -bottom-5 left-1 text-[11px] whitespace-nowrap text-text-muted tabular-nums" aria-live="polite">
                  {filteredAppointments.length} in period
                </span>
              )}
              <button
                type="button"
                aria-label="Close search"
                onClick={() => {
                  setSearch("")
                  setSearchOpen(false)
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-text-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </div>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="h-9 gap-1.5"
              aria-label="Search appointments in this period"
              aria-expanded={searchOpen}
              onClick={() => setSearchOpen(true)}
            >
              <Search aria-hidden="true" className="size-4" />
              <span className="hidden xl:inline">Search</span>
            </Button>
          )}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-9 gap-1.5" aria-label="Filter appointments by status">
                <SlidersHorizontal aria-hidden="true" className="size-4" />
                <span className="hidden sm:inline">Filter</span>
                {hiddenStatuses.size > 0 && (
                  <span
                    aria-label={`${hiddenStatuses.size} filters active`}
                    className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-on-primary"
                  >
                    {hiddenStatuses.size}
                  </span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64 p-3">
              <StatusFilterList
                hidden={hiddenStatuses}
                counts={statusCounts}
                onToggle={toggleStatusFilter}
                onReset={() => setHiddenStatuses(new Set())}
              />
            </PopoverContent>
          </Popover>
          {view === "day" && (
            <Button
              variant="outline"
              size="sm"
              className="hidden h-9 gap-1.5 sm:inline-flex"
              aria-pressed={agendaOpen}
              aria-label="Toggle daily agenda"
              onClick={() => setAgendaOpen((v) => !v)}
            >
              <ClipboardList aria-hidden="true" className="size-4" />
              <span className="hidden xl:inline">Agenda</span>
            </Button>
          )}
          <ToggleGroup
            type="single"
            size="sm"
            value={view}
            onValueChange={(value) => {
              if (value === "day" || value === "week" || value === "month" || value === "agenda") {
                setView(value)
                haptic("selection")
              }
            }}
            variant="outline"
            aria-label="Calendar view"
            className="order-first flex-1 rounded-md border border-border bg-background sm:order-none sm:flex-none"
          >
            {(["day", "week", "month", "agenda"] as const).map((mode) => (
              <ToggleGroupItem
                key={mode}
                value={mode}
                className="min-h-10 flex-1 px-2.5 text-xs capitalize sm:min-h-8 sm:flex-none sm:px-3"
              >
                {mode}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button
            variant="ghost"
            size="sm"
            className="hidden sm:inline-flex lg:hidden"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen((open) => !open)}
          >
            <CalendarDays aria-hidden="true" />
            {sidebarOpen ? "Hide calendar" : "Mini calendar"}
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mx-3 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive sm:mx-4"
        >
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={fetchAppointments}>
            Retry
          </Button>
        </div>
      )}

      {failedInvites.length > 0 && (
        <div
          role="alert"
          className="mx-3 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-warning/40 bg-warning-soft/60 px-3 py-2 text-sm text-text sm:mx-4"
        >
          <span>
            {failedInvites.length} appointment{" "}
            {failedInvites.length === 1 ? "invitation" : "invitations"}{" "}
            couldn’t be confirmed with Google.
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={retryingFailed}
            onClick={() => void retryFailedInvites()}
          >
            {retryingFailed ? "Retrying…" : "Retry invitations"}
          </Button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside
          className={cn(
            "max-w-full shrink-0 overflow-hidden border-b border-border lg:border-b-0 lg:border-r transition-[width,opacity] duration-200 ease-out motion-reduce:transition-none",
            desktopSidebarCollapsed
              ? "hidden lg:block lg:w-0 lg:border-r-0 lg:opacity-0"
              : "hidden lg:block lg:w-[248px] lg:opacity-100",
            sidebarOpen && "block",
          )}
          aria-label="Calendar overview"
        >
          <div className="h-full w-[248px] max-w-full overflow-y-auto px-4 py-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">Calendar navigation</h3>
            <Button
              variant="outline"
              size="icon-sm"
              className="hidden size-8 shrink-0 rounded-md shadow-none transition-all duration-150 hover:border-border-strong active:scale-95 lg:inline-flex"
              aria-label="Hide calendar navigation"
              title="Hide calendar navigation"
              onClick={() => {
                setDesktopSidebarCollapsed(true)
                try {
                  window.localStorage.setItem("dentallife:calendar-sidebar-collapsed", "1")
                } catch {
                  // Ignore storage errors.
                }
              }}
            >
              <PanelLeftClose aria-hidden="true" className="size-4" />
            </Button>
          </div>
          <section aria-label="Mini calendar">
            <Calendar
              mode="single"
              selected={cursorDate}
              month={miniMonth}
              onMonthChange={setMiniMonth}
              onSelect={(date) => {
                if (!date) return
                setCursorDate(date)
                setMiniMonth(date)
                setSidebarOpen(false)
              }}
              modifiers={{ hasAppointments: miniMonthDates }}
              modifiersClassNames={{
                hasAppointments:
                  "after:absolute after:bottom-0.5 after:left-1/2 after:size-1 after:-translate-x-1/2 after:rounded-full after:bg-primary after:content-['']",
              }}
              weekStartsOn={1}
              className="mx-auto p-1 [--cell-size:--spacing(7)]"
              classNames={{
                day: "relative h-7 w-7 p-0 transition-transform duration-150 hover:scale-110",
                today: "bg-primary/10 text-primary rounded-full",
                selected: "bg-primary text-primary-foreground rounded-full",
              }}
            />
          </section>

          <section aria-label="Selected day overview" className="mt-5 border-t border-border pt-4">
            <h3 className="text-sm font-semibold text-foreground">
              {format(cursorDate, "EEEE, MMMM d")}
            </h3>
            <dl className="mt-2.5 space-y-1.5 text-sm">
              {[
                { label: "Appointments", value: dayCounts.total, cls: "text-foreground" },
                { label: "Upcoming", value: dayCounts.upcoming, cls: "text-primary-hover" },
                { label: "Completed", value: dayCounts.completed, cls: "text-success-text" },
              ].map((row) => (
                <div key={row.label} className="flex items-baseline justify-between gap-3">
                  <dt className="text-text-muted">{row.label}</dt>
                  <dd className={`font-heading text-base font-semibold tabular-nums ${row.cls}`}>
                    {row.value}
                  </dd>
                </div>
              ))}
              {dayCounts.pastdue > 0 && (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-warning-text">Past due</dt>
                  <dd className="font-heading text-base font-semibold text-warning-text tabular-nums">
                    {dayCounts.pastdue}
                  </dd>
                </div>
              )}
              {dayCounts.noVisitRecorded > 0 && (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-warning-text">No visit recorded</dt>
                  <dd className="font-heading text-base font-semibold text-warning-text tabular-nums">
                    {dayCounts.noVisitRecorded}
                  </dd>
                </div>
              )}
            </dl>
            {(dayCounts.cancelled > 0 || dayCounts.noShow > 0) && (
              <p className="mt-2 text-xs text-text-muted tabular-nums">
                {dayCounts.cancelled} cancelled · {dayCounts.noShow} no-show
              </p>
            )}
          </section>

          {nextForSelectedDay && (
            <section aria-label="Next appointment" className="mt-5 rounded-lg border border-border bg-surface-low/60 p-3">
              <p className="text-[11px] font-semibold tracking-wide text-text-muted uppercase">
                Next appointment
              </p>
              <p className="mt-1.5 truncate text-sm font-semibold">{nextForSelectedDay.patient_name}</p>
              <p className="text-[13px] text-text-muted tabular-nums">
                {nextForSelectedDay.timeLabel}–{nextForSelectedDay.endLabel}
                {nextForSelectedDay.reason ? ` · ${nextForSelectedDay.reason}` : ""}
              </p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-2.5"
                onClick={() => setSelectedAppointmentId(nextForSelectedDay.id)}
              >
                View details
              </Button>
            </section>
          )}

          <section aria-label="Appointment status legend" className="mt-5 border-t border-border pt-4">
            <h3 className="text-sm font-semibold text-foreground">Appointment status</h3>
            <ul className="mt-2 space-y-1.5 text-sm">
              {STATUS_FILTERS.map((item) => (
                <li key={item.id} className="flex items-center gap-2.5 px-1 py-0.5">
                  <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${item.dot}`} />
                  <span className="flex-1 text-text-muted">{item.label}</span>
                  <span className="text-xs text-text-muted tabular-nums">
                    {statusCounts[item.id] ?? 0}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          </div>
        </aside>

        <main className="flex min-h-0 min-w-0 flex-1" aria-label="Appointment calendar">
          <section
            key={view}
            className="flex min-h-0 min-w-0 flex-1 flex-col p-3 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200 sm:p-4"
            aria-label={view === "agenda" ? "Appointment agenda" : "Calendar grid"}
          >
            {loading ? (
              <div className="flex h-72 items-center justify-center text-sm text-muted-foreground">
                Getting your schedule ready…
              </div>
            ) : view === "month" ? (
              <div className="flex min-h-0 flex-1 flex-col">
                {isMobileViewport ? (
                  <div
                    key={`${cursorDate.getFullYear()}-${cursorDate.getMonth()}`}
                    className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200"
                  >
                    <MobileMonthCalendar
                      days={visibleDays}
                      cursorDate={cursorDate}
                      todayStr={todayStr}
                      appointmentsByDate={filteredByDate}
                      onDateClick={(date) => {
                        setCursorDate(date)
                        setMiniMonth(date)
                      }}
                      onSwipeMonth={(direction) => movePeriod(direction)}
                    />
                  </div>
                ) : (
                  <MonthCalendar
                    days={visibleDays}
                    cursorDate={cursorDate}
                    todayStr={todayStr}
                    highlightedAppointmentId={highlightedAppointmentId}
                    appointmentsByDate={filteredByDate}
                    onDateClick={(date) => {
                      setCursorDate(date)
                      setView("day")
                    }}
                    onCreate={openCreate}
                    onSelect={(appointment) => setSelectedAppointmentId(appointment.id)}
                  />
                )}
                {isMobileViewport && (
                  <div className="mt-3 max-h-[42%] shrink-0 overflow-y-auto">
                    <DailyAgendaPanel
                      date={cursorDate}
                      appointments={appointments}
                      selectedAppointmentId={selectedAppointmentId}
                      highlightedAppointmentId={highlightedAppointmentId}
                      onSelect={(appointment) => setSelectedAppointmentId(appointment.id)}
                      className="w-full shrink-0 rounded-lg border border-border bg-surface p-3"
                    />
                  </div>
                )}
              </div>
            ) : view === "agenda" ? (
              <AgendaList
                days={visibleDays}
                appointmentsByDate={filteredByDate}
                selectedAppointmentId={selectedAppointmentId}
                highlightedAppointmentId={highlightedAppointmentId}
                onSelect={(appointment) => setSelectedAppointmentId(appointment.id)}
                onGoToday={() => {
                  const today = localDate(todayStr)
                  setCursorDate(today)
                  setMiniMonth(today)
                }}
                onCreate={() => openCreate(dateKey(cursorDate))}
              />
            ) : view === "week" && isMobileViewport ? (
              <div className="flex min-h-0 flex-1 flex-col">
                <div
                  className="mb-2 grid shrink-0 grid-cols-7 gap-1"
                  role="group"
                  aria-label="Weekday selector"
                >
                  {visibleDays.map((day) => {
                    const key = dateKey(day)
                    const selected = key === dateKey(cursorDate)
                    const hasAppts = (filteredByDate.get(key)?.length ?? 0) > 0
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={selected}
                        aria-label={format(day, "EEEE, MMMM d")}
                        onClick={() => {
                          setCursorDate(day)
                          setMiniMonth(day)
                        }}
                        className={cn(
                          "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1.5 outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring",
                          selected
                            ? "border-transparent bg-primary text-on-primary"
                            : "border-border bg-surface text-text-muted hover:bg-hover-subtle",
                        )}
                      >
                        <span className="text-[10px] leading-3 font-medium tracking-wide uppercase">
                          {format(day, "EEE")}
                        </span>
                        <span className="font-heading text-base leading-5 font-semibold tabular-nums">
                          {format(day, "d")}
                        </span>
                        <span
                          aria-hidden="true"
                          className={cn(
                            "size-1 rounded-full",
                            hasAppts ? (selected ? "bg-on-primary/80" : "bg-primary") : "bg-transparent",
                          )}
                        />
                      </button>
                    )
                  })}
                </div>
                <TimeGrid
                  days={[cursorDate]}
                  view="day"
                  selectedDateStr={dateKey(cursorDate)}
                  todayStr={todayStr}
                  appointmentsByDate={filteredByDate}
                  onCreate={openCreate}
                  onSelect={(appointment) => setSelectedAppointmentId(appointment.id)}
                  selectedAppointmentId={selectedAppointmentId}
                  highlightedAppointmentId={highlightedAppointmentId}
                  openingMinutes={clinicSettings.openingMinutes}
                  closingMinutes={clinicSettings.closingMinutes}
                />
              </div>
            ) : (
              <TimeGrid
                days={visibleDays}
                view={view}
                selectedDateStr={dateKey(cursorDate)}
                todayStr={todayStr}
                appointmentsByDate={filteredByDate}
                onCreate={openCreate}
                onSelect={(appointment) => setSelectedAppointmentId(appointment.id)}
                selectedAppointmentId={selectedAppointmentId}
                highlightedAppointmentId={highlightedAppointmentId}
                openingMinutes={clinicSettings.openingMinutes}
                closingMinutes={clinicSettings.closingMinutes}
              />
            )}

          </section>

          {view === "day" && agendaOpen && !selectedAppointment && isDesktop && (
            <DailyAgendaPanel
              date={cursorDate}
              appointments={filteredAppointments}
              selectedAppointmentId={selectedAppointmentId}
              highlightedAppointmentId={highlightedAppointmentId}
              onSelect={(appointment) => setSelectedAppointmentId(appointment.id)}
            />
          )}

          {view === "day" && agendaOpen && !selectedAppointment && !isDesktop && (
            <Dialog open onOpenChange={(open) => !open && setAgendaOpen(false)}>
              <DialogContent mobileSheet className="max-w-md">
                <DailyAgendaPanel
                  date={cursorDate}
                  appointments={filteredAppointments}
                  selectedAppointmentId={selectedAppointmentId}
                  highlightedAppointmentId={highlightedAppointmentId}
                  onSelect={(appointment) => {
                    setSelectedAppointmentId(appointment.id)
                    setAgendaOpen(false)
                  }}
                  className="w-full border-0"
                />
              </DialogContent>
            </Dialog>
          )}

          {selectedAppointment && isDesktop && (
            <aside
              aria-label="Appointment details"
              className="hidden w-[360px] shrink-0 overflow-y-auto border-l border-border p-4 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-right-2 motion-safe:duration-200 xl:block"
            >
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft font-heading text-sm font-semibold text-primary-hover"
                >
                  {selectedAppointment.patient_name
                    .split(" ")
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((part) => part[0]?.toUpperCase())
                    .join("")}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-heading text-lg leading-6 font-semibold">
                    {selectedAppointment.patient_name}
                  </h3>
                  <p className="text-[13px] text-text-muted tabular-nums">
                    OP {selectedAppointment.patient_op}
                    {selectedAppointment.patient_phone
                      ? ` · ${selectedAppointment.patient_phone}`
                      : ""}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Close appointment details"
                  onClick={() => setSelectedAppointmentId(null)}
                >
                  <X aria-hidden="true" className="size-4" />
                </Button>
              </div>
              {selectedAppointment.patient_medical_alerts && (
                <p className="mt-3 rounded-lg border border-warning/50 bg-warning-soft px-3 py-2 text-[13px]">
                  <span className="font-semibold text-warning-text">Medical alerts: </span>
                  {selectedAppointment.patient_medical_alerts}
                </p>
              )}
              <div className="mt-4">
                <AppointmentDetailsContent
                  appointment={selectedAppointment}
                  saving={savingStatus}
                  onEdit={openEdit}
                  onStatusChange={changeStatus}
                  onRetryInvitation={handleRetryInvitation}
                  retryingInvitation={retryingInvitation}
                  onStartVisit={openStartVisit}
                  onBookFollowUp={openBookFollowUp}
                  onResolve={setResolveAppt}
                  canStartVisit={canStartVisit}
                  hasVisit={Boolean(selectedAppointment.visit_id)}
                />
              </div>
            </aside>
          )}
        </main>
      </div>

      <AppointmentDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        initialDate={dialogDate}
        initialTime={dialogTime}
        prefillPatient={prefillPatient}
        editingAppointment={editingAppointment}
        suppressSuccessToast
        onSaved={handleAppointmentSaved}
      />

      {!isDesktop && (
        <AppointmentDetailsDialog
          appointment={selectedAppointment}
        saving={savingStatus}
        onOpenChange={(open) => !open && setSelectedAppointmentId(null)}
        onEdit={openEdit}
        onStatusChange={changeStatus}
        onRetryInvitation={handleRetryInvitation}
        retryingInvitation={retryingInvitation}
        onStartVisit={openStartVisit}
        onBookFollowUp={openBookFollowUp}
        onResolve={setResolveAppt}
        canStartVisit={canStartVisit}
        hasVisit={
          selectedAppointment
            ? Boolean(selectedAppointment.visit_id)
            : undefined
          }
        />
      )}

      <AppointmentResolveDialog
        appointment={resolveAppt}
        saving={savingStatus}
        onOpenChange={(open) => !open && setResolveAppt(null)}
        onRecordPastVisit={(appt) => {
          setResolveAppt(null)
          openStartVisit(appt)
        }}
        onReschedule={(appt) => {
          setResolveAppt(null)
          openEdit(appt)
        }}
        onStatusChange={(status) => {
          setResolveAppt(null)
          void changeStatus(status)
        }}
      />

      {consultationAppt && (
        <ClinicalVisitDialog
          open
          onOpenChange={(next) => !next && setConsultationAppt(null)}
          patient={{
            id: consultationAppt.patient_id,
            full_name: consultationAppt.patient_name,
            op_number: consultationAppt.patient_op,
            phone: consultationAppt.patient_phone ?? null,
            email: consultationAppt.patient_email,
            medical_alerts: consultationAppt.patient_medical_alerts ?? null,
          }}
          appointment={{
            id: consultationAppt.id,
            start_at: consultationAppt.start_at,
            reason: consultationAppt.reason,
            status: consultationAppt.status,
          }}
          onSaved={() => {
            refreshCalendar()
            void appointmentsQuery.refetch()
          }}
          onBookFollowUp={openFollowUpFromConsultation}
        />
      )}
    </div>
  )
}
