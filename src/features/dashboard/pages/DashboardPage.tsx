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
import type { AppointmentStatus } from "@/features/appointments"
import {
  CLINIC_TIMEZONE,
  OPD_END_HOUR,
  OPD_START_HOUR,
  formatDateIN,
  getCurrentTimeInKolkata,
  isoToKolkataParts,
  parseTimeToMinutes,
} from "@/shared/lib/date"
import {
  loadDashboardSnapshot,
  type DashboardSnapshot,
} from "@/features/dashboard/api/dashboard"
import type { PendingAccessRequest } from "@/features/team"
import type { RecentPatientRegistration } from "@/features/patients"
import { isSupabaseConfigured } from "@/shared/config/env"
import { cn } from "@/shared/lib/utils"

const DAY_START_MIN = OPD_START_HOUR * 60
const DAY_END_MIN = OPD_END_HOUR * 60
const DAY_SPAN_MIN = DAY_END_MIN - DAY_START_MIN

const STATUS_STYLE: Record<
  AppointmentStatus,
  { label: string; bg: string; fg: string }
> = {
  scheduled: {
    label: "Scheduled",
    bg: "var(--status-scheduled-bg)",
    fg: "var(--status-scheduled-fg)",
  },
  completed: {
    label: "Completed",
    bg: "var(--status-completed-bg)",
    fg: "var(--status-completed-fg)",
  },
  cancelled: {
    label: "Cancelled",
    bg: "var(--status-cancelled-bg)",
    fg: "var(--status-cancelled-fg)",
  },
  no_show: {
    label: "No show",
    bg: "var(--status-no-show-bg)",
    fg: "var(--status-no-show-fg)",
  },
}

function StatusChip({ status }: { status: AppointmentStatus }) {
  const style = STATUS_STYLE[status] ?? STATUS_STYLE.scheduled
  return (
    <span
      className="inline-flex items-center rounded-sm px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em]"
      style={{ backgroundColor: style.bg, color: style.fg }}
    >
      {style.label}
    </span>
  )
}

type FigureSize = "lead" | "lg" | "md" | "sm"

const FIGURE_SIZE: Record<FigureSize, string> = {
  lead: "text-5xl",
  lg: "text-4xl",
  md: "text-3xl",
  sm: "text-2xl",
}

function Figure({
  label,
  value,
  note,
  href,
  size,
  tone = "default",
  meter,
}: {
  label: string
  value: number
  note: string
  href: string
  size: FigureSize
  tone?: "default" | "ink" | "warn"
  meter?: { done: number; total: number }
}) {
  return (
    <li>
      <Link
        to={href}
        className="group block rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <span className="editorial-kicker block">{label}</span>
        <span
          className={cn(
            "editorial-figure mt-2 block",
            FIGURE_SIZE[size],
            tone === "ink" && "text-[var(--color-primary-hover)]",
            tone === "warn" && "text-[var(--color-warning-text)]",
            tone === "default" && "text-foreground",
          )}
        >
          {value}
        </span>
        {meter && meter.total > 0 && (
          <span
            aria-hidden="true"
            className="mt-2.5 flex h-1 w-full max-w-40 overflow-hidden rounded-full bg-[var(--color-surface-high)]"
          >
            <span
              className="h-full bg-[var(--color-success)]"
              style={{ width: `${(meter.done / meter.total) * 100}%` }}
            />
            <span
              className="h-full bg-[var(--color-primary)] opacity-60"
              style={{
                width: `${((meter.total - meter.done) / meter.total) * 100}%`,
              }}
            />
          </span>
        )}
        <span className="mt-1.5 block text-xs leading-snug text-muted-foreground group-hover:text-foreground">
          {note}
        </span>
      </Link>
    </li>
  )
}

