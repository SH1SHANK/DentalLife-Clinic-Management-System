import * as React from "react"
import { Link } from "react-router"
import { AlertCircle } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { useShellHeader } from "@/shared/ui/shell"
import { useAuth } from "@/features/auth"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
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
  const { email: userEmail, fullName: userName, can, state: authState } = useAuth()
  const canViewAccessRequests = can("team.view")
  const [updatedAt, setUpdatedAt] = React.useState(() => new Date())
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? {
            clinicId: authState.access.clinicId,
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

  const headerConfig = React.useMemo(() => ({ title: "Overview" }), [])
  useShellHeader(headerConfig)

  const nowTime = getCurrentTimeInKolkata(updatedAt)
  const nowMinutes = parseTimeToMinutes(nowTime)
  const hour = Number(nowTime.split(":")[0] ?? "9")
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"
  const displayName = React.useMemo(() => {
    const name = userName?.trim()
    if (name) return name
    const localPart = (userEmail ?? "").split("@")[0] ?? ""
    const words = localPart.replace(/[._-]+/g, " ").trim()
    return words ? words.replace(/\b\w/g, (c) => c.toUpperCase()) : "Doctor"
  }, [userName, userEmail])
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
    <div className="flex flex-col">
      <header className="border-b border-border bg-[var(--color-primary-soft)] px-4 py-5 shadow-(--shadow-elev-1) lg:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="editorial-kicker editorial-kicker--ink">
              {todayLabel}
            </p>
            <h2 className="mt-1.5 font-heading text-2xl font-semibold tracking-[-0.02em] text-[var(--color-primary-hover)]">
              {greeting}, {displayName}
            </h2>
            <p className="mt-1.5 max-w-[60ch] text-sm text-foreground/80">
              {snapshot ? daySummary : "Reading today's clinic record…"}
            </p>
            {snapshot && snapshot.today.length > 0 && nextAppointment && (
              <div className="mt-3 flex w-fit max-w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-card px-3 py-2 text-sm shadow-(--shadow-elev-1)">
                <span className="rounded-full bg-primary px-2 py-0.5 text-kicker font-semibold uppercase tracking-wide text-primary-foreground">
                  Next
                </span>
                <span className="min-w-0">
                  <span className="font-semibold text-[var(--color-primary-hover)]">
                    {nextAppointment.patient_name}
                  </span>{" "}
                  <span className="tabular-nums text-foreground/80">
                    {nextAppointment.timeLabel}
                  </span>
                  {nextAppointment.reason && (
                    <span className="text-foreground/70">
                      {" "}
                      · {nextAppointment.reason}
                    </span>
                  )}
                </span>
                <Button asChild size="sm" variant="primary">
                  <Link to="/calendar">Open in calendar</Link>
                </Button>
              </div>
            )}
            {snapshot && snapshot.today.length === 0 && (
              <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                <span className="text-foreground/80">
                  Nothing booked today yet.
                </span>
                <Button asChild size="sm" variant="primary">
                  <Link to="/calendar">Book an appointment</Link>
                </Button>
              </p>
            )}
          </div>
          <p className="text-xs tabular-nums text-[var(--color-primary-hover)]">
            Updated {nowTime}
          </p>
        </div>
      </header>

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
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead
                        scope="col"
                        className="w-20 pl-4 text-kicker font-semibold uppercase tracking-[0.12em] text-muted-foreground lg:pl-6"
                      >
                        Time
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="text-kicker font-semibold uppercase tracking-[0.12em] text-muted-foreground"
                      >
                        Patient
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="hidden text-kicker font-semibold uppercase tracking-[0.12em] text-muted-foreground sm:table-cell"
                      >
                        Reason
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="w-28 pr-4 text-right text-kicker font-semibold uppercase tracking-[0.12em] text-muted-foreground lg:pr-6"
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
                              <span className="ml-2 rounded-full bg-primary px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wide text-primary-foreground">
                                Next
                              </span>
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
                          <TableCell className="py-2 pr-4 text-right lg:pr-6">
                            <StatusChip status={appt.status} />
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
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
                                <span className="ml-2 rounded-full bg-primary px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wide text-primary-foreground">
                                  Next
                                </span>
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
                        sub={appt.patient_op}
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
        </>
      ) : null}
    </div>
  )
}
