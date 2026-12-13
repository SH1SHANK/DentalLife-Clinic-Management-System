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
  ChevronLeft,
  ChevronRight,
  ListFilter,
  Plus,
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
  AppointmentDetailsDialog,
  MonthCalendar,
  TimeGrid,
  dateKey,
  localDate,
} from "@/features/appointments/components/CalendarViews"
import { APPOINTMENT_STATUS_ORDER, getStatusMeta } from "@/features/appointments/api/status"
import { Calendar } from "@/shared/ui/primitives/calendar"
import { Input } from "@/shared/ui/primitives/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select"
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

type CalendarView = "day" | "week" | "month"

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
      if (stored === "day" || stored === "week" || stored === "month") return stored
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
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | AppointmentStatus
  >("all")

  const visibleDays = React.useMemo(() => {
    if (view === "day") return [cursorDate]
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
    return appointments.filter((appointment) => {
      if (statusFilter !== "all" && appointment.status !== statusFilter) {
        return false
      }
      if (!query) return true
      return [
        appointment.patient_name,
        appointment.patient_op,
        appointment.reason,
        appointment.notes,
      ]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(query))
    })
  }, [appointments, search, statusFilter])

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
      view === "month" ? addMonths : view === "week" ? addWeeks : addDays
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
    <div className="flex h-full min-h-0 flex-col gap-4 bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-3 border-b border-gray-200 pb-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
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
          <div className="flex items-center">
            <Button
              variant="secondary"
              size="icon"
              aria-label="Previous period"
              onClick={() => movePeriod(-1)}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <Button
              variant="secondary"
              size="icon"
              aria-label="Next period"
              onClick={() => movePeriod(1)}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
          <h2 className="min-w-[190px] font-heading text-xl font-semibold tracking-[-0.02em] text-foreground sm:text-2xl">
            {rangeLabel(view, visibleDays)}
          </h2>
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
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[170px] flex-1 sm:flex-none">
            <ListFilter
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-gray-400"
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Find patient or visit"
              aria-label="Find patient or visit in this period"
              className="h-9 pl-9"
            />
          </label>
          <Select
            value={statusFilter}
            onValueChange={(value) =>
              setStatusFilter(value as "all" | AppointmentStatus)
            }
          >
            <SelectTrigger
              aria-label="Filter by appointment status"
              className="h-9 w-full sm:w-36"
            >
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {APPOINTMENT_STATUS_ORDER.map((status) => (
                <SelectItem key={status} value={status}>
                  {getStatusMeta(status).label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <ToggleGroup
            type="single"
            value={view}
            onValueChange={(value) => {
              if (value === "day" || value === "week" || value === "month") {
                setView(value)
                haptic("selection")
              }
            }}
            variant="outline"
            aria-label="Calendar view"
            className="h-9 rounded-md border border-border bg-background"
          >
            {(["day", "week", "month"] as const).map((mode) => (
              <ToggleGroupItem
                key={mode}
                value={mode}
                className="h-8 px-2.5 text-xs capitalize sm:px-3"
              >
                {mode}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <span>{error}</span>
          <Button
            variant="secondary"
            size="sm"
            onClick={fetchAppointments}
          >
            Retry
          </Button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
        <aside
          className={cn(
            "w-full shrink-0 border-b border-border pb-4 lg:block lg:w-[230px] lg:border-b-0 lg:border-r lg:pb-0 lg:pr-4",
            sidebarOpen ? "block" : "hidden",
          )}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start lg:flex-col">
            <section
              aria-label="Mini calendar"
              className="mx-auto w-fit sm:mx-0"
            >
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
                className="p-1 [--cell-size:--spacing(8)]"
                classNames={{
                  day: "relative h-8 w-8 p-0",
                  today: "bg-primary/10 text-primary rounded-full",
                  selected: "bg-primary text-primary-foreground rounded-full",
                }}
              />
            </section>

            <section className="min-w-[170px] flex-1 border-t border-gray-200 pt-3 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0 lg:border-l-0 lg:border-t lg:pl-0 lg:pt-4">
              <h3 className="mb-2 text-xs font-medium text-gray-500">
                Appointment status
              </h3>
              <ul className="flex flex-wrap gap-x-4 gap-y-2 lg:flex-col lg:gap-2">
                {APPOINTMENT_STATUS_ORDER.map((status) => (
                  <li
                    key={status}
                    className="flex items-center gap-2 text-xs text-muted-foreground"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-2 rounded-full",
                        getStatusMeta(status).dot,
                      )}
                    />
                    {getStatusMeta(status).label}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </aside>

        <main
          className="min-h-[440px] min-w-0 flex-1"
          aria-label="Appointment calendar"
        >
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
          ) : (
            <TimeGrid
              days={visibleDays}
              view={view}
              selectedDateStr={dateKey(cursorDate)}
              todayStr={todayStr}
              appointmentsByDate={filteredByDate}
              onCreate={openCreate}
              onSelect={(appointment) => setSelectedAppointmentId(appointment.id)}
            />
          )}
          {view === "week" && (
            <p className="mt-2 text-xs text-muted-foreground sm:hidden">
              Swipe sideways to see other days.
            </p>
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