function SectionHeading({
  id,
  title,
  meta,
  action,
  accent,
}: {
  id?: string
  title: string
  meta?: string
  action?: React.ReactNode
  accent?: string
}) {
  return (
    <div>
      {accent && (
        <span
          aria-hidden="true"
          className={cn("mb-2 block h-[2px] w-8", accent)}
        />
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex items-baseline gap-3">
          <h2 id={id} className="editorial-kicker">
            {title}
          </h2>
          {meta && (
            <span className="text-xs tabular-nums text-muted-foreground">
              {meta}
            </span>
          )}
        </div>
        {action}
      </div>
    </div>
  )
}

function RailItem({
  to,
  dot,
  title,
  sub,
  right,
}: {
  to: string
  dot: string
  title: string
  sub: string
  right: string
}) {
  return (
    <li>
      <Link
        to={to}
        className="group flex items-center gap-2.5 rounded-sm py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          aria-hidden="true"
          className={cn("size-1.5 shrink-0 rounded-full", dot)}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground underline-offset-4 group-hover:underline">
            {title}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {sub}
          </span>
        </span>
        <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">
          {right}
        </span>
      </Link>
    </li>
  )
}

function DayTrack({
  appointments,
  nowMinutes,
}: {
  appointments: DashboardSnapshot["today"]
  nowMinutes: number
}) {
  const laneEnds: number[] = []
  const blocks = appointments.map((appt) => {
    const start = Math.max(
      DAY_START_MIN,
      parseTimeToMinutes(isoToKolkataParts(appt.start_at).time24),
    )
    const end = Math.min(
      DAY_END_MIN,
      Math.max(
        parseTimeToMinutes(isoToKolkataParts(appt.end_at).time24),
        start + 5,
      ),
    )
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(end)
    } else {
      laneEnds[lane] = end
    }
    return {
      appt,
      lane,
      left: ((start - DAY_START_MIN) / DAY_SPAN_MIN) * 100,
      width: Math.max(0.7, ((end - start) / DAY_SPAN_MIN) * 100),
    }
  })
  const laneCount = Math.max(1, Math.min(4, laneEnds.length))
  const showNow = nowMinutes >= DAY_START_MIN && nowMinutes <= DAY_END_MIN
  const nowLeft = ((nowMinutes - DAY_START_MIN) / DAY_SPAN_MIN) * 100

  return (
    <div>
      <div
        className="relative mt-3"
        style={{ height: 10 + laneCount * 13 }}
        role="img"
        aria-label={`Day timeline, ${appointments.length} appointments from ${OPD_START_HOUR}:00 to ${OPD_END_HOUR}:00`}
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-sm bg-[var(--color-surface-low)]"
        />
        {[10, 12, 14, 16, 18].map((hour) => (
          <span
            key={hour}
            aria-hidden="true"
            className="absolute inset-y-0 w-px bg-[var(--color-outline-light)]"
            style={{
              left: `${((hour * 60 - DAY_START_MIN) / DAY_SPAN_MIN) * 100}%`,
            }}
          />
        ))}
        {blocks.map(({ appt, lane, left, width }) => {
          const style = STATUS_STYLE[appt.status] ?? STATUS_STYLE.scheduled
          return (
            <Link
              key={appt.id}
              to={`/patients/${appt.patient_id}`}
              title={`${appt.patient_name} · ${appt.timeLabel}–${appt.endLabel}`}
              aria-label={`${appt.patient_name}, ${appt.timeLabel} to ${appt.endLabel}, ${style.label}`}
              className="absolute rounded-[3px] transition-[filter] hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={{
                left: `${left}%`,
                width: `${width}%`,
                top: 5 + lane * 13,
                height: 10,
                backgroundColor: style.bg,
                boxShadow: `inset 0 0 0 1px ${style.fg}40`,
              }}
            />
          )
        })}
        {showNow && (
          <span
            aria-hidden="true"
            className="absolute z-[2] w-[2px] bg-[var(--color-primary)]"
            style={{ left: `${nowLeft}%`, top: 0, bottom: 0 }}
          />
        )}
      </div>
      <div
        aria-hidden="true"
        className="mt-1.5 flex justify-between text-[11px] tabular-nums text-muted-foreground"
      >
        <span>9 AM</span>
        <span>12 PM</span>
        <span>3 PM</span>
        <span>6 PM</span>
        <span>8 PM</span>
      </div>
    </div>
  )
}

export function DashboardPage() {
  const { email: userEmail, fullName: userName, can } = useAuth()
  const canViewAccessRequests = can("team.view")
  const [updatedAt, setUpdatedAt] = React.useState(() => new Date())
  const [snapshot, setSnapshot] = React.useState<DashboardSnapshot | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    if (!isSupabaseConfigured) {
      setError("Database client is not configured.")
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    setUpdatedAt(new Date())
    try {
      setSnapshot(
        await loadDashboardSnapshot({ includeAccessRequests: canViewAccessRequests }),
      )
    } catch {
      setError(
        "Could not load the overview. Check your connection and try again.",
      )
    } finally {
      setLoading(false)
    }
  }, [canViewAccessRequests])

  React.useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0)
    return () => window.clearTimeout(timer)
  }, [load])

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
      <header className="border-b border-border bg-[var(--color-primary-soft)] px-4 py-5 lg:px-6">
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
                <Table>
                  <caption className="sr-only">Today's appointments</caption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead
                        scope="col"
                        className="w-20 pl-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground lg:pl-6"
                      >
                        Time
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground"
                      >
                        Patient
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="hidden text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground sm:table-cell"
                      >
                        Reason
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="w-28 pr-4 text-right text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground lg:pr-6"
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
                      return (
                        <TableRow
                          key={appt.id}
                          className={cn(
                            "hover:bg-muted/40",
                            isNow && "bg-[var(--color-primary-soft)]",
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
                          <TableCell className="py-2">
                            <Link
                              to={`/patients/${appt.patient_id}`}
                              className="font-medium text-foreground underline-offset-4 hover:underline"
                            >
                              {appt.patient_name}
                            </Link>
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
                        right={`${formatDateIN(appt.date)} · ${appt.timeLabel}`}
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
