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
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ListFilter,
  Plus,
  Sidebar,
  SlidersHorizontal,
  X,
} from "lucide-react"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { Button } from "@/shared/ui/primitives/button"
import { haptic } from "@/shared/lib/haptics"
import {
  AppointmentDialog,
  type AppointmentPatientOption,
} from "@/features/appointments/components/AppointmentDialog"
import { AppointmentResolveDialog } from "@/features/appointments/components/AppointmentResolveDialog"
import {
  ClinicalVisitDialog,
  loadVisitAppointmentIds,
  type ConsultationPatient,
} from "@/features/clinical-records"
import {
  AppointmentDetailsContent,
  AppointmentDetailsDialog,
  MonthCalendar,
  TimeGrid,
  dateKey,
  localDate,
} from "@/features/appointments/components/CalendarViews"
import { getStatusMeta } from "@/features/appointments/api/status"
import { Calendar } from "@/shared/ui/primitives/calendar"
import { Input } from "@/shared/ui/primitives/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/ui/composites"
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
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { appointmentsKeys, appointmentsPolicy } from "@/features/appointments/api/query-keys"
import {
  applyAppointmentStatus,
  createStatusPatchTracker,
  rollbackAppointmentStatus,
  type StatusPatchTracker,
} from "@/features/appointments/api/optimistic-status"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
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
  if (view === "day") return format(first, "EEEE, MMMM d, yyyy")
  if (isSameMonth(first, last)) {
    return `${format(first, "MMMM d")}–${format(last, "d, yyyy")}`
  }
  return `${format(first, "MMM d")} – ${format(last, "MMM d, yyyy")}`
}

const STATUS_FILTERS = [
  { id: "scheduled", label: "Scheduled", dot: "bg-blue-500" },
  { id: "completed", label: "Completed", dot: "bg-emerald-500" },
  { id: "cancelled", label: "Cancelled", dot: "bg-red-500" },
  { id: "no_show", label: "No show", dot: "bg-slate-400" },
  { id: "pastdue", label: "Past due", dot: "bg-amber-500" },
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
      <p className="mt-2 text-[11px] text-text-muted">
        Past due is derived (scheduled time passed) — it never changes the
        stored appointment status.
      </p>
    </div>
  )
}

