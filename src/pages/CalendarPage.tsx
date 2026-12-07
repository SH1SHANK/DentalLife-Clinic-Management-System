import * as React from "react"
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from "date-fns"
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ListFilter,
  Plus,
  UserRound,
} from "lucide-react"
import { Link } from "react-router"
import { toast } from "sonner"
import {
  DashboardButton,
  DashboardConfirmDialog,
  DashboardPopover,
  DashboardPopoverContent,
  DashboardPopoverTrigger,
} from "@/components/block/dashboard-shell"
import {
  AppointmentDialog,
  type EditableAppointment,
} from "@/components/calendar/AppointmentDialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Card } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useShellHeader } from "@/components/layout/ShellLayout"
import {
  getTodayInKolkata,
  getCurrentTimeInKolkata,
  isoToKolkataParts,
  kolkataDateTimeToIso,
  OPD_END_HOUR,
  OPD_START_HOUR,
  parseTimeToMinutes,
} from "@/lib/date"
import { supabase } from "@/lib/supabase"
import { cn } from "@/lib/utils"

type CalendarView = "day" | "week" | "month"
type AppointmentStatus = "scheduled" | "completed" | "cancelled" | "no_show"

interface CalendarApptRow {
  id: string
  patient_id: string
  start_at: string
  end_at: string
  status: AppointmentStatus
  reason: string | null
  notes: string | null
  google_sync_status: "pending" | "synced" | "failed" | "cancelled" | null
  google_synced_at: string | null
  google_sync_error: string | null
  patients:
    | { full_name: string; op_number: string; email: string | null }
    | { full_name: string; op_number: string; email: string | null }[]
    | null
}

interface CalendarAppointment extends EditableAppointment {
  date: string
  timeLabel: string
  endLabel: string
  status: AppointmentStatus
  patient_email: string | null
  google_sync_status: CalendarApptRow["google_sync_status"]
  google_synced_at: string | null
  google_sync_error: string | null
}

const STATUS_META: Record<AppointmentStatus, { label: string; tone: string }> = {
  scheduled: {
    label: "Scheduled",
    tone: "bg-sky-50 text-sky-800 ring-sky-200",
  },
  completed: {
    label: "Completed",
    tone: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  },
  cancelled: {
    label: "Cancelled",
    tone: "bg-slate-100 text-slate-700 ring-slate-200",
  },
  no_show: {
    label: "No-show",
    tone: "bg-rose-50 text-rose-800 ring-rose-200",
  },
}

const GRID_MINUTES = (OPD_END_HOUR - OPD_START_HOUR) * 60
const PIXELS_PER_MINUTE = 1.6
const SLOT_MINUTES = 30
const HOUR_MARKS = Array.from(
  { length: OPD_END_HOUR - OPD_START_HOUR + 1 },
  (_, i) => OPD_START_HOUR + i
)
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

function localDate(dateStr: string) {
  const [year, month, day] = dateStr.split("-").map(Number)
  return new Date(year, month - 1, day, 12)
}

function dateKey(date: Date) {
  return format(date, "yyyy-MM-dd")
}

function minutesFromIso(value: string) {
  const { time24 } = isoToKolkataParts(value)
  const [hours, minutes] = time24.split(":").map(Number)
  return hours * 60 + minutes
}

