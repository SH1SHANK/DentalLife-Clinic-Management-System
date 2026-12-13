import * as React from "react"
import { Link } from "react-router"
import { AlertCircle } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { useShellHeader } from "@/shared/ui/shell"
import { useAuth } from "@/features/auth"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Badge } from "@/shared/ui/primitives/badge"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/ui/primitives/table"
import {
  CLINIC_TIMEZONE,
  formatDateIN,
  getCurrentTimeInKolkata,
  isoToKolkataParts,
  parseTimeToMinutes,
} from "@/shared/lib/date"
import { useQuery } from "@tanstack/react-query"
import {
  loadDashboardSnapshot,
} from "@/features/dashboard/api/dashboard"
import { dashboardKeys, dashboardPolicy } from "@/features/dashboard/api/query-keys"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import type { PendingAccessRequest } from "@/features/team"
import type { RecentPatientRegistration } from "@/features/patients"
import { isSupabaseConfigured } from "@/shared/config/env"
import { cn } from "@/shared/lib/utils"
import {
  DayTrack,
  Figure,
  type FigureSize,
  RailItem,
  SectionHeading,
  StatusChip,
} from "@/features/dashboard/components"

export function DashboardPage() {
  const { can, state: authState } = useAuth()
  const canViewAccessRequests = can("team.view")
  const [updatedAt, setUpdatedAt] = React.useState(() => new Date())
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? {
            userId: authState.userId,
            role: authState.access.role,
          }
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
  const snapshot = snapshotQuery.data ?? null
  const loading = snapshotQuery.isPending
  const error = snapshotQuery.isError
    ? "Could not load the overview. Check your connection and try again."
    : null
  const load = () => {
    setUpdatedAt(new Date())
    void snapshotQuery.refetch()
  }

  React.useEffect(() => {
    const interval = window.setInterval(() => setUpdatedAt(new Date()), 60_000)
    return () => window.clearInterval(interval)
  }, [])

  const headerConfig = React.useMemo(
    () => ({
      title: "Overview",
      headerActions: (
        <div className="flex items-center gap-2">
          {can("patients.manage") && (
            <Button asChild size="sm" variant="secondary">
              <Link to="/patients/new">New patient</Link>
            </Button>
          )}
          {can("appointments.view") && (
            <Button asChild size="sm" variant="primary">
              <Link to="/calendar">Book appointment</Link>
            </Button>
          )}
        </div>
      ),
    }),
    [can],
  )
  useShellHeader(headerConfig)

  const nowTime = getCurrentTimeInKolkata(updatedAt)
  const nowMinutes = parseTimeToMinutes(nowTime)
  const todayLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: CLINIC_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(updatedAt)

  const nextAppointment = snapshot?.today.find(
    (appt) =>
      appt.status === "scheduled" &&
      parseTimeToMinutes(isoToKolkataParts(appt.start_at).time24) >= nowMinutes,
  )
  const currentAppointment = snapshot?.today.find(
    (appt) =>
      appt.status === "scheduled" &&
      parseTimeToMinutes(isoToKolkataParts(appt.start_at).time24) <= nowMinutes &&
      nowMinutes < parseTimeToMinutes(isoToKolkataParts(appt.end_at).time24),
  )
  const heroAppointment = currentAppointment ?? nextAppointment ?? snapshot?.upcoming[0]
  const heroLabel = currentAppointment ? "Now" : nextAppointment ? "Next up" : "Coming up"
  const failedInvitations = snapshot
    ? [...snapshot.today, ...snapshot.week].filter(
        (appt) => appt.invitation_status === "failed",
      )
    : []
  const weekDayKeys = Array.from({ length: 7 }, (_, i) => {
    const [y, m, d] = isoToKolkataParts(updatedAt.toISOString()).date.split("-").map(Number)
    return new Date(Date.UTC(y, m - 1, d + i, 12)).toISOString().slice(0, 10)
  })
  const appointmentsByDay = new Map<string, NonNullable<typeof snapshot>["today"]>()
  if (snapshot) {
    for (const appt of [...snapshot.today, ...snapshot.week]) {
      if (appt.status !== "scheduled") continue
      const list = appointmentsByDay.get(appt.date) ?? []
      list.push(appt)
      appointmentsByDay.set(appt.date, list)
    }
  }
  const completedToday =
    snapshot?.today.filter((appt) => appt.status === "completed").length ?? 0
  const daySummary = snapshot
    ? snapshot.today.length === 0
      ? "No appointments booked today."
      : nextAppointment
        ? `Next at ${nextAppointment.timeLabel} · ${snapshot.today.length} booked today`
        : `All done · ${completedToday} of ${snapshot.today.length} completed`
    : ""

  const figures: Array<{
    label: string
    value: number
    note: string
    href: string
    size: FigureSize
    tone?: "default" | "ink" | "warn"
    meter?: { done: number; total: number }
  }> = snapshot
    ? [
        {
          label: "Today's appointments",
          value: snapshot.today.length,
          note: nextAppointment
            ? `Next: ${nextAppointment.patient_name} at ${nextAppointment.timeLabel}`
            : "Nothing left on today's list",
          href: "/calendar",
          size: "lead",
          tone: "ink",
          meter: { done: completedToday, total: snapshot.today.length },
        },
        {
          label: "Active patients",
          value: snapshot.activePatients,
          note: "Archived excluded",
          href: "/patients",
          size: "lg",
        },
        {
          label: "Upcoming",
          value: snapshot.upcomingCount,
          note: "Next 7 days",
          href: "/calendar",
          size: "md",
        },
        ...(canViewAccessRequests
          ? [
              {
                label: "Awaiting access",
                value: snapshot.pendingAccessCount,
                note: "Pending requests",
                href: "/team",
                size: "md" as FigureSize,
                tone: "warn" as const,
              },
            ]
          : []),
        {
          label: "Registered",
          value: snapshot.registeredThisWeek,
          note: "Last 7 days",
          href: "/patients",
          size: "sm",
        },
      ]
    : []

  return (
    <div className="flex flex-col bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="font-medium text-gray-900">{todayLabel}</span>
          {snapshot && (
            <span className="text-gray-500">{daySummary}</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {snapshot && nextAppointment && (
            <div className="flex items-center gap-2 rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs">
              <Badge variant="default">Next</Badge>
              <Link
                to={`/patients/${nextAppointment.patient_id}`}
                className="font-semibold text-gray-900 hover:underline"
              >
                {nextAppointment.patient_name}
              </Link>
              <span className="tabular-nums text-gray-500">
                {nextAppointment.timeLabel}
              </span>
            </div>
          )}
          <span className="text-xs tabular-nums text-gray-500">
            Updated {nowTime}
          </span>
        </div>
      </div>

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
        <>
          <div className="border-b border-border px-4 py-5 lg:px-6">
            <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="flex flex-col gap-2">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-9 w-16" />
                  <Skeleton className="h-3 w-24" />
                </div>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="flex flex-col gap-2 p-4 lg:col-span-8 lg:border-r lg:border-border lg:p-6">
              {Array.from({ length: 6 }).map((_, idx) => (
                <Skeleton key={idx} className="h-10 w-full" />
              ))}
            </div>
            <div className="p-4 lg:col-span-4 lg:p-6">
              <Skeleton className="h-32 w-full" />
            </div>
          </div>
        </>
      ) : snapshot ? (
        <>
          <section
            aria-label="Clinic at a glance"
            className="border-b border-border px-4 py-5 lg:px-6"
          >
            <ol className="grid grid-cols-2 items-end gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
              {figures.map((figure) => (
                <Figure key={figure.label} {...figure} />
              ))}
            </ol>
          </section>

          {heroAppointment && (
            <section
              aria-label="Next appointment"
              className="border-b border-border px-4 py-4 lg:px-6"
            >
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg bg-primary-soft px-4 py-3.5">
                <div>
                  <p className="text-xs font-semibold tracking-[0.14em] text-primary-hover uppercase">
                    {heroLabel}
                  </p>
                  <p className="mt-0.5 font-heading text-xl leading-6 font-semibold tracking-[-0.015em] tabular-nums">
                    {heroAppointment.timeLabel}
                    <span className="text-base font-normal text-text-muted"> – {heroAppointment.endLabel}</span>
                  </p>
                </div>
                <div className="min-w-0">
                  <Link
                    to={`/patients/${heroAppointment.patient_id}`}
                    className="font-heading text-lg leading-6 font-semibold tracking-[-0.015em] underline-offset-4 hover:underline"
                  >
                    {heroAppointment.patient_name}
                  </Link>
                  <p className="truncate text-sm text-text-muted">
                    {heroAppointment.reason || "Appointment"}
                    {heroAppointment.invitation_status === "sent" && " · Invitation requested"}
                    {heroAppointment.invitation_status === "failed" && (
                      <span className="text-danger-text"> · Invitation failed</span>
                    )}
                  </p>
                </div>
                <div className="ml-auto">
                  <Button asChild variant="secondary" size="sm">
                    <Link to="/calendar">Open calendar</Link>
                  </Button>
                </div>
              </div>
            </section>
          )}

          <section
            aria-labelledby="day-track-title"
            className="border-b border-border bg-[var(--color-surface)] px-4 py-4 lg:px-6"
          >
            <SectionHeading
              id="day-track-title"
              title="Today, hour by hour"
              meta={`${snapshot.today.length} appointments`}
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
            {snapshot.today.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Nothing on the books today.
              </p>
            ) : (
              <DayTrack appointments={snapshot.today} nowMinutes={nowMinutes} />
            )}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12">
            <section
              aria-labelledby="schedule-title"
              className="min-w-0 lg:col-span-8 lg:border-r lg:border-border"
            >
              <div className="px-4 pb-2 pt-4 lg:px-6">
                <SectionHeading
                  id="schedule-title"
                  title="Today's schedule"
                  meta={`${snapshot.today.length} booked`}
                  accent="bg-[var(--color-primary)]"
                />
              </div>

              {snapshot.today.length === 0 ? (
                <p className="px-4 pb-6 pt-2 text-sm text-muted-foreground lg:px-6">
                  No appointments booked today.
                </p>
              ) : (
                <>
                <div className="hidden md:block">
                <Table>
                  <caption className="sr-only">Today's appointments</caption>
                  <TableHeader className="bg-surface-low">
                    <TableRow className="hover:bg-transparent">
                      <TableHead
                        scope="col"
                        className="w-20 pl-4 text-xs font-semibold text-gray-600 lg:pl-6"
                      >
                        Time
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="text-xs font-semibold text-gray-600"
                      >
                        Patient
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="hidden text-xs font-semibold text-gray-600 sm:table-cell"
                      >
                        Reason
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="hidden w-32 text-xs font-semibold text-gray-600 lg:table-cell"
                      >
                        Invitation
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="w-28 pr-4 text-right text-xs font-semibold text-gray-600 lg:pr-6"
                      >
                        Status
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {snapshot.today.map((appt) => {
                      const start = isoToKolkataParts(appt.start_at)
                      const end = isoToKolkataParts(appt.end_at)
                      const isNow =
                        appt.status === "scheduled" &&
                        parseTimeToMinutes(start.time24) <= nowMinutes &&
                        nowMinutes < parseTimeToMinutes(end.time24)
                      const isNext = appt.id === nextAppointment?.id
                      return (
                        <TableRow
                          key={appt.id}
                          className={cn(
                            "hover:bg-(--color-hover-subtle)",
                            isNow && "bg-[var(--color-primary-soft)]",
                            isNext && !isNow && "bg-[var(--color-primary-soft)]/60",
                          )}
                        >
                          <TableCell className="relative py-2 pl-4 tabular-nums lg:pl-6">
                            {isNow && (
                              <span
                                className="absolute inset-y-1 left-0 w-[3px] bg-primary lg:left-2"
                                aria-hidden="true"
                              />
                            )}
                            <span
                              className={cn(
                                "font-medium",
                                isNow
                                  ? "text-[var(--color-primary-hover)]"
                                  : "text-foreground",
                              )}
                            >
                              {start.timeLabel}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {end.timeLabel}
                            </span>
                          </TableCell>
                          <TableCell className="py-2.5">
                            <Link
                              to={`/patients/${appt.patient_id}`}
                              className="text-section font-semibold text-foreground underline-offset-4 hover:underline"
                            >
                              {appt.patient_name}
                            </Link>
                            {isNext && (
                              <Badge variant="default" className="ml-2 align-middle">
                                Next
                              </Badge>
                            )}
                            <span className="ml-2 text-xs tabular-nums text-muted-foreground">
                              {appt.patient_op}
                            </span>
                          </TableCell>
                          <TableCell className="hidden py-2 text-muted-foreground sm:table-cell">
                            <span className="block max-w-[32ch] truncate">
                              {appt.reason ?? "—"}
                            </span>
                          </TableCell>
                          <TableCell className="hidden py-2 text-sm text-muted-foreground lg:table-cell">
                            {appt.invitation_status === "sent" ? (
                              "Requested"
                            ) : appt.invitation_status === "failed" ? (
                              <span className="text-danger-text">Failed</span>
                            ) : appt.invitation_status === "pending" ? (
                              "Sending…"
                            ) : (
                              "—"
                            )}
                          </TableCell>
                          <TableCell className="py-2 pr-4 text-right lg:pr-6">
                            <StatusChip status={appt.status} />
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
                <p className="border-t border-border px-4 py-2.5 text-sm text-muted-foreground tabular-nums lg:px-6">
                  {completedToday} completed ·{" "}
                  {snapshot.today.filter((appt) => appt.status === "scheduled").length} remaining
                  {failedInvitations.length > 0 && (
                    <>
                      {" · "}
                      <span className="text-danger-text">
                        {failedInvitations.length} invitation{failedInvitations.length === 1 ? "" : "s"} failed
                      </span>
                    </>
                  )}
                </p>
                </div>
                {/* Compact schedule rows (11.5): no clipped STATUS column. */}
                <ul className="divide-y divide-border px-4 pb-2 md:hidden">
                  {snapshot.today.map((appt) => {
                    const start = isoToKolkataParts(appt.start_at)
                    const end = isoToKolkataParts(appt.end_at)
                    const isNext = appt.id === nextAppointment?.id
                    return (
                      <li key={appt.id}>
                        <Link
                          to={`/patients/${appt.patient_id}`}
                          className={cn(
                            "flex items-center gap-3 rounded-md px-1 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            isNext && "-mx-1 bg-[var(--color-primary-soft)]/60 px-2",
                          )}
                        >
                          <span className="flex w-16 shrink-0 flex-col tabular-nums">
                            <span className="text-sm font-semibold">{start.timeLabel}</span>
                            <span className="text-xs text-muted-foreground">{end.timeLabel}</span>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-section font-semibold">
                              {appt.patient_name}
                              {isNext && (
                                <Badge variant="default" className="ml-2 align-middle">
                                  Next
                                </Badge>
                              )}
                            </span>
                            <span className="block truncate text-sm text-muted-foreground">
                              {appt.reason ?? "Appointment"}
                            </span>
                          </span>
                          <StatusChip status={appt.status} />
                        </Link>
                      </li>
                    )
                  })}
                </ul>
                </>
              )}
            </section>

            <aside aria-label="Clinic queues" className="min-w-0 lg:col-span-4">
              <div className="border-t border-border px-4 py-4 lg:border-t-0 lg:px-6">
                <SectionHeading
                  title="Upcoming"
                  meta={`${snapshot.upcomingCount} scheduled`}
                  accent="bg-[var(--color-primary)]"
                />
                {snapshot.upcoming.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Nothing scheduled in the next 7 days.
                  </p>
                ) : (
                  <ul className="mt-1 divide-y divide-border">
                    {snapshot.upcoming.map((appt) => (
                      <RailItem
                        key={appt.id}
                        to={`/patients/${appt.patient_id}`}
                        dot="bg-[var(--status-scheduled-fg)]"
                        title={appt.patient_name}
                        sub={`${appt.patient_op}${appt.reason ? ` · ${appt.reason}` : ""}`}
                        right={
                          <span className="flex flex-col items-end">
                            <span className="font-semibold text-foreground">
                              {appt.timeLabel}
                            </span>
                            <span className="text-muted-foreground">
                              {formatDateIN(appt.date)}
                            </span>
                          </span>
                        }
                      />
                    ))}
                  </ul>
                )}
              </div>

              {canViewAccessRequests && snapshot.pendingAccess !== null && (
                <div className="border-t border-border px-4 py-4 lg:px-6">
                  <SectionHeading
                    title="Awaiting access"
                    meta={`${snapshot.pendingAccessCount} pending`}
                    accent="bg-[var(--color-warning)]"
                    action={
                      <Link
                        to="/team"
                        className="text-xs font-semibold text-primary underline-offset-4 hover:underline"
                      >
                        Review
                      </Link>
                    }
                  />
                  {snapshot.pendingAccess.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">
                      No access requests waiting.
                    </p>
                  ) : (
                    <ul className="mt-1 divide-y divide-border">
                      {snapshot.pendingAccess.map(
                        (request: PendingAccessRequest) => (
                          <RailItem
                            key={request.id}
                            to="/team"
                            dot="bg-[var(--color-warning)]"
                            title={request.full_name}
                            sub={request.designation ?? "Staff"}
                            right={formatDateIN(request.requested_at)}
                          />
                        ),
                      )}
                    </ul>
                  )}
                </div>
              )}

              <div className="border-t border-border px-4 py-4 lg:px-6">
                <SectionHeading
                  title="Recently registered"
                  accent="bg-[var(--color-success)]"
                />
                {snapshot.recentRegistrations.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    No patients registered yet.
                  </p>
                ) : (
                  <ul className="mt-1 divide-y divide-border">
                    {snapshot.recentRegistrations.map(
                      (patient: RecentPatientRegistration) => (
                        <RailItem
                          key={patient.id}
                          to={`/patients/${patient.id}`}
                          dot="bg-[var(--color-success)]"
                          title={patient.full_name}
                          sub={patient.op_number}
                          right={formatDateIN(patient.created_at)}
                        />
                      ),
                    )}
                  </ul>
                )}
              </div>
            </aside>
          </div>

          {failedInvitations.length > 0 && (
            <section
              aria-labelledby="attention-title"
              className="border-t border-warning/40 bg-warning-soft/50 px-4 py-4 lg:px-6"
            >
              <SectionHeading
                id="attention-title"
                title="Needs attention"
                meta={`${failedInvitations.length} failed invitation${failedInvitations.length === 1 ? "" : "s"}`}
                accent="bg-[var(--color-warning)]"
              />
              <ul className="mt-2 divide-y divide-warning/25">
                {failedInvitations.map((appt) => (
                  <li key={appt.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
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
              </ul>
            </section>
          )}

          <section
            aria-labelledby="week-ahead-title"
            className="border-t border-border px-4 py-5 lg:px-6"
          >
            <SectionHeading
              id="week-ahead-title"
              title="Week ahead"
              meta={`${snapshot.upcomingCount} scheduled in the next 7 days`}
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
            <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4 lg:grid-cols-7">
              {weekDayKeys.map((key, index) => {
                const dayAppointments = appointmentsByDay.get(key) ?? []
                const first = dayAppointments[0]
                const weekday = new Intl.DateTimeFormat("en-IN", {
                  timeZone: CLINIC_TIMEZONE,
                  weekday: "short",
                }).format(new Date(`${key}T12:00:00+05:30`))
                return (
                  <Link
                    key={key}
                    to="/calendar"
                    className={cn(
                      "block bg-surface p-3 transition-colors hover:bg-hover-subtle",
                      index === 0 && "bg-primary-soft/70",
                    )}
                  >
                    <p className="text-xs font-semibold tracking-[0.14em] text-text-muted uppercase">
                      {index === 0 ? "Today" : weekday}
                    </p>
                    <p className="mt-1 font-heading text-xl leading-6 font-semibold tabular-nums">
                      {Number(key.slice(8, 10))}
                    </p>
                    {first ? (
                      <>
                        <p className="mt-1 truncate text-xs text-text-muted tabular-nums">
                          {first.timeLabel} · {first.patient_name}
                        </p>
                        {dayAppointments.length > 1 && (
                          <p className="text-xs text-text-muted">
                            +{dayAppointments.length - 1} more
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="mt-1 text-xs text-text-muted">No appointments</p>
                    )}
                  </Link>
                )
              })}
            </div>
          </section>
        </>
      ) : null}
    </div>
  )
}