function AgendaList({
  days,
  appointmentsByDate,
  selectedAppointmentId,
  onSelect,
}: {
  days: Date[]
  appointmentsByDate: Map<string, CalendarAppointment[]>
  selectedAppointmentId: string | null
  onSelect: (appointment: CalendarAppointment) => void
}) {
  const nowMs = Date.now()
  const total = days.reduce(
    (sum, day) => sum + (appointmentsByDate.get(dateKey(day))?.length ?? 0),
    0,
  )
  if (total === 0) {
    return (
      <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        No appointments in this period.
      </div>
    )
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border bg-white">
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
                      onClick={() => onSelect(appointment)}
                      aria-pressed={appointment.id === selectedAppointmentId}
                      className={`flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left transition-colors hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        appointment.id === selectedAppointmentId
                          ? "bg-primary-soft/60"
                          : pastDue
                            ? "bg-amber-50/70 dark:bg-amber-500/5"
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
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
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
  onSelect,
}: {
  date: Date
  appointments: CalendarAppointment[]
  selectedAppointmentId: string | null
  onSelect: (appointment: CalendarAppointment) => void
}) {
  const nowMs = Date.now()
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
      className="hidden w-[320px] shrink-0 overflow-y-auto border-l border-border p-4 lg:block"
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
                    group.id === "attention" ? "text-amber-600 dark:text-amber-400" : "text-text-muted"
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
                          onClick={() => onSelect(appointment)}
                          aria-pressed={appointment.id === selectedAppointmentId}
                          className={`flex w-full items-center gap-2.5 rounded-md border-l-[3px] px-2.5 py-2 text-left transition-colors hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            appointment.id === selectedAppointmentId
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


export function CalendarPage() {
  const todayStr = getTodayInKolkata()
  const today = React.useMemo(() => localDate(todayStr), [todayStr])
  const { state: authState, can } = useAuth()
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
    try {
      const stored = window.localStorage.getItem("dentallife:calendar-view")
      if (stored === "day" || stored === "week" || stored === "month" || stored === "agenda") return stored
    } catch {
      // Ignore storage access errors.
    }
    return window.matchMedia("(max-width: 639px)").matches ? "day" : "week"
  })
  React.useEffect(() => {
    try {
      window.localStorage.setItem("dentallife:calendar-view", view)
    } catch {
      // Ignore storage access errors.
    }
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
  const [consultationAppt, setConsultationAppt] =
    React.useState<CalendarAppointment | null>(null)
  const [resolveAppt, setResolveAppt] =
    React.useState<CalendarAppointment | null>(null)
  const [prefillPatient, setPrefillPatient] =
    React.useState<AppointmentPatientOption | null>(null)
  const [savingStatus, setSavingStatus] = React.useState(false)
  const [retryingInvitation, setRetryingInvitation] = React.useState(false)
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
  const [isDesktop, setIsDesktop] = React.useState(
    () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches,
  )
  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)")
    const onChange = () => setIsDesktop(mq.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])

  const visibleDays = React.useMemo(() => {
    if (view === "day") return [cursorDate]
    if (view === "week" || view === "agenda") {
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
  // Which visible appointments already have a linked visit (one bounded
  // query for the whole range; drives View visit vs Record visit).
  const visibleAppointmentIds = React.useMemo(
    () => appointments.map((appointment) => appointment.id),
    [appointments],
  )
  const visitIdsQuery = useQuery({
    queryKey: ["calendar-visit-appointment-ids", identity, visibleAppointmentIds.join(",")] as const,
    queryFn: () => loadVisitAppointmentIds(visibleAppointmentIds),
    enabled: authState.status === "ready" && visibleAppointmentIds.length > 0,
    ...appointmentsPolicy,
  })
  const loading = appointmentsQuery.isPending
  const error = appointmentsQuery.isError
    ? appointmentsQuery.error instanceof Error
      ? appointmentsQuery.error.message
      : "Unable to load appointments."
    : null
  const fetchAppointments = React.useCallback(() => {
    void appointmentsQuery.refetch()
  }, [appointmentsQuery])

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

  const filteredAppointments = React.useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    const nowMs = Date.now()
    return appointments.filter((appointment) => {
      if (hiddenStatuses.has(appointment.status)) return false
      if (
        hiddenStatuses.has("pastdue") &&
        appointment.status === "scheduled" &&
        new Date(appointment.end_at).getTime() <= nowMs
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
    const nowMs = Date.now()
    for (const appointment of appointments) {
      counts[appointment.status] = (counts[appointment.status] ?? 0) + 1
      if (
        appointment.status === "scheduled" &&
        new Date(appointment.end_at).getTime() <= nowMs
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
    const nowMs = Date.now()
    const pastdue = selectedDayAppointments.filter(
      (a) => a.status === "scheduled" && new Date(a.end_at).getTime() <= nowMs,
    ).length
    const undocumented = selectedDayAppointments.filter(
      (a) =>
        a.status === "completed" &&
        visitIdsQuery.data !== undefined &&
        !visitIdsQuery.data.includes(a.id),
    ).length
    return {
      total: selectedDayAppointments.length,
      scheduled: selectedDayAppointments.filter((a) => a.status === "scheduled").length,
      completed: selectedDayAppointments.filter((a) => a.status === "completed").length,
      cancelled: selectedDayAppointments.filter((a) => a.status === "cancelled").length,
      noShow: selectedDayAppointments.filter((a) => a.status === "no_show").length,
      attention: pastdue + undocumented,
    }
  }, [selectedDayAppointments, visitIdsQuery.data])
  const nextForSelectedDay = React.useMemo(() => {
    const nowMs = Date.now()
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

  const openCreate = (dateStr = dateKey(cursorDate), time?: string) => {
    setEditingAppointment(null)
    setPrefillPatient(null)
    setDialogDate(dateStr)
    setDialogTime(time)
    setDialogOpen(true)
  }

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
  const statusPatchTrackerRef = React.useRef<StatusPatchTracker | null>(null)
  if (!statusPatchTrackerRef.current) {
    statusPatchTrackerRef.current = createStatusPatchTracker()
  }

  /**
   * Applies a provisional status across every cached calendar range and
   * returns a rollback. Ownership is generation-fenced (Phase 11.12 §21):
   * a newer patch for the same appointment supersedes this operation, and
   * its rollback then no-ops instead of clobbering newer state — including
   * under TanStack structural sharing, which rebuilds object identities.
   */
  const patchAppointmentStatus = React.useCallback(
    (appointmentId: string, status: AppointmentStatus) => {
      const tracker = statusPatchTrackerRef.current as StatusPatchTracker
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
    [identity, queryClient],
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
    <div className="flex h-full min-h-0 flex-col bg-white">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden lg:inline-flex"
            aria-label={desktopSidebarCollapsed ? "Show calendar sidebar" : "Hide calendar sidebar"}
            aria-expanded={!desktopSidebarCollapsed}
            onClick={() => {
              setDesktopSidebarCollapsed((v) => !v)
              try {
                window.localStorage.setItem(
                  "dentallife:calendar-sidebar-collapsed",
                  desktopSidebarCollapsed ? "0" : "1",
                )
              } catch {
                // Ignore storage errors.
              }
            }}
          >
            <Sidebar aria-hidden="true" className="size-4" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setCursorDate(today)
              setMiniMonth(today)
            }}
          >
            Today
          </Button>
          <div className="flex items-center rounded-md border border-border">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Previous period"
              className="rounded-r-none"
              onClick={() => movePeriod(-1)}
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </Button>
            <span aria-hidden="true" className="h-4 w-px bg-border" />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Next period"
              className="rounded-l-none"
              onClick={() => movePeriod(1)}
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </Button>
          </div>
          <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={`Jump to date, currently ${rangeLabel(view, visibleDays)}`}
                className="flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="truncate font-heading text-lg font-semibold tracking-[-0.02em] text-foreground sm:text-xl">
                  {rangeLabel(view, visibleDays)}
                </span>
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto p-0">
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
                classNames={{
                  day: "relative h-9 w-9 p-0",
                  today: "bg-primary/10 text-primary rounded-full",
                  selected: "bg-primary text-primary-foreground rounded-full",
                }}
              />
            </PopoverContent>
          </Popover>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label className="relative min-w-[170px] flex-1 sm:flex-none">
            <ListFilter
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-gray-400"
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search in this period"
              aria-label="Search appointments in this period by patient, OP number, reason or status"
              className="h-9 pl-9"
            />
          </label>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-9 gap-1.5" aria-label="Filter appointments by status">
                <SlidersHorizontal aria-hidden="true" className="size-4" />
                Filter
                {hiddenStatuses.size > 0 && (
                  <span
                    aria-label={`${hiddenStatuses.size} filters active`}
                    className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-white"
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
          <ToggleGroup
            type="single"
            value={view}
            onValueChange={(value) => {
              if (value === "day" || value === "week" || value === "month" || value === "agenda") {
                setView(value)
                haptic("selection")
              }
            }}
            variant="outline"
            aria-label="Calendar view"
            className="h-9 rounded-md border border-border bg-background"
          >
            {(["day", "week", "month", "agenda"] as const).map((mode) => (
              <ToggleGroupItem
                key={mode}
                value={mode}
                className="h-8 px-2.5 text-xs capitalize sm:px-3"
              >
                {mode}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button
            variant="ghost"
            size="sm"
            className="lg:hidden"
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

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside
          className={cn(
            "max-w-full shrink-0 overflow-y-auto border-b border-border px-4 py-4 lg:border-b-0 lg:border-r",
            desktopSidebarCollapsed
              ? "hidden lg:hidden"
              : "hidden lg:block lg:w-[260px]",
            sidebarOpen && "block",
          )}
          aria-label="Calendar overview"
        >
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
                day: "relative h-7 w-7 p-0",
                today: "bg-primary/10 text-primary rounded-full",
                selected: "bg-primary text-primary-foreground rounded-full",
              }}
            />
          </section>

          <section aria-label="Selected day overview" className="mt-5 border-t border-border pt-4">
            <h3 className="text-sm font-semibold text-foreground">
              {format(cursorDate, "EEEE, MMMM d")}
            </h3>
            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 text-sm">
              <div>
                <dt className="text-[11px] font-medium tracking-wide text-text-muted uppercase">Total</dt>
                <dd className="font-heading text-xl font-semibold tabular-nums">{dayCounts.total}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium tracking-wide text-text-muted uppercase">Scheduled</dt>
                <dd className="font-heading text-xl font-semibold text-blue-600 tabular-nums dark:text-blue-400">{dayCounts.scheduled}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium tracking-wide text-text-muted uppercase">Completed</dt>
                <dd className="font-heading text-xl font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">{dayCounts.completed}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium tracking-wide text-text-muted uppercase">Needs attention</dt>
                <dd className="font-heading text-xl font-semibold text-amber-600 tabular-nums dark:text-amber-400">{dayCounts.attention}</dd>
              </div>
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

          <section aria-label="Appointment status filters" className="mt-5 border-t border-border pt-4">
            <StatusFilterList
              hidden={hiddenStatuses}
              counts={statusCounts}
              onToggle={toggleStatusFilter}
              onReset={() => setHiddenStatuses(new Set())}
            />
          </section>
        </aside>

        <main className="flex min-h-0 min-w-0 flex-1" aria-label="Appointment calendar">
          <section className="flex min-h-0 min-w-0 flex-1 flex-col p-3 sm:p-4" aria-label={view === "agenda" ? "Appointment agenda" : "Calendar grid"}>
            {loading ? (
              <div className="flex h-72 items-center justify-center text-sm text-muted-foreground">
                Loading appointments…
              </div>
            ) : view === "month" ? (
              <MonthCalendar
                days={visibleDays}
                cursorDate={cursorDate}
                todayStr={todayStr}
                appointmentsByDate={filteredByDate}
                onDateClick={(date) => {
                  setCursorDate(date)
                  setView("day")
                }}
                onCreate={openCreate}
                onSelect={(appointment) => setSelectedAppointmentId(appointment.id)}
              />
            ) : view === "agenda" ? (
              <AgendaList
                days={visibleDays}
                appointmentsByDate={filteredByDate}
                selectedAppointmentId={selectedAppointmentId}
                onSelect={(appointment) => setSelectedAppointmentId(appointment.id)}
              />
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
              />
            )}
            {view === "week" && (
              <p className="mt-2 text-xs text-muted-foreground sm:hidden">
                Swipe sideways to see other days.
              </p>
            )}
          </section>

          {view === "day" && !selectedAppointment && (
            <DailyAgendaPanel
              date={cursorDate}
              appointments={filteredAppointments}
              selectedAppointmentId={selectedAppointmentId}
              onSelect={(appointment) => setSelectedAppointmentId(appointment.id)}
            />
          )}

          {selectedAppointment && isDesktop && (
            <aside
              aria-label="Appointment details"
              className="hidden w-[360px] shrink-0 overflow-y-auto border-l border-border p-4 lg:block"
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
                  hasVisit={visitIdsQuery.data?.includes(selectedAppointment.id)}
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
        onSaved={refreshCalendar}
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
            ? visitIdsQuery.data?.includes(selectedAppointment.id)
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
            void visitIdsQuery.refetch()
          }}
          onBookFollowUp={openFollowUpFromConsultation}
        />
      )}
    </div>
  )
}