function time24Label(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const minute = minutes % 60
  const period = hours >= 12 ? "PM" : "AM"
  const hour12 = hours % 12 || 12
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`
}

function positionAppointments(appointments: CalendarAppointment[]) {
  const startLimit = OPD_START_HOUR * 60
  const endLimit = OPD_END_HOUR * 60
  const events = appointments
    .map((appointment) => ({
      appointment,
      start: Math.max(startLimit, minutesFromIso(appointment.start_at)),
      end: Math.min(endLimit, minutesFromIso(appointment.end_at)),
    }))
    .filter((event) => event.end > event.start)
    .sort((a, b) => a.start - b.start)
  const positioned: Array<{
    appointment: CalendarAppointment
    top: number
    height: number
    lane: number
    laneCount: number
  }> = []
  let cluster: typeof events = []
  let clusterEnd = -1

  const placeCluster = () => {
    const laneEnds: number[] = []
    const start = positioned.length
    cluster.forEach((event) => {
      let lane = laneEnds.findIndex((end) => end <= event.start)
      if (lane < 0) lane = laneEnds.length
      laneEnds[lane] = event.end
      positioned.push({
        appointment: event.appointment,
        top: (event.start - startLimit) * PIXELS_PER_MINUTE + 2,
        height: Math.max(18, (event.end - event.start) * PIXELS_PER_MINUTE - 4),
        lane,
        laneCount: 0,
      })
    })
    const laneCount = laneEnds.length
    positioned.slice(start).forEach((event) => {
      event.laneCount = laneCount
    })
    cluster = []
  }

  events.forEach((event) => {
    if (cluster.length && event.start >= clusterEnd) placeCluster()
    cluster.push(event)
    clusterEnd = Math.max(clusterEnd, event.end)
  })
  if (cluster.length) placeCluster()
  return positioned
}

function rangeLabel(view: CalendarView, days: Date[]) {
  if (view === "month") return format(days[days.length > 0 ? Math.floor(days.length / 2) : 0], "MMMM yyyy")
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
  const [cursorDate, setCursorDate] = React.useState<Date>(today)
  const [miniMonth, setMiniMonth] = React.useState<Date>(today)
  const [view, setView] = React.useState<CalendarView>(() =>
    window.matchMedia("(max-width: 639px)").matches ? "day" : "week"
  )
  const [sidebarOpen, setSidebarOpen] = React.useState(false)
  const [appointments, setAppointments] = React.useState<CalendarAppointment[]>([])
  const [miniMonthDates, setMiniMonthDates] = React.useState<Date[]>([])
  const [markerRefresh, setMarkerRefresh] = React.useState(0)
  const requestId = React.useRef(0)
  const savingStatusRef = React.useRef(false)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [dialogDate, setDialogDate] = React.useState(todayStr)
  const [dialogTime, setDialogTime] = React.useState<string | undefined>()
  const [editingAppointment, setEditingAppointment] =
    React.useState<CalendarAppointment | null>(null)
  const [selectedAppointment, setSelectedAppointment] =
    React.useState<CalendarAppointment | null>(null)
  const [savingStatus, setSavingStatus] = React.useState(false)
  const [retryingGoogleSync, setRetryingGoogleSync] = React.useState(false)
  const [search, setSearch] = React.useState("")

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

  const fetchAppointments = React.useCallback(async () => {
    const activeRequest = ++requestId.current
    if (!supabase) {
      setError("Database client is not configured.")
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const { data, error: dbError } = await supabase
        .from("appointments")
        .select(
          "id, patient_id, start_at, end_at, status, reason, notes, google_sync_status, google_synced_at, google_sync_error, patients(full_name, op_number, email)"
        )
        .gte("start_at", kolkataDateTimeToIso(rangeStart, "00:00"))
        .lt("start_at", kolkataDateTimeToIso(rangeEnd, "00:00"))
        .order("start_at", { ascending: true })

      if (activeRequest !== requestId.current) return
      if (dbError) {
        setError(dbError.message)
        return
      }

      const normalized = ((data ?? []) as CalendarApptRow[]).map((row) => {
        const patient = Array.isArray(row.patients) ? row.patients[0] : row.patients
        const start = isoToKolkataParts(row.start_at)
        const end = isoToKolkataParts(row.end_at)
        return {
          id: row.id,
          patient_id: row.patient_id,
          patient_name: patient?.full_name ?? "Patient",
          patient_op: patient?.op_number ?? "",
          patient_email: patient?.email ?? null,
          start_at: row.start_at,
          end_at: row.end_at,
          reason: row.reason,
          notes: row.notes,
          status: row.status,
          google_sync_status: row.google_sync_status,
          google_synced_at: row.google_synced_at,
          google_sync_error: row.google_sync_error,
          date: start.date,
          timeLabel: start.timeLabel,
          endLabel: end.timeLabel,
        }
      })
      setAppointments(normalized)
    } catch {
      if (activeRequest === requestId.current) setError("Unable to load appointments.")
    } finally {
      if (activeRequest === requestId.current) setLoading(false)
    }
  }, [rangeStart, rangeEnd])

  React.useEffect(() => {
    const timer = window.setTimeout(() => void fetchAppointments(), 0)
    return () => window.clearTimeout(timer)
  }, [fetchAppointments])

  const refreshCalendar = React.useCallback(() => {
    void fetchAppointments()
    setMarkerRefresh((value) => value + 1)
  }, [fetchAppointments])

  React.useEffect(() => {
    if (!supabase) return
    let active = true
    const start = format(startOfMonth(miniMonth), "yyyy-MM-dd")
    const end = format(addDays(endOfMonth(miniMonth), 1), "yyyy-MM-dd")
    const markerQuery = supabase
      .from("appointments")
      .select("start_at")
      .gte("start_at", kolkataDateTimeToIso(start, "00:00"))
      .lt("start_at", kolkataDateTimeToIso(end, "00:00"))
    void Promise.resolve(markerQuery).then(({ data, error: markerError }) => {
        if (active && !markerError && data) {
          setMiniMonthDates(
            [...new Set(data.map(({ start_at }) => isoToKolkataParts(start_at).date))].map(localDate)
          )
        } else if (active) {
          setMiniMonthDates([])
        }
      }).catch(() => {
        if (active) setMiniMonthDates([])
      })
    return () => {
      active = false
    }
  }, [miniMonth, markerRefresh])

  const filteredAppointments = React.useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    if (!query) return appointments
    return appointments.filter((appointment) =>
      [appointment.patient_name, appointment.patient_op, appointment.reason, appointment.notes]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(query))
    )
  }, [appointments, search])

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
    setDialogDate(dateStr)
    setDialogTime(time)
    setDialogOpen(true)
  }

  const openEdit = (appointment: CalendarAppointment) => {
    setSelectedAppointment(null)
    setEditingAppointment(appointment)
    setDialogDate(appointment.date)
    setDialogTime(undefined)
    setDialogOpen(true)
  }

  const movePeriod = (direction: -1 | 1) => {
    const move = view === "month" ? addMonths : view === "week" ? addWeeks : addDays
    const nextDate = move(cursorDate, direction)
    setCursorDate(nextDate)
    setMiniMonth(nextDate)
  }

  const changeStatus = async (status: AppointmentStatus) => {
    if (!supabase || !selectedAppointment || savingStatusRef.current) return
    savingStatusRef.current = true
    setSavingStatus(true)
    try {
      const { data, error: updateError } = await supabase
        .from("appointments")
        .update({ status })
        .eq("id", selectedAppointment.id)
        .eq("status", "scheduled")
        .select("id")
        .maybeSingle()
      if (updateError) {
        toast.error("Could not update appointment status.", {
          description: updateError.message,
        })
        return
      }
      if (!data) {
        toast.error("Appointment status has changed.", {
          description: "Reload the calendar to see the latest status.",
        })
        setSelectedAppointment(null)
        refreshCalendar()
        return
      }
      toast.success(`Appointment marked ${STATUS_META[status].label.toLowerCase()}.`)
      setSelectedAppointment(null)
      refreshCalendar()
    } catch {
      toast.error("Could not update appointment status.", {
        description: "Check your connection and try again.",
      })
    } finally {
      savingStatusRef.current = false
      setSavingStatus(false)
    }
  }

  const retryGoogleSync = async () => {
    if (!supabase || !selectedAppointment || retryingGoogleSync) return
    setRetryingGoogleSync(true)
    const { error: retryError } = await supabase.functions.invoke("google-calendar-retry", {
      body: { appointment_id: selectedAppointment.id },
    })
    if (retryError) {
      toast.error("Could not queue synchronization retry.")
    } else {
      toast.success("Google Calendar synchronization queued.")
      setSelectedAppointment({ ...selectedAppointment, google_sync_status: "pending" })
      refreshCalendar()
    }
    setRetryingGoogleSync(false)
  }

  useShellHeader({
    title: "Calendar",
    headerActions: (
      <DashboardButton variant="primary" size="md" onClick={() => openCreate()}>
        <Plus aria-hidden="true" />
        New appointment
      </DashboardButton>
    ),
  })

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-3 sm:p-5">
      <div className="flex flex-col gap-3 border-b border-border pb-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <DashboardButton
            variant="secondary"
            size="sm"
            onClick={() => {
              setCursorDate(today)
              setMiniMonth(today)
            }}
          >
            Today
          </DashboardButton>
          <div className="flex items-center">
            <DashboardButton
              variant="secondary"
              size="icon"
              aria-label="Previous period"
              onClick={() => movePeriod(-1)}
            >
              <ChevronLeft aria-hidden="true" />
            </DashboardButton>
            <DashboardButton
              variant="secondary"
              size="icon"
              aria-label="Next period"
              onClick={() => movePeriod(1)}
            >
              <ChevronRight aria-hidden="true" />
            </DashboardButton>
          </div>
          <h2 className="min-w-[190px] font-heading text-lg font-semibold text-foreground sm:text-xl">
            {rangeLabel(view, visibleDays)}
          </h2>
          <DashboardButton
            variant="ghost"
            size="sm"
            className="lg:hidden"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen((open) => !open)}
          >
            <CalendarDays aria-hidden="true" />
            {sidebarOpen ? "Hide calendar" : "Mini calendar"}
          </DashboardButton>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[170px] flex-1 sm:flex-none">
            <ListFilter
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Find patient or visit"
              aria-label="Find patient or visit in this period"
              className="h-9 pl-9"
            />
          </label>
          <ToggleGroup
            type="single"
            value={view}
            onValueChange={(value) => {
              if (value === "day" || value === "week" || value === "month") {
                setView(value)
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
          <DashboardButton variant="secondary" size="sm" onClick={fetchAppointments}>
            Retry
          </DashboardButton>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
        <aside
          className={cn(
            "w-full shrink-0 border-b border-border pb-4 lg:block lg:w-[230px] lg:border-b-0 lg:border-r lg:pb-0 lg:pr-4",
            sidebarOpen ? "block" : "hidden"
          )}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start lg:flex-col">
            <section aria-label="Mini calendar" className="mx-auto w-fit sm:mx-0">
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

            <section className="min-w-[170px] flex-1 border-t border-border pt-3 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0 lg:border-l-0 lg:border-t lg:pl-0 lg:pt-4">
              <h3 className="mb-2 text-sm font-semibold text-foreground">Appointment status</h3>
              <ul className="flex flex-wrap gap-x-4 gap-y-2 lg:flex-col lg:gap-2">
                {(Object.keys(STATUS_META) as AppointmentStatus[]).map((status) => (
                  <li key={status} className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-2.5 rounded-full ring-1 ring-inset",
                        STATUS_META[status].tone
                      )}
                    />
                    {STATUS_META[status].label}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </aside>

        <main className="min-h-[440px] min-w-0 flex-1" aria-label="Appointment calendar">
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
              onSelect={setSelectedAppointment}
            />
          ) : (
            <TimeGrid
              days={visibleDays}
              view={view}
              selectedDateStr={dateKey(cursorDate)}
              todayStr={todayStr}
              appointmentsByDate={filteredByDate}
              onCreate={openCreate}
              onSelect={setSelectedAppointment}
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
        editingAppointment={editingAppointment}
        onSaved={refreshCalendar}
      />

      <AppointmentDetailsDialog
        appointment={selectedAppointment}
        saving={savingStatus}
        onOpenChange={(open) => !open && setSelectedAppointment(null)}
        onEdit={openEdit}
        onStatusChange={changeStatus}
        onRetryGoogleSync={retryGoogleSync}
        retryingGoogleSync={retryingGoogleSync}
      />
    </div>
  )
}

function MonthCalendar({
  days,
  cursorDate,
  todayStr,
  appointmentsByDate,
  onDateClick,
  onCreate,
  onSelect,
}: {
  days: Date[]
  cursorDate: Date
  todayStr: string
  appointmentsByDate: Map<string, CalendarAppointment[]>
  onDateClick: (date: Date) => void
  onCreate: (date: string) => void
  onSelect: (appointment: CalendarAppointment) => void
}) {
  return (
    <Card className="overflow-hidden rounded-lg border-border bg-background shadow-none">
      <div className="grid grid-cols-7 border-b border-border bg-muted/40">
        {WEEKDAYS.map((day) => (
          <div key={day} className="px-1 py-2 text-center text-xs font-medium text-muted-foreground sm:px-2 sm:text-left">
            {day}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const key = dateKey(day)
          const dayAppointments = appointmentsByDate.get(key) ?? []
          return (
            <div
              key={key}
              className={cn(
                "group min-h-[98px] border-b border-r border-border p-1 sm:min-h-[112px] sm:p-2",
                !isSameMonth(day, cursorDate) && "bg-muted/20"
              )}
            >
              <button
                type="button"
                onClick={() => onDateClick(day)}
                onDoubleClick={() => onCreate(key)}
                aria-label={`${format(day, "EEEE, MMMM d")}, ${dayAppointments.length} appointments`}
                className={cn(
                  "mb-1 flex size-7 items-center justify-center rounded-full text-xs font-medium tabular-nums hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  key === todayStr && "bg-primary text-primary-foreground hover:bg-primary/90",
                  key === dateKey(cursorDate) && key !== todayStr && "ring-1 ring-primary/50",
                  !isSameMonth(day, cursorDate) && "text-muted-foreground"
                )}
              >
                {format(day, "d")}
              </button>
              <div className="flex flex-col gap-1">
                {dayAppointments.slice(0, 3).map((appointment) => (
                  <AppointmentPill
                    key={appointment.id}
                    appointment={appointment}
                    onClick={() => onSelect(appointment)}
                  />
                ))}
                {dayAppointments.length > 3 && (
                  <DashboardPopover>
                    <DashboardPopoverTrigger asChild>
                      <button
                        type="button"
                        className="px-1 text-left text-[11px] font-medium text-muted-foreground hover:text-foreground"
                      >
                        +{dayAppointments.length - 3} more
                      </button>
                    </DashboardPopoverTrigger>
                    <DashboardPopoverContent className="w-64 p-2" align="start">
                      <p className="mb-2 text-xs font-semibold text-foreground">
                        {format(day, "EEEE, MMM d")}
                      </p>
                      <div className="flex flex-col gap-1">
                        {dayAppointments.map((appointment) => (
                          <button
                            key={appointment.id}
                            type="button"
                            aria-label={`${appointment.timeLabel}, ${appointment.patient_name}, ${STATUS_META[appointment.status].label}`}
                            onClick={() => onSelect(appointment)}
                            className="flex items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-muted"
                          >
                            <span className="tabular-nums text-muted-foreground">{appointment.timeLabel}</span>
                            <span className="truncate font-medium">{appointment.patient_name}</span>
                          </button>
                        ))}
                      </div>
                    </DashboardPopoverContent>
                  </DashboardPopover>
                )}
              </div>
              <button
                type="button"
                onClick={() => onCreate(key)}
                aria-label={`New appointment on ${format(day, "MMMM d")}`}
                className="mt-1 hidden text-[11px] text-primary opacity-0 hover:underline focus-visible:opacity-100 group-hover:opacity-100 sm:block"
              >
                + Add
              </button>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function AppointmentPill({
  appointment,
  onClick,
}: {
  appointment: CalendarAppointment
  onClick: () => void
}) {
  const status = STATUS_META[appointment.status]
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${appointment.timeLabel}, ${appointment.patient_name}, ${status.label}`}
      className={cn(
        "flex min-w-0 items-center gap-1 rounded px-1 py-1 text-left text-[10px] font-medium ring-1 ring-inset hover:brightness-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-[11px]",
        status.tone
      )}
    >
      <span className="shrink-0 tabular-nums">{appointment.timeLabel}</span>
      <span className="truncate">{appointment.patient_name}</span>
    </button>
  )
}

