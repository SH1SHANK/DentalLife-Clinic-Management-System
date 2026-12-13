import * as React from "react"
import { Link, useNavigate } from "react-router"
import {
  AlertCircle,
  CalendarDays,
  CalendarPlus,
  Ellipsis,
  RefreshCw,
  Search,
  Stethoscope,
  User,
  UserPlus,
} from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/shared/ui/composites"
import { Button } from "@/shared/ui/primitives/button"
import { Input } from "@/shared/ui/primitives/input"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { useShellHeader } from "@/shared/ui/shell"
import { useAuth } from "@/features/auth"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import {
  CLINIC_TIMEZONE,
  OPD_END_HOUR,
  OPD_START_HOUR,
  formatDateIN,
  getCurrentTimeInKolkata,
  isoToKolkataParts,
  parseTimeToMinutes,
} from "@/shared/lib/date"
import { useQuery } from "@tanstack/react-query"
import { loadDashboardSnapshot } from "@/features/dashboard/api/dashboard"
import { dashboardKeys, dashboardPolicy } from "@/features/dashboard/api/query-keys"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import {
  AppointmentDialog,
  AppointmentResolveDialog,
  transitionAppointmentStatus,
  type AppointmentStatus,
  type NormalizedAppointment,
} from "@/features/appointments"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import {
  ClinicalVisitDialog,
  type ConsultationPatient,
} from "@/features/clinical-records"
import {
  getRecentPatients,
  recordRecentPatient,
  searchPatients,
  type PalettePatientResult,
} from "@/features/patients"
import { isSupabaseConfigured } from "@/shared/config/env"
import { cn } from "@/shared/lib/utils"
import { RailItem, SectionHeading, StatusChip } from "@/features/dashboard/components"

interface WalkInPatientOption extends PalettePatientResult {
  email: string | null
  medical_alerts: string | null
}

/**
 * Today — the daily clinical operations workspace (Phase 13.6, redesigned
 * around big quick actions).
 *
 * A hero row — big patient search, big New Patient and New Appointment
 * actions — sits on top; needs-attention (only when actionable), today's
 * appointments with contextual actions, upcoming appointments, and
 * recently added patients follow below. No database-wide metric strips,
 * duplicated next-appointment banners, decorative progress or week
 * visualizations (Calendar owns those).
 */
