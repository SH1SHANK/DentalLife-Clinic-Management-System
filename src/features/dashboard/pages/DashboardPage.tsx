import * as React from "react"
import { Link, useNavigate } from "react-router"
import {
  AlertCircle,
  CalendarPlus,
  Ellipsis,
  RefreshCw,
  Search,
  UserPlus,
} from "lucide-react"
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/shared/ui/composites"
import { Button } from "@/shared/ui/primitives/button"
import { Input } from "@/shared/ui/primitives/input"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { useShellHeader } from "@/shared/ui/shell"
import { useAuth } from "@/features/auth"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Badge } from "@/shared/ui/primitives/badge"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import {
  CLINIC_TIMEZONE,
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
  type NormalizedAppointment,
} from "@/features/appointments"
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

  const failedInvitations = React.useMemo(() => {
    if (!snapshot) return []
    const byId = new Map<string, NormalizedAppointment>()
    for (const appt of [...snapshot.today, ...snapshot.week]) {
      if (appt.invitation_status === "failed") byId.set(appt.id, appt)
    }
    return [...byId.values()]
  }, [snapshot])

  const pastDueToday = (snapshot?.today ?? []).filter(isPastDue)
  const completedWithoutVisit = (snapshot?.today ?? []).filter(
    (appt) => appt.status === "completed" && !visitAppointmentIdSet.has(appt.id),
  )
  const attentionCount =
    pastDueToday.length +
    completedWithoutVisit.length +
    failedInvitations.length +
    (canViewAccessRequests ? (snapshot?.pendingAccessCount ?? 0) : 0)
  const hasAttention =
    pastDueToday.length > 0 ||
    completedWithoutVisit.length > 0 ||
    failedInvitations.length > 0 ||
    (canViewAccessRequests && (snapshot?.pendingAccessCount ?? 0) > 0)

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
        <Button size="sm" onClick={() => setConsultationAppt(appt)}>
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

  /** Quieter resolution link used inside Needs attention (no duplicate primary). */
  const attentionAction = (appt: NormalizedAppointment) => {
    if (!canManagePatients) return null
    const label = appt.status === "completed" ? "Record visit" : "Resolve"
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="shrink-0 font-semibold text-primary"
        onClick={() => setConsultationAppt(appt)}
      >
        {label}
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
                Start visit
              </MenuItem>
            )}
          <MenuItem className="min-h-10" asChild>
            <Link to={`/patients/${appt.patient_id}`}>View patient</Link>
          </MenuItem>
          {appt.status !== "scheduled" && (
            <MenuItem className="min-h-10" asChild>
              <Link to="/calendar">Open in Calendar</Link>
            </MenuItem>
          )}
          {appt.status === "completed" && can("appointments.view") && (
            <MenuItem className="min-h-10" onSelect={() => bookAgainFor(appt)}>
              Book follow-up
            </MenuItem>
          )}
        </MenuContent>
      </Menu>
    )
  }

  return (
    <div>
      <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-4 sm:px-6 sm:py-6">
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
        <div className="mx-auto w-full max-w-[760px]">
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

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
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
            {hasAttention && (
              <section
                aria-labelledby="attention-title"
                className="border-b border-border border-l-[3px] border-l-[var(--color-warning)] px-4 py-3.5 sm:px-5"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle
                    aria-hidden="true"
                    className="size-4 shrink-0 text-[var(--color-warning)]"
                  />
                  <h2
                    id="attention-title"
                    className="font-heading text-[17px] leading-6 font-semibold tracking-[-0.01em] text-foreground"
                  >
                    Needs attention
                  </h2>
                  <span className="text-xs text-text-muted tabular-nums">
                    {attentionCount} item{attentionCount === 1 ? "" : "s"}
                  </span>
                </div>
                <ul className="mt-1.5 divide-y divide-border">
                  {pastDueToday.map((appt) => (
                    <li key={`pastdue-${appt.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <span className="text-sm font-medium">{appt.patient_name}</span>
                      <span className="text-[13px] text-text-muted">
                        Past due · <span className="tabular-nums">{appt.timeLabel}</span>
                      </span>
                      <span className="ml-auto">{attentionAction(appt)}</span>
                    </li>
                  ))}
                  {completedWithoutVisit.map((appt) => (
                    <li key={`nodoc-${appt.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <span className="text-sm font-medium">{appt.patient_name}</span>
                      <span className="text-[13px] text-text-muted">
                        Completed without documentation ·{" "}
                        <span className="tabular-nums">{appt.timeLabel}</span>
                      </span>
                      <span className="ml-auto">{attentionAction(appt)}</span>
                    </li>
                  ))}
                  {failedInvitations.map((appt) => (
                    <li key={`invite-${appt.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <Link
                        to={`/patients/${appt.patient_id}`}
                        className="text-sm font-medium underline-offset-4 hover:underline"
                      >
                        {appt.patient_name}
                      </Link>
                      <span className="text-[13px] text-text-muted">
                        Invitation failed ·{" "}
                        <span className="tabular-nums">
                          {formatDateIN(appt.date)} {appt.timeLabel}
                        </span>
                      </span>
                      <span className="max-w-full truncate text-[13px] text-danger-text">
                        {appt.invitation_error ?? "Request failed"}
                      </span>
                      <Link
                        to="/calendar"
                        className="ml-auto shrink-0 text-[13px] font-semibold text-primary underline-offset-4 hover:underline"
                      >
                        Retry invitation
                      </Link>
                    </li>
                  ))}
                  {canViewAccessRequests && snapshot.pendingAccessCount > 0 && (
                    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <span className="text-sm font-medium">
                        {snapshot.pendingAccessCount} staff access request
                        {snapshot.pendingAccessCount === 1 ? "" : "s"} awaiting review
                      </span>
                      <Link
                        to="/team"
                        className="ml-auto shrink-0 text-[13px] font-semibold text-primary underline-offset-4 hover:underline"
                      >
                        Review requests
                      </Link>
                    </li>
                  )}
                </ul>
              </section>
            )}

            <section aria-labelledby="schedule-title" className="min-w-0 px-4 py-4 sm:px-5">
              <SectionHeading id="schedule-title" title="Today's appointments" />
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
                <ul className="mt-1 divide-y divide-border">
                  {snapshot.today.map((appt) => {
                    const start = isoToKolkataParts(appt.start_at)
                    const end = isoToKolkataParts(appt.end_at)
                    const now = isNow(appt)
                    const pastDue = isPastDue(appt)
                    const isNext = appt.id === nextAppointment?.id
                    const durationMins = endOf(appt) - startOf(appt)
                    const documentedCompleted =
                      appt.status === "completed" && visitAppointmentIdSet.has(appt.id)
                    return (
                      <li
                        key={appt.id}
                        className={cn(
                          "flex flex-wrap items-center gap-x-4 gap-y-2 py-3",
                          now && "-mx-2 rounded-lg bg-primary-soft/60 px-2",
                        )}
                      >
                        <span className="flex w-20 shrink-0 flex-col tabular-nums">
                          <span
                            className={cn(
                              "text-[15px] leading-5 font-semibold",
                              now ? "text-primary-hover" : "text-foreground",
                              documentedCompleted && "text-text-muted",
                            )}
                          >
                            {start.timeLabel}
                          </span>
                          <span className="text-[11px] leading-4 text-text-muted">
                            {durationMins > 0 ? `${durationMins} min` : end.timeLabel}
                          </span>
                        </span>
                        <span className="min-w-0 flex-[1_1_240px] max-w-[24rem]">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <Link
                              to={`/patients/${appt.patient_id}`}
                              className={cn(
                                "truncate text-sm font-medium underline-offset-4 hover:underline",
                                documentedCompleted ? "text-text-muted" : "text-foreground",
                              )}
                            >
                              {appt.patient_name}
                            </Link>
                            <span className="text-[11px] tabular-nums text-text-muted">
                              {appt.patient_op}
                            </span>
                            {isNext && !now && (
                              <Badge variant="default" className="align-middle">
                                Next
                              </Badge>
                            )}
                            {now && (
                              <Badge variant="checked-in" className="align-middle">
                                Now
                              </Badge>
                            )}
                            {pastDue && (
                              <Badge variant="warning" className="align-middle">
                                Past due
                              </Badge>
                            )}
                          </span>
                          <span className="block truncate text-[13px] text-text-muted">
                            {appt.reason ?? "Appointment"}
                            {appt.invitation_status === "failed" && (
                              <span className="text-[11px] text-danger-text">
                                {" "}
                                · Invitation failed
                              </span>
                            )}
                            {appt.invitation_status === "sent" && (
                              <span className="text-[11px]"> · Invitation requested</span>
                            )}
                          </span>
                        </span>
                        <span className="ml-auto flex shrink-0 items-center gap-1.5">
                          <StatusChip status={appt.status} />
                          {primaryAction(appt)}
                          {rowMenu(appt)}
                        </span>
                      </li>
                    )
                  })}
                </ul>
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

      <AppointmentDialog
        open={bookOpen}
        onOpenChange={(open) => {
          setBookOpen(open)
          if (!open) setFollowUpPatient(null)
        }}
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
