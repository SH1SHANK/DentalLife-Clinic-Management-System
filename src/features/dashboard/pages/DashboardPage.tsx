import * as React from "react"
import { Link, useNavigate } from "react-router"
import { AlertCircle, CalendarPlus, RefreshCw, Search, UserPlus } from "lucide-react"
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

  // "Recently added": patients accessed this session first, then the most
  // recently registered patients, deduped by id and capped at five.
  const recentlyAdded = React.useMemo(() => {
    const merged = new Map<string, { id: string; full_name: string; op_number: string; right: string }>()
    for (const patient of recentPatients) {
      merged.set(patient.id, {
        id: patient.id,
        full_name: patient.full_name,
        op_number: patient.op_number,
        right: "Accessed",
      })
    }
    for (const patient of snapshot?.recentRegistrations ?? []) {
      if (!merged.has(patient.id)) {
        merged.set(patient.id, {
          id: patient.id,
          full_name: patient.full_name,
          op_number: patient.op_number,
          right: formatDateIN(patient.created_at),
        })
      }
    }
    return [...merged.values()].slice(0, 5)
  }, [recentPatients, snapshot?.recentRegistrations])

  const primaryAction = (appt: NormalizedAppointment) => {
    if (!canManagePatients) return null
    if (appt.status === "completed") {
      return visitAppointmentIdSet.has(appt.id) ? (
        <Button asChild variant="secondary" size="sm">
          <Link to={`/patients/${appt.patient_id}`}>View visit</Link>
        </Button>
      ) : (
        <Button size="sm" onClick={() => setConsultationAppt(appt)}>
          Record visit
        </Button>
      )
    }
    if (appt.status !== "scheduled") return null
    if (isPastDue(appt)) {
      return (
        <Button size="sm" onClick={() => setConsultationAppt(appt)}>
          Resolve — start visit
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
      <Button variant="secondary" size="sm" onClick={() => setConsultationAppt(appt)}>
        Start visit
      </Button>
    )
  }

  return (
    <div className="flex flex-col bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="font-medium text-gray-900">{todayLabel}</span>
          {snapshot && (
            <span className="text-gray-500 tabular-nums">
              {snapshot.today.length === 0
                ? "No appointments booked today."
                : `${remainingToday} remaining · ${completedToday} completed`}
            </span>
          )}
        </div>
        <span className="inline-flex items-center gap-2 text-xs text-gray-500">
          <span className="tabular-nums">Updated {nowTime}</span>
          <Button variant="ghost" size="icon-sm" onClick={load} aria-label="Refresh today">
            <RefreshCw aria-hidden="true" className="size-3.5" />
          </Button>
        </span>
      </div>

      <section
        aria-label="Quick actions"
        className="border-b border-border bg-[var(--color-surface)] px-4 py-6 sm:px-6"
      >
        <div className="mx-auto w-full max-w-3xl">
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
                className="h-14 rounded-xl pl-12 pr-12 text-base shadow-sm"
              />
              {heroSearchQuery.isFetching && (
                <Spinner
                  aria-hidden="true"
                  className="absolute right-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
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

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {can("patients.manage") && (
              <Button asChild variant="primary" className="h-[4.5rem] justify-start gap-4 rounded-xl px-5">
                <Link to="/patients/new">
                  <UserPlus aria-hidden="true" className="size-7 shrink-0" />
                  <span className="flex flex-col items-start gap-0.5">
                    <span className="text-lg leading-5 font-semibold">New Patient</span>
                    <span className="text-xs font-normal opacity-80">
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
                className="h-[4.5rem] justify-start gap-4 rounded-xl px-5"
                onClick={() => {
                  setFollowUpPatient(null)
                  setBookOpen(true)
                }}
              >
                <CalendarPlus aria-hidden="true" className="size-7 shrink-0" />
                <span className="flex flex-col items-start gap-0.5">
                  <span className="text-lg leading-5 font-semibold">New Appointment</span>
                  <span className="text-xs font-normal opacity-80">
                    Book a visit for a patient
                  </span>
                </span>
              </Button>
            )}
          </div>
        </div>
      </section>

      {error && (
        <div className="border-b border-border px-4 py-3 lg:px-6">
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
        <div className="flex flex-col gap-2 p-4 lg:p-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-12 w-full" />
          ))}
        </div>
      ) : snapshot ? (
        <>
          {hasAttention && (
            <section
              aria-labelledby="attention-title"
              className="border-b border-warning/40 bg-warning-soft/50 px-4 py-4 lg:px-6"
            >
              <SectionHeading
                id="attention-title"
                title="Needs attention"
                accent="bg-[var(--color-warning)]"
              />
              <ul className="mt-2 divide-y divide-warning/25">
                {pastDueToday.map((appt) => (
                  <li
                    key={`pastdue-${appt.id}`}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2"
                  >
                    <span className="text-sm font-semibold">{appt.patient_name}</span>
                    <span className="text-sm text-text-muted tabular-nums">
                      {appt.timeLabel} · Past due
                    </span>
                    <span className="ml-auto">{primaryAction(appt)}</span>
                  </li>
                ))}
                {completedWithoutVisit.map((appt) => (
                  <li
                    key={`nodoc-${appt.id}`}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2"
                  >
                    <span className="text-sm font-semibold">{appt.patient_name}</span>
                    <span className="text-sm text-text-muted tabular-nums">
                      {appt.timeLabel} · Completed without documentation
                    </span>
                    <span className="ml-auto">{primaryAction(appt)}</span>
                  </li>
                ))}
                {failedInvitations.map((appt) => (
                  <li
                    key={`invite-${appt.id}`}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2"
                  >
                    <Link
                      to={`/patients/${appt.patient_id}`}
                      className="text-sm font-semibold underline-offset-4 hover:underline"
                    >
                      {appt.patient_name}
                    </Link>
                    <span className="text-sm text-text-muted tabular-nums">
                      {formatDateIN(appt.date)} · {appt.timeLabel}
                    </span>
                    <span className="text-sm text-danger-text">
                      {appt.invitation_error ?? "Invitation request failed"}
                    </span>
                    <Link
                      to="/calendar"
                      className="ml-auto text-xs font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      Retry from Calendar
                    </Link>
                  </li>
                ))}
                {canViewAccessRequests && snapshot.pendingAccessCount > 0 && (
                  <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
                    <span className="text-sm font-semibold">
                      {snapshot.pendingAccessCount} staff access request
                      {snapshot.pendingAccessCount === 1 ? "" : "s"} awaiting review
                    </span>
                    <Link
                      to="/team"
                      className="ml-auto text-xs font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      Review in Team &amp; Access
                    </Link>
                  </li>
                )}
              </ul>
            </section>
          )}

          <section
            aria-labelledby="schedule-title"
            className="min-w-0 px-4 py-4 lg:px-6"
          >
            <SectionHeading
              id="schedule-title"
              title="Today's appointments"
              meta={
                snapshot.today.length === 0
                  ? undefined
                  : `${remainingToday} remaining · ${completedToday} completed`
              }
              accent="bg-[var(--color-primary)]"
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
              <ul className="mt-2 divide-y divide-border">
                {snapshot.today.map((appt) => {
                  const start = isoToKolkataParts(appt.start_at)
                  const end = isoToKolkataParts(appt.end_at)
                  const now = isNow(appt)
                  const pastDue = isPastDue(appt)
                  const isNext = appt.id === nextAppointment?.id
                  return (
                    <li
                      key={appt.id}
                      className={cn(
                        "flex flex-wrap items-center gap-x-4 gap-y-2 py-3",
                        now && "-mx-2 rounded-md bg-primary-soft/70 px-2",
                      )}
                    >
                      <span className="flex w-[4.5rem] shrink-0 flex-col tabular-nums">
                        <span
                          className={cn(
                            "text-sm font-semibold",
                            now ? "text-primary-hover" : "text-foreground",
                          )}
                        >
                          {start.timeLabel}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {end.timeLabel}
                        </span>
                      </span>
                      <span className="min-w-0 flex-1 basis-48">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <Link
                            to={`/patients/${appt.patient_id}`}
                            className="truncate text-section font-semibold underline-offset-4 hover:underline"
                          >
                            {appt.patient_name}
                          </Link>
                          <span className="text-xs tabular-nums text-muted-foreground">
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
                        <span className="block truncate text-sm text-muted-foreground">
                          {appt.reason ?? "Appointment"}
                          {appt.invitation_status === "failed" && (
                            <span className="text-danger-text"> · Invitation failed</span>
                          )}
                          {appt.invitation_status === "sent" && (
                            <span> · Invitation requested</span>
                          )}
                        </span>
                      </span>
                      <StatusChip status={appt.status} />
                      {primaryAction(appt)}
                      {appt.status !== "scheduled" && (
                        <Button asChild variant="ghost" size="sm">
                          <Link to="/calendar">Details</Link>
                        </Button>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <div className="grid grid-cols-1 items-start border-t border-border lg:grid-cols-12">
            <section
              aria-labelledby="upcoming-title"
              className="min-w-0 px-4 py-4 lg:col-span-7 lg:border-r lg:border-border lg:px-6"
            >
              <SectionHeading
                id="upcoming-title"
                title="Upcoming Appointments"
                meta={
                  snapshot.upcomingCount > 0
                    ? `${snapshot.upcomingCount} scheduled`
                    : undefined
                }
                accent="bg-[var(--color-primary)]"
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
                    <h3 className="text-xs font-semibold tracking-wide text-text-muted uppercase">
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
              className="min-w-0 px-4 py-4 lg:col-span-5 lg:px-6"
            >
              <SectionHeading
                id="recent-title"
                title="Recently Added"
                accent="bg-[var(--color-success)]"
              />
              {recentlyAdded.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  Newly registered and recently opened patients will appear here.
                </p>
              ) : (
                <ul className="mt-1 divide-y divide-border">
                  {recentlyAdded.map((patient) => (
                    <RailItem
                      key={patient.id}
                      to={`/patients/${patient.id}`}
                      dot="bg-[var(--color-success)]"
                      title={patient.full_name}
                      sub={patient.op_number}
                      right={patient.right}
                    />
                  ))}
                </ul>
              )}
            </aside>
          </div>
        </>
      ) : null}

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