export function DashboardPage() {
  const { can, state: authState } = useAuth()
  const canViewAccessRequests = can("team.view")
  const canManagePatients = can("patients.manage")
  const [updatedAt, setUpdatedAt] = React.useState(() => new Date())
  const [consultationAppt, setConsultationAppt] =
    React.useState<NormalizedAppointment | null>(null)
  const [selectedApptId, setSelectedApptId] = React.useState<string | null>(null)
  const [resolveAppt, setResolveAppt] =
    React.useState<NormalizedAppointment | null>(null)
  const [resolving, setResolving] = React.useState(false)
  const [editingAppt, setEditingAppt] =
    React.useState<NormalizedAppointment | null>(null)
  const [walkInPickerOpen, setWalkInPickerOpen] = React.useState(false)
  const [walkInSearch, setWalkInSearch] = React.useState("")
  const [debouncedWalkInSearch, setDebouncedWalkInSearch] = React.useState("")
  const [walkInPatient, setWalkInPatient] = React.useState<ConsultationPatient | null>(null)

  React.useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedWalkInSearch(walkInSearch.trim()),
      walkInSearch.trim() ? 180 : 0,
    )
    return () => window.clearTimeout(timer)
  }, [walkInSearch])
  const [followUpPatient, setFollowUpPatient] =
    React.useState<ConsultationPatient | null>(null)
  const [bookOpen, setBookOpen] = React.useState(false)
  const navigate = useNavigate()
  const [heroSearch, setHeroSearch] = React.useState("")
  const [debouncedHeroSearch, setDebouncedHeroSearch] = React.useState("")

  React.useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedHeroSearch(heroSearch.trim()),
      heroSearch.trim() ? 200 : 0,
    )
    return () => window.clearTimeout(timer)
  }, [heroSearch])

  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const snapshotQuery = useQuery({
    queryKey: dashboardKeys.snapshot(identity, canViewAccessRequests),
    queryFn: () => {
      if (!isSupabaseConfigured) throw new Error("Database client is not configured.")
      return loadDashboardSnapshot({ includeAccessRequests: canViewAccessRequests })
    },
    enabled: authState.status === "ready",
    ...dashboardPolicy,
  })
  const heroSearchQuery = useQuery({
    queryKey: ["today-hero-search", identity, debouncedHeroSearch] as const,
    queryFn: () =>
      searchPatients<PalettePatientResult>({
        query: debouncedHeroSearch,
        limit: 8,
        select: "id, op_number, full_name, phone",
      }),
    enabled:
      can("patients.view") &&
      isSupabaseConfigured &&
      debouncedHeroSearch.length >= 1,
    ...dashboardPolicy,
  })
  const heroSearchResults =
    debouncedHeroSearch === heroSearch.trim()
      ? (heroSearchQuery.data?.rows ?? [])
      : []

  const walkInSearchQuery = useQuery({
    queryKey: ["today-walkin-search", identity, debouncedWalkInSearch] as const,
    queryFn: () =>
      searchPatients<WalkInPatientOption>({
        query: debouncedWalkInSearch,
        limit: 8,
        select: "id, op_number, full_name, phone, email, medical_alerts",
      }),
    enabled:
      walkInPickerOpen &&
      can("patients.view") &&
      isSupabaseConfigured &&
      debouncedWalkInSearch.length >= 1,
    ...dashboardPolicy,
  })
  const walkInResults =
    debouncedWalkInSearch === walkInSearch.trim()
      ? (walkInSearchQuery.data?.rows ?? [])
      : []

  const snapshot = snapshotQuery.data ?? null
  const loading = snapshotQuery.isPending
  const error = snapshotQuery.isError
    ? "Could not load today's work. Check your connection and try again."
    : null
  const load = React.useCallback(() => {
    setUpdatedAt(new Date())
    void snapshotQuery.refetch()
  }, [snapshotQuery])

  React.useEffect(() => {
    const interval = window.setInterval(() => setUpdatedAt(new Date()), 60_000)
    return () => window.clearInterval(interval)
  }, [])

  const headerConfig = React.useMemo(() => ({ title: "Today" }), [])
  useShellHeader(headerConfig)

  const nowTime = getCurrentTimeInKolkata(updatedAt)
  const nowMinutes = parseTimeToMinutes(nowTime)
  const todayLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: CLINIC_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(updatedAt)

  const visitAppointmentIdSet = React.useMemo(
    () => new Set(snapshot?.visitAppointmentIds ?? []),
    [snapshot?.visitAppointmentIds],
  )
  const recentPatients = React.useMemo(
    () => (authState.status === "ready" ? getRecentPatients(authState.userId) : []),
    // Re-read on each snapshot refresh so newly opened records appear.
    [authState, snapshot], // eslint-disable-line react-hooks/exhaustive-deps
  )

  const startOf = (appt: NormalizedAppointment) =>
    parseTimeToMinutes(isoToKolkataParts(appt.start_at).time24)
  const endOf = (appt: NormalizedAppointment) =>
    parseTimeToMinutes(isoToKolkataParts(appt.end_at).time24)
  const isPastDue = (appt: NormalizedAppointment) =>
    appt.status === "scheduled" && endOf(appt) <= nowMinutes
  const isNow = (appt: NormalizedAppointment) =>
    appt.status === "scheduled" && startOf(appt) <= nowMinutes && nowMinutes < endOf(appt)
  const nextAppointment = snapshot?.today.find(
    (appt) => appt.status === "scheduled" && startOf(appt) >= nowMinutes,
  )
  const completedToday =
    snapshot?.today.filter((appt) => appt.status === "completed").length ?? 0
  const remainingToday =
    snapshot?.today.filter((appt) => appt.status === "scheduled").length ?? 0

  const pastDueToday = (snapshot?.today ?? []).filter(isPastDue)
  const currentAppt = (snapshot?.today ?? []).find(isNow)
  // Next Up priority: unresolved past-due first, then the appointment in
  // progress, then the next scheduled today.
  const heroAppt = pastDueToday[0] ?? currentAppt ?? nextAppointment ?? null
  const heroLabel = pastDueToday[0]
    ? "Past due"
    : currentAppt
      ? "Now"
      : "Next up"

  const upcomingByDate = React.useMemo(() => {
    const groups = new Map<string, NormalizedAppointment[]>()
    for (const appt of snapshot?.week ?? []) {
      if (appt.status !== "scheduled") continue
      const list = groups.get(appt.date) ?? []
      list.push(appt)
      groups.set(appt.date, list)
    }
    return [...groups.entries()].slice(0, 3)
  }, [snapshot?.week])

  // Single-row day calendar geometry: time-proportional blocks across
  // clinic hours, stacking into lanes only when appointments overlap.
  const DAY_START_MINS = OPD_START_HOUR * 60
  const DAY_END_MINS = OPD_END_HOUR * 60
  const dayPct = (mins: number) =>
    Math.min(100, Math.max(0, ((mins - DAY_START_MINS) / (DAY_END_MINS - DAY_START_MINS)) * 100))
  const laneAssignments = React.useMemo(() => {
    const laneEnds: number[] = []
    const assignments = new Map<string, number>()
    for (const appt of [...(snapshot?.today ?? [])].sort(
      (a, b) => startOf(a) - startOf(b),
    )) {
      const start = startOf(appt)
      let lane = laneEnds.findIndex((end) => end <= start)
      if (lane === -1) {
        lane = laneEnds.length
        laneEnds.push(endOf(appt))
      } else {
        laneEnds[lane] = endOf(appt)
      }
      assignments.set(appt.id, lane)
    }
    return { assignments, laneCount: Math.max(1, laneEnds.length) }
  }, [snapshot?.today]) // eslint-disable-line react-hooks/exhaustive-deps
  const selectedAppt =
    (snapshot?.today ?? []).find((appt) => appt.id === selectedApptId) ??
    heroAppt ??
    (snapshot?.today ?? [])[0] ??
    null

  const consultationPatient = (appt: NormalizedAppointment): ConsultationPatient => ({
    id: appt.patient_id,
    full_name: appt.patient_name,
    op_number: appt.patient_op,
    phone: appt.patient_phone ?? null,
    email: appt.patient_email,
    medical_alerts: appt.patient_medical_alerts ?? null,
  })

  const openFollowUpBooking = (patient: ConsultationPatient) => {
    setFollowUpPatient(patient)
    setBookOpen(true)
  }

  const selectWalkInPatient = (patient: WalkInPatientOption) => {
    if (authState.status === "ready") {
      recordRecentPatient(authState.userId, patient)
    }
    setWalkInPatient({
      id: patient.id,
      full_name: patient.full_name,
      op_number: patient.op_number,
      phone: patient.phone,
      email: patient.email,
      medical_alerts: patient.medical_alerts,
    })
    setWalkInPickerOpen(false)
    setWalkInSearch("")
    setDebouncedWalkInSearch("")
  }

  const selectHeroPatient = (patient: PalettePatientResult) => {
    if (authState.status === "ready") {
      recordRecentPatient(authState.userId, patient)
    }
    setHeroSearch("")
    setDebouncedHeroSearch("")
    navigate(`/patients/${patient.id}`)
  }

  // Recent Patients (13.6.1): session-accessed records first; recently
  // registered patients are a clearly labelled fallback only when no
  // session history exists yet. Never label registrations as accessed.
  const recentPatientRows = recentPatients.slice(0, 5)
  const registeredFallback = snapshot?.recentRegistrations ?? []

  const shortcutLabel = React.useMemo(
    () =>
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
        ? "⌘K"
        : "Ctrl+K",
    [],
  )

  const handleResolveStatus = async (status: AppointmentStatus) => {
    if (!resolveAppt || resolving) return
    setResolving(true)
    try {
      const result = await transitionAppointmentStatus(resolveAppt, status)
      if (!result.ok) {
        notifyError(
          result.stale
            ? "Appointment changed elsewhere. The day has been refreshed."
            : "Could not update this appointment.",
          result.stale ? undefined : { description: result.message },
        )
        load()
        return
      }
      notifySuccess(
        status === "completed"
          ? "Appointment completed without a visit."
          : status === "no_show"
            ? "Appointment marked no-show."
            : "Appointment cancelled.",
      )
      setResolveAppt(null)
      load()
    } catch {
      notifyError("Could not update this appointment. Check your connection and try again.")
    } finally {
      setResolving(false)
    }
  }

  const bookAgainFor = (appt: NormalizedAppointment) => {
    setFollowUpPatient(consultationPatient(appt))
    setBookOpen(true)
  }

  /**
   * One primary action per row, following the appointment's actual state.
   * Secondary actions live in the row overflow menu (see `rowMenu`).
   */
  const primaryAction = (appt: NormalizedAppointment) => {
    if (appt.status === "completed") {
      if (visitAppointmentIdSet.has(appt.id)) {
        return (
          <Button asChild variant="secondary" size="sm">
            <Link to={`/patients/${appt.patient_id}`}>View visit</Link>
          </Button>
        )
      }
      if (!canManagePatients) return null
      return (
        <Button size="sm" onClick={() => setConsultationAppt(appt)}>
          Record visit
        </Button>
      )
    }
    if (appt.status === "cancelled") {
      if (!can("appointments.view")) return null
      return (
        <Button size="sm" onClick={() => bookAgainFor(appt)}>
          Book again
        </Button>
      )
    }
    if (appt.status === "no_show") {
      if (!can("appointments.view")) return null
      return (
        <Button size="sm" onClick={() => bookAgainFor(appt)}>
          Reschedule
        </Button>
      )
    }
    // scheduled
    if (!canManagePatients) {
      return (
        <Button asChild variant="secondary" size="sm">
          <Link to="/calendar">View appointment</Link>
        </Button>
      )
    }
    if (isPastDue(appt)) {
      return (
        <Button size="sm" onClick={() => setResolveAppt(appt)}>
          Resolve
        </Button>
      )
    }
    if (isNow(appt) || appt.id === nextAppointment?.id) {
      return (
        <Button size="sm" onClick={() => setConsultationAppt(appt)}>
          Start visit
        </Button>
      )
    }
    return (
      <Button asChild variant="secondary" size="sm">
        <Link to="/calendar">View appointment</Link>
      </Button>
    )
  }

  const rowMenu = (appt: NormalizedAppointment) => {
    const isFutureScheduled =
      appt.status === "scheduled" && !isPastDue(appt) && appt.id !== nextAppointment?.id && !isNow(appt)
    return (
      <Menu>
        <MenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`More actions for ${appt.patient_name}`}
            className="text-text-muted"
          >
            <Ellipsis aria-hidden="true" className="size-4" />
          </Button>
        </MenuTrigger>
        <MenuContent align="end" className="w-52">
          {canManagePatients && isFutureScheduled && (
              <MenuItem className="min-h-10" onSelect={() => setConsultationAppt(appt)}>
                <Stethoscope aria-hidden="true" /> Start visit
              </MenuItem>
            )}
          <MenuItem className="min-h-10" asChild>
            <Link to={`/patients/${appt.patient_id}`}>
              <User aria-hidden="true" /> View patient
            </Link>
          </MenuItem>
          {appt.status !== "scheduled" && (
            <MenuItem className="min-h-10" asChild>
              <Link to="/calendar">
                <CalendarDays aria-hidden="true" /> Open in Calendar
              </Link>
            </MenuItem>
          )}
          {appt.status === "completed" && can("appointments.view") && (
            <MenuItem className="min-h-10" onSelect={() => bookAgainFor(appt)}>
              <CalendarPlus aria-hidden="true" /> Book follow-up
            </MenuItem>
          )}
        </MenuContent>
      </Menu>
    )
  }

  return (
    <div>
      <div className="w-full space-y-4 px-4 py-4 sm:px-6 sm:py-6">
        {/* Daily context */}
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 px-1">
          <div>
            <p className="font-heading text-[22px] leading-7 font-semibold tracking-[-0.015em] text-foreground">
              {todayLabel}
            </p>
            {snapshot && (
              <p className="mt-0.5 text-sm text-text-muted tabular-nums">
                {snapshot.today.length === 0
                  ? "No appointments booked today."
                  : `${remainingToday} remaining · ${completedToday} completed`}
              </p>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-text-muted">
            <span className="tabular-nums">Updated {nowTime}</span>
            <Button variant="ghost" size="icon-sm" onClick={load} aria-label="Refresh today">
              <RefreshCw aria-hidden="true" className="size-3.5" />
            </Button>
          </span>
        </div>

      <section
        aria-label="Quick actions"
        className="rounded-xl border border-border bg-white px-4 py-5 shadow-(--shadow-elev-1) sm:px-6"
      >
        <div className="w-full">
          {can("patients.view") && (
            <form
              className="relative"
              onSubmit={(event) => {
                event.preventDefault()
                if (heroSearchResults[0]) selectHeroPatient(heroSearchResults[0])
              }}
            >
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-4 top-1/2 z-10 size-5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={heroSearch}
                onChange={(event) => setHeroSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setHeroSearch("")
                    setDebouncedHeroSearch("")
                  }
                }}
                placeholder="Search patients by name, phone, or OP number…"
                aria-label="Search patients by name, phone, or OP number"
                className="h-12 rounded-lg bg-white pl-11 pr-20 text-base shadow-elev-1 placeholder:text-text-muted sm:text-base"
              />
              {heroSearchQuery.isFetching ? (
                <Spinner
                  aria-hidden="true"
                  className="absolute right-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(new CustomEvent("dentallife:open-command-palette"))
                  }
                  aria-label={`Open command palette (${shortcutLabel})`}
                  title={`Open command palette (${shortcutLabel})`}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-border bg-surface px-1.5 py-0.5 text-[11px] font-medium text-text-muted transition-colors hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {shortcutLabel}
                </button>
              )}
              {debouncedHeroSearch && (
                <div className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-xl border border-border bg-white shadow-lg">
                  {heroSearchResults.length > 0 ? (
                    <ul className="divide-y divide-border" role="listbox" aria-label="Patient results">
                      {heroSearchResults.map((patient) => (
                        <li key={patient.id}>
                          <button
                            type="button"
                            onClick={() => selectHeroPatient(patient)}
                            className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-section font-semibold">
                                {patient.full_name}
                              </span>
                              {patient.phone && (
                                <span className="block truncate text-sm text-muted-foreground tabular-nums">
                                  {patient.phone}
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                              {patient.op_number}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : heroSearchQuery.isFetching ? (
                    <p className="px-4 py-3 text-sm text-muted-foreground">Searching…</p>
                  ) : (
                    <p className="px-4 py-3 text-sm text-muted-foreground">
                      No patients match “{debouncedHeroSearch}”.{" "}
                      {can("patients.manage") && (
                        <Link
                          to="/patients/new"
                          className="font-semibold text-primary underline-offset-4 hover:underline"
                        >
                          Register a new patient
                        </Link>
                      )}
                    </p>
                  )}
                </div>
              )}
            </form>
          )}

          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {can("patients.manage") && (
              <Button asChild variant="primary" className="h-14 justify-start gap-3.5 rounded-lg px-4 shadow-elev-1">
                <Link to="/patients/new">
                  <UserPlus aria-hidden="true" className="size-6 shrink-0" />
                  <span className="flex flex-col items-start gap-0.5">
                    <span className="text-base leading-5 font-semibold">New Patient</span>
                    <span className="text-[11px] leading-4 font-normal opacity-75">
                      Register &amp; start consultation
                    </span>
                  </span>
                </Link>
              </Button>
            )}
            {can("appointments.view") && (
              <Button
                type="button"
                variant="secondary"
                className="h-14 justify-start gap-3.5 rounded-lg px-4"
                onClick={() => {
                  setFollowUpPatient(null)
                  setEditingAppt(null)
                  setBookOpen(true)
                }}
              >
                <CalendarPlus aria-hidden="true" className="size-6 shrink-0" />
                <span className="flex flex-col items-start gap-0.5">
                  <span className="text-base leading-5 font-semibold">New Appointment</span>
                  <span className="text-[11px] leading-4 font-normal opacity-75">
                    Book a visit for a patient
                  </span>
                </span>
              </Button>
            )}
            {can("patients.manage") && (
              <Button
                type="button"
                variant="secondary"
                className="h-14 justify-start gap-3.5 rounded-lg px-4"
                onClick={() => setWalkInPickerOpen(true)}
              >
                <Stethoscope aria-hidden="true" className="size-6 shrink-0" />
                <span className="flex flex-col items-start gap-0.5">
                  <span className="text-base leading-5 font-semibold">New Visit</span>
                  <span className="text-[11px] leading-4 font-normal opacity-75">
                    Existing patient · no appointment needed
                  </span>
                </span>
              </Button>
            )}
          </div>
        </div>
      </section>

      {error && (
        <div>
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <span>{error}</span>
              <Button variant="secondary" size="sm" onClick={load}>
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      )}

      {loading && !snapshot ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-36 w-full rounded-xl" />
          <Skeleton className="h-56 w-full rounded-xl" />
        </div>
      ) : snapshot ? (
        <>
          <div className="overflow-hidden rounded-xl border border-border bg-white shadow-(--shadow-elev-1)">
              <section aria-labelledby="schedule-title" className="min-w-0 px-4 py-4 sm:px-5">
              <SectionHeading
                id="schedule-title"
                title="Today's appointments"
                action={
                  <div className="flex items-center gap-3.5 text-[11px] text-text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <span aria-hidden="true" className="size-2 rounded-full bg-blue-500" />
                      Scheduled
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span aria-hidden="true" className="size-2 rounded-full bg-green-500" />
                      Completed
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span aria-hidden="true" className="size-2 rounded-full bg-red-400" />
                      Cancelled
                    </span>
                  </div>
                }
              />

              {snapshot.today.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  Nothing on the books today.{" "}
                  {can("appointments.view") && (
                    <Link
                      to="/calendar"
                      className="font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      Book the first appointment
                    </Link>
                  )}
                </p>
              ) : (
                <>
                  {heroAppt ? (
                    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg bg-primary-soft px-4 py-3.5">
                      <div className="shrink-0">
                        <p
                          className={cn(
                            "text-[11px] font-semibold tracking-[0.12em] uppercase",
                            heroLabel === "Past due" ? "text-warning-text" : "text-primary-hover",
                          )}
                        >
                          {heroLabel}
                        </p>
                        <p className="mt-0.5 font-heading text-xl leading-6 font-semibold tracking-[-0.015em] tabular-nums">
                          {heroAppt.timeLabel}
                          <span className="text-base font-normal text-text-muted">
                            {" "}
                            – {heroAppt.endLabel}
                          </span>
                        </p>
                      </div>
                      <div className="min-w-0 flex-[1_1_220px]">
                        <Link
                          to={`/patients/${heroAppt.patient_id}`}
                          className="truncate font-heading text-lg leading-6 font-semibold tracking-[-0.015em] underline-offset-4 hover:underline"
                        >
                          {heroAppt.patient_name}
                        </Link>
                        <p className="truncate text-[13px] text-text-muted">
                          <span className="tabular-nums">{heroAppt.patient_op}</span>
                          {heroAppt.reason ? ` · ${heroAppt.reason}` : ""}
                          {heroAppt.invitation_status === "sent" && " · Invitation requested"}
                          {heroAppt.invitation_status === "failed" && (
                            <span className="text-danger-text"> · Invitation failed</span>
                          )}
                        </p>
                      </div>
                      <div className="ml-auto flex items-center gap-1.5">
                        {primaryAction(heroAppt)}
                        <Button asChild variant="ghost" size="sm">
                          <Link to="/calendar">Calendar</Link>
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-3 text-sm text-text-muted tabular-nums">
                      No appointments remaining today · {completedToday} completed
                    </p>
                  )}

                  {/* Single-row day calendar */}
                  <div className="mt-4">
                    <div
                      className="relative overflow-hidden rounded-lg bg-[var(--color-surface-low)]"
                      style={{ height: laneAssignments.laneCount * 44 + 12 }}
                      role="group"
                      aria-label="Today's appointments by time"
                    >
                      {Array.from({ length: OPD_END_HOUR - OPD_START_HOUR + 1 }, (_, i) => (
                        <span
                          key={i}
                          aria-hidden="true"
                          className="absolute inset-y-0 w-px bg-border/70"
                          style={{ left: `${(i / (OPD_END_HOUR - OPD_START_HOUR)) * 100}%` }}
                        />
                      ))}
                      {nowMinutes >= DAY_START_MINS && nowMinutes <= DAY_END_MINS && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-0 z-10 w-[2px] bg-red-500"
                          style={{ left: `${dayPct(nowMinutes)}%` }}
                        />
                      )}
                      {snapshot.today.map((appt) => {
                        const lane = laneAssignments.assignments.get(appt.id) ?? 0
                        const left = dayPct(startOf(appt))
                        const width = Math.max(4, dayPct(endOf(appt)) - left)
                        const isSelected = selectedAppt?.id === appt.id
                        const blockClass =
                          appt.status === "completed"
                            ? "border-green-300 bg-green-100 text-green-950 hover:bg-green-200/70"
                            : appt.status === "cancelled"
                              ? "border-red-300 bg-red-100 text-red-600 line-through hover:bg-red-200/70"
                              : appt.status === "no_show"
                                ? "border-gray-300 bg-gray-200 text-gray-600 hover:bg-gray-300/70"
                                : "border-blue-300 bg-blue-100 text-blue-950 hover:bg-blue-200/70"
                        return (
                          <button
                            key={appt.id}
                            type="button"
                            onClick={() => setSelectedApptId(appt.id)}
                            aria-pressed={isSelected}
                            aria-label={`${appt.patient_name}, ${appt.timeLabel} to ${appt.endLabel}, ${appt.status.replace("_", " ")}${appt.reason ? `, ${appt.reason}` : ""}`}
                            title={`${appt.patient_name} · ${appt.timeLabel}–${appt.endLabel}${appt.reason ? ` · ${appt.reason}` : ""}`}
                            className={cn(
                              "absolute flex flex-col justify-center truncate rounded-md border px-2.5 text-left shadow-elev-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              blockClass,
                              isSelected && "ring-2 ring-primary ring-offset-1",
                            )}
                            style={{
                              left: `calc(${left}% + 2px)`,
                              width: `calc(${width}% - 4px)`,
                              top: lane * 44 + 6,
                              height: 34,
                            }}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current opacity-70" />
                              <span className="min-w-0 truncate text-xs leading-4 font-semibold">
                                {width >= 9
                                  ? appt.patient_name
                                  : appt.patient_name.split(" ")[0]}
                              </span>
                            </span>
                            <span className="truncate pl-3 text-[10px] leading-3 tabular-nums opacity-75">
                              {appt.timeLabel}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                    <div className="relative mt-1.5 h-4" aria-hidden="true">
                      {Array.from({ length: 6 }, (_, i) => OPD_START_HOUR + i * 2).map((hour) => (
                        <span
                          key={hour}
                          className="absolute -translate-x-1/2 text-[10px] whitespace-nowrap text-text-muted tabular-nums"
                          style={{ left: `${dayPct(hour * 60)}%` }}
                        >
                          {new Intl.DateTimeFormat("en-IN", {
                            hour: "numeric",
                          }).format(new Date(2026, 0, 1, hour))}
                        </span>
                      ))}
                      <span
                        className="absolute -translate-x-1/2 text-[10px] whitespace-nowrap text-text-muted tabular-nums"
                        style={{ left: "100%" }}
                      >
                        {new Intl.DateTimeFormat("en-IN", { hour: "numeric" }).format(
                          new Date(2026, 0, 1, OPD_END_HOUR),
                        )}
                      </span>
                    </div>
                  </div>

                  {selectedAppt && (
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-3">
                      <span className="min-w-0 flex-[1_1_240px]">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <Link
                            to={`/patients/${selectedAppt.patient_id}`}
                            className="truncate text-sm font-medium underline-offset-4 hover:underline"
                          >
                            {selectedAppt.patient_name}
                          </Link>
                          <span className="text-[11px] tabular-nums text-text-muted">
                            {selectedAppt.patient_op}
                          </span>
                          <span className="text-[13px] tabular-nums text-text-muted">
                            {selectedAppt.timeLabel}–{selectedAppt.endLabel}
                          </span>
                        </span>
                        <span className="block truncate text-[13px] text-text-muted">
                          {selectedAppt.reason ?? "Appointment"}
                          {selectedAppt.invitation_status === "failed" && (
                            <span className="text-[11px] text-danger-text">
                              {" "}
                              · Invitation failed
                            </span>
                          )}
                          {selectedAppt.invitation_status === "sent" && (
                            <span className="text-[11px]"> · Invitation requested</span>
                          )}
                        </span>
                      </span>
                      <StatusChip status={selectedAppt.status} />
                      {primaryAction(selectedAppt)}
                      {rowMenu(selectedAppt)}
                    </div>
                  )}
                </>
              )}
            </section>
          </div>

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            <section
              aria-labelledby="upcoming-title"
              className="min-w-0 rounded-xl border border-border bg-white p-4 shadow-(--shadow-elev-1) sm:p-5 lg:col-span-7"
            >
              <SectionHeading
                id="upcoming-title"
                title="Upcoming Appointments"
                meta={
                  snapshot.upcomingCount > 0
                    ? `${snapshot.upcomingCount} scheduled`
                    : undefined
                }
                action={
                  <Link
                    to="/calendar"
                    className="text-xs font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    Open calendar
                  </Link>
                }
              />
              {upcomingByDate.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  Nothing scheduled in the next 7 days.
                </p>
              ) : (
                upcomingByDate.map(([date, items]) => (
                  <div key={date} className="mt-3">
                    <h3 className="text-xs font-medium text-text-muted tabular-nums">
                      {formatDateIN(date)}
                    </h3>
                    <ul className="mt-1 divide-y divide-border">
                      {items.slice(0, 5).map((appt) => (
                        <RailItem
                          key={appt.id}
                          to={`/patients/${appt.patient_id}`}
                          dot="bg-[var(--status-scheduled-fg)]"
                          title={appt.patient_name}
                          sub={`${appt.patient_op}${appt.reason ? ` · ${appt.reason}` : ""}`}
                          right={appt.timeLabel}
                        />
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </section>

            <aside
              aria-labelledby="recent-title"
              className="min-w-0 rounded-xl border border-border bg-white p-4 shadow-(--shadow-elev-1) sm:p-5 lg:col-span-5"
            >
              <SectionHeading
                id="recent-title"
                title="Recent Patients"
                action={
                  <Link
                    to="/patients"
                    className="text-xs font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    All patients
                  </Link>
                }
              />
              {recentPatientRows.length > 0 ? (
                <ul className="mt-1 divide-y divide-border">
                  {recentPatientRows.map((patient) => (
                    <RailItem
                      key={patient.id}
                      to={`/patients/${patient.id}`}
                      dot="bg-[var(--color-success)]"
                      title={patient.full_name}
                      sub={patient.op_number}
                      right="Accessed"
                    />
                  ))}
                </ul>
              ) : registeredFallback.length > 0 ? (
                <>
                  <p className="mt-2 text-xs text-text-muted">Recently registered</p>
                  <ul className="mt-1 divide-y divide-border">
                    {registeredFallback.map((patient) => (
                      <RailItem
                        key={patient.id}
                        to={`/patients/${patient.id}`}
                        dot="bg-[var(--color-success)]"
                        title={patient.full_name}
                        sub={patient.op_number}
                        right={formatDateIN(patient.created_at)}
                      />
                    ))}
                  </ul>
                </>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">
                  Patients you open in this session will appear here.
                </p>
              )}
            </aside>
          </div>
        </>
      ) : null}

      </div>

      <Dialog
        open={walkInPickerOpen}
        onOpenChange={(open) => {
          setWalkInPickerOpen(open)
          if (!open) {
            setWalkInSearch("")
            setDebouncedWalkInSearch("")
          }
        }}
      >
        <DialogContent mobileSheet className="max-w-md">
          <DialogHeader>
            <DialogTitle>New visit</DialogTitle>
            <DialogDescription>
              Choose an existing patient for an independent consultation
              today. No appointment is needed or changed.
            </DialogDescription>
          </DialogHeader>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={walkInSearch}
              onChange={(event) => setWalkInSearch(event.target.value)}
              placeholder="Search by name, phone, or OP number…"
              aria-label="Search for a patient for a walk-in visit"
              autoFocus
              className="h-11 bg-white pl-10 pr-10 shadow-elev-1 placeholder:text-text-muted"
            />
            {walkInSearchQuery.isFetching && (
              <Spinner
                aria-hidden="true"
                className="absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
            )}
          </div>
          <div className="max-h-[50dvh] overflow-y-auto">
            {!debouncedWalkInSearch ? (
              <p className="py-3 text-sm text-muted-foreground">
                Start typing to find the patient.
              </p>
            ) : walkInResults.length > 0 ? (
              <ul className="divide-y divide-border" role="listbox" aria-label="Patients">
                {walkInResults.map((patient) => (
                  <li key={patient.id}>
                    <button
                      type="button"
                      onClick={() => selectWalkInPatient(patient)}
                      className="flex w-full items-center gap-3 px-2 py-2.5 text-left hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {patient.full_name}
                        </span>
                        {patient.phone && (
                          <span className="block truncate text-[13px] text-muted-foreground tabular-nums">
                            {patient.phone}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {patient.op_number}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : walkInSearchQuery.isFetching ? (
              <p className="py-3 text-sm text-muted-foreground">Searching…</p>
            ) : (
              <p className="py-3 text-sm text-muted-foreground">
                No patients match “{debouncedWalkInSearch}”.
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {walkInPatient && (
        <ClinicalVisitDialog
          open
          onOpenChange={(next) => !next && setWalkInPatient(null)}
          patient={walkInPatient}
          appointment={null}
          onSaved={() => load()}
          onBookFollowUp={openFollowUpBooking}
        />
      )}

      {consultationAppt && (
        <ClinicalVisitDialog
          open
          onOpenChange={(open) => !open && setConsultationAppt(null)}
          patient={consultationPatient(consultationAppt)}
          appointment={{
            id: consultationAppt.id,
            start_at: consultationAppt.start_at,
            reason: consultationAppt.reason,
            status: consultationAppt.status,
          }}
          onSaved={() => load()}
          onBookFollowUp={openFollowUpBooking}
        />
      )}

      <AppointmentResolveDialog
        appointment={resolveAppt}
        saving={resolving}
        onOpenChange={(open) => !open && setResolveAppt(null)}
        onRecordPastVisit={(appt) => {
          setResolveAppt(null)
          setConsultationAppt(appt)
        }}
        onReschedule={(appt) => {
          setResolveAppt(null)
          setFollowUpPatient(null)
          setEditingAppt(appt)
          setBookOpen(true)
        }}
        onStatusChange={(status) => void handleResolveStatus(status)}
      />

      <AppointmentDialog
        open={bookOpen}
        onOpenChange={(open) => {
          setBookOpen(open)
          if (!open) {
            setFollowUpPatient(null)
            setEditingAppt(null)
          }
        }}
        editingAppointment={editingAppt}
        prefillPatient={
          followUpPatient
            ? {
                id: followUpPatient.id,
                full_name: followUpPatient.full_name,
                op_number: followUpPatient.op_number,
                phone: followUpPatient.phone,
                email: followUpPatient.email ?? null,
              }
            : null
        }
        onSaved={load}
      />
    </div>
  )
}