function TimeGrid({
  days,
  view,
  selectedDateStr,
  todayStr,
  appointmentsByDate,
  onCreate,
  onSelect,
}: {
  days: Date[]
  view: "day" | "week"
  selectedDateStr: string
  todayStr: string
  appointmentsByDate: Map<string, CalendarAppointment[]>
  onCreate: (date: string, time?: string) => void
  onSelect: (appointment: CalendarAppointment) => void
}) {
  const nowMinutes = parseTimeToMinutes(getCurrentTimeInKolkata())

  return (
    <Card className="h-full overflow-hidden rounded-lg border-border bg-background shadow-none">
      <div className="calendar-time-scroll h-[min(72dvh,760px)] min-h-[440px] overflow-auto">
        <div className={cn(view === "day" ? "min-w-0" : "min-w-[760px]")}>
          <div
            className={cn(
              "sticky top-0 z-20 grid grid-cols-[58px_repeat(7,minmax(96px,1fr))] border-b border-border bg-background",
              view === "day" && "grid-cols-[58px_minmax(0,1fr)]"
            )}
          >
            <div className="sticky left-0 z-30 border-r border-border bg-background" />
            {(view === "day" ? [days[0]] : days).map((day, index) => {
              const weekday = view === "day" ? format(day, "EEEE") : WEEKDAYS[index]
              const key = dateKey(day)
              return (
                <div
                  key={key}
                  className={cn(
                    "flex h-[58px] flex-col items-center justify-center border-r border-border",
                    key === selectedDateStr && key !== todayStr && "bg-primary/[0.04]",
                    key === todayStr && "bg-primary/[0.035]"
                  )}
                >
                  <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {view === "day" ? format(day, "EEEE") : weekday}
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 flex size-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums",
                      key === todayStr && "bg-primary text-primary-foreground"
                    )}
                  >
                    {format(day, "d")}
                  </span>
                </div>
              )
            })}
          </div>
          <div
            className={cn(
              "grid grid-cols-[58px_repeat(7,minmax(96px,1fr))]",
              view === "day" && "grid-cols-[58px_minmax(0,1fr)]"
            )}
            style={{ height: GRID_MINUTES * PIXELS_PER_MINUTE }}
          >
            <div className="sticky left-0 z-10 border-r border-border bg-background">
              {HOUR_MARKS.slice(0, -1).map((hour) => (
                <div
                  key={hour}
                  className="relative h-[96px] border-b border-border/70"
                >
                  <span
                    className={cn(
                      "absolute right-2 bg-background px-1 text-[10px] tabular-nums text-muted-foreground",
                      hour === OPD_START_HOUR ? "top-1" : "-top-2"
                    )}
                  >
                    {time24Label(hour * 60)}
                  </span>
                </div>
              ))}
            </div>
            {(view === "day" ? [days[0]] : days).map((day) => {
              const key = dateKey(day)
              const dayAppointments = appointmentsByDate.get(key) ?? []
              const showNow = key === todayStr && nowMinutes >= OPD_START_HOUR * 60 && nowMinutes <= OPD_END_HOUR * 60
              return (
                <div
                  key={key}
                  className={cn(
                    "relative border-r border-border",
                    key === selectedDateStr && key !== todayStr && "bg-primary/[0.025]",
                    key === todayStr && "bg-primary/[0.025]"
                  )}
                  style={{ height: GRID_MINUTES * PIXELS_PER_MINUTE }}
                >
                  {Array.from({ length: GRID_MINUTES / SLOT_MINUTES }, (_, i) => {
                    const offset = i * SLOT_MINUTES
                    const time = `${String(OPD_START_HOUR + Math.floor(offset / 60)).padStart(2, "0")}:${String(offset % 60).padStart(2, "0")}`
                    const slotMinutes = OPD_START_HOUR * 60 + offset
                    return (
                      <button
                        key={time}
                        type="button"
                        disabled={key < todayStr || (key === todayStr && slotMinutes < nowMinutes)}
                        onClick={() => onCreate(key, time)}
                        aria-label={`New appointment ${format(day, "EEEE, MMMM d")} at ${time24Label(OPD_START_HOUR * 60 + offset)}`}
                        className="absolute inset-x-0 z-0 border-b border-dashed border-border/70 hover:bg-primary/[0.045] focus-visible:bg-primary/[0.06] focus-visible:outline-none disabled:pointer-events-none"
                        style={{
                          top: offset * PIXELS_PER_MINUTE,
                          height: SLOT_MINUTES * PIXELS_PER_MINUTE,
                        }}
                      />
                    )
                  })}
                  {HOUR_MARKS.slice(1, -1).map((hour) => (
                    <div
                      key={hour}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 border-t border-border/70"
                      style={{ top: (hour - OPD_START_HOUR) * 60 * PIXELS_PER_MINUTE }}
                    />
                  ))}
                  {showNow && (
                    <div
                      aria-label="Current time"
                      className="pointer-events-none absolute left-0 right-0 z-[5] border-t-2 border-primary"
                      style={{ top: (nowMinutes - OPD_START_HOUR * 60) * PIXELS_PER_MINUTE }}
                    >
                      <span className="absolute -left-1 -top-[5px] size-2 rounded-full bg-primary" />
                    </div>
                  )}
                  {positionAppointments(dayAppointments).map(({ appointment, top, height, lane, laneCount }) => {
                    const status = STATUS_META[appointment.status]
                    const laneWidth = 100 / laneCount
                    return (
                      <button
                        key={appointment.id}
                        type="button"
                        onClick={() => onSelect(appointment)}
                        aria-label={`${appointment.patient_name}, ${appointment.timeLabel} to ${appointment.endLabel}, ${status.label}`}
                        className={cn(
                          "absolute z-10 flex flex-col items-start overflow-hidden rounded-md px-1.5 py-1 text-left text-[10px] leading-tight ring-1 ring-inset hover:brightness-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-2 sm:text-xs",
                          status.tone
                        )}
                        style={{
                          top,
                          height,
                          left: `calc(${lane * laneWidth}% + 3px)`,
                          width: `calc(${laneWidth}% - 6px)`,
                        }}
                      >
                        <span className="w-full truncate font-semibold">{appointment.patient_name}</span>
                        {height >= 39 && (
                          <span className="w-full truncate tabular-nums">
                            {appointment.timeLabel} · {appointment.reason || status.label}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </Card>
  )
}

function AppointmentDetailsDialog({
  appointment,
  saving,
  onOpenChange,
  onEdit,
  onStatusChange,
  onRetryGoogleSync,
  retryingGoogleSync,
}: {
  appointment: CalendarAppointment | null
  saving: boolean
  onOpenChange: (open: boolean) => void
  onEdit: (appointment: CalendarAppointment) => void
  onStatusChange: (status: AppointmentStatus) => void
  onRetryGoogleSync: () => void
  retryingGoogleSync: boolean
}) {
  const status = appointment ? STATUS_META[appointment.status] : null
  return (
    <AppointmentDetailsContent
      appointment={appointment}
      status={status}
      saving={saving}
      onOpenChange={onOpenChange}
      onEdit={onEdit}
      onStatusChange={onStatusChange}
      onRetryGoogleSync={onRetryGoogleSync}
      retryingGoogleSync={retryingGoogleSync}
    />
  )
}

function AppointmentDetailsContent({
  appointment,
  status,
  saving,
  onOpenChange,
  onEdit,
  onStatusChange,
  onRetryGoogleSync,
  retryingGoogleSync,
}: {
  appointment: CalendarAppointment | null
  status: { label: string; tone: string } | null
  saving: boolean
  onOpenChange: (open: boolean) => void
  onEdit: (appointment: CalendarAppointment) => void
  onStatusChange: (status: AppointmentStatus) => void
  onRetryGoogleSync: () => void
  retryingGoogleSync: boolean
}) {
  const [cancelConfirmOpen, setCancelConfirmOpen] = React.useState(false)
  return (
    <>
      <Dialog open={Boolean(appointment)} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
          {appointment && status && (
            <>
              <DialogHeader>
                <DialogTitle>{appointment.patient_name}</DialogTitle>
                <DialogDescription>
                  OP No. {appointment.patient_op || "Not available"}
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-4">
                <Badge variant="outline" className={cn("w-fit ring-1 ring-inset", status.tone)}>
                  {status.label}
                </Badge>
                <dl className="grid grid-cols-[92px_1fr] gap-x-3 gap-y-3 text-sm">
                  <dt className="text-muted-foreground">Date</dt>
                  <dd className="font-medium">{format(localDate(appointment.date), "EEEE, d MMMM yyyy")}</dd>
                  <dt className="text-muted-foreground">Time</dt>
                  <dd className="flex items-center gap-1.5 font-medium tabular-nums">
                    <Clock3 aria-hidden="true" className="size-4 text-muted-foreground" />
                    {appointment.timeLabel}–{appointment.endLabel}
                  </dd>
                  <dt className="text-muted-foreground">Reason</dt>
                  <dd>{appointment.reason || "No reason recorded"}</dd>
                  <dt className="text-muted-foreground">Notes</dt>
                  <dd className="whitespace-pre-wrap">{appointment.notes || "No notes"}</dd>
                  <dt className="text-muted-foreground">Calendar sync</dt>
                  <dd className="space-y-1">
                    <span className="font-medium">
                      {appointment.google_sync_status === "synced" ? "Synced" :
                        appointment.google_sync_status === "failed" ? "Failed" :
                          appointment.google_sync_status === "cancelled" ? "Cancelled" :
                            appointment.google_sync_status === "pending" ? "Waiting to sync" : "Not synced"}
                    </span>
                    {appointment.google_sync_status === "failed" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-destructive">{appointment.google_sync_error || "Synchronization failed."}</span>
                        <Button variant="outline" size="sm" disabled={retryingGoogleSync} onClick={onRetryGoogleSync}>
                          {retryingGoogleSync ? "Queuing…" : "Retry"}
                        </Button>
                      </div>
                    )}
                    {appointment.google_sync_status === "synced" && appointment.google_sync_error ? (
                      <p className="text-xs text-muted-foreground">{appointment.google_sync_error}</p>
                    ) : appointment.google_sync_status === "synced" && appointment.patient_email ? (
                      <p className="text-xs text-muted-foreground">Invitation addressed to {appointment.patient_email}</p>
                    ) : appointment.google_sync_status === "synced" ? (
                      <p className="text-xs text-muted-foreground">No patient email; invitation skipped.</p>
                    ) : null}
                    {appointment.google_sync_status === "synced" && appointment.google_synced_at && (
                      <p className="text-xs text-muted-foreground">Last synced {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(appointment.google_synced_at))}</p>
                    )}
                  </dd>
                </dl>
                <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/patients/${appointment.patient_id}`}>
                      <UserRound aria-hidden="true" />
                      View patient
                    </Link>
                  </Button>
                  {appointment.status === "scheduled" && (
                    <DashboardButton variant="secondary" size="sm" onClick={() => onEdit(appointment)}>
                      Edit appointment
                    </DashboardButton>
                  )}
                </div>
                {appointment.status === "scheduled" && (
                  <div className="flex flex-wrap gap-2">
                    <DashboardButton size="sm" disabled={saving} onClick={() => onStatusChange("completed")}>
                      Mark completed
                    </DashboardButton>
                    <DashboardButton variant="secondary" size="sm" disabled={saving} onClick={() => onStatusChange("no_show")}>
                      Mark no-show
                    </DashboardButton>
                    <DashboardButton
                      variant="ghost"
                      size="sm"
                      disabled={saving}
                      className="text-destructive"
                      onClick={() => setCancelConfirmOpen(true)}
                    >
                      Cancel appointment
                    </DashboardButton>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <DashboardConfirmDialog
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
