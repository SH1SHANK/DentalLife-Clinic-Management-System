import * as React from "react"
import { Link } from "react-router"
import { Check, ChevronDown, TriangleAlert } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import { cn } from "@/shared/lib/utils"
import type { NormalizedAppointment } from "@/features/appointments"
import { SectionHeading } from "./SectionHeading"
import { StatusChip } from "./StatusChip"
import type { TodayDerivation } from "../model/today"

function progressStatement(derived: TodayDerivation): string {
  if (derived.total === 0) return "No appointments scheduled today."
  const noun = derived.total === 1 ? "appointment" : "appointments"
  return `${derived.completed} of ${derived.total} ${noun} completed.`
}

export function TodayOverview({
  derived,
  visitAppointmentIds,
  canManagePatients,
  canBookAppointments,
  onRecordVisit,
  onBookAgain,
  className,
}: {
  derived: TodayDerivation
  visitAppointmentIds: string[]
  canManagePatients: boolean
  canBookAppointments: boolean
  onRecordVisit: (appt: NormalizedAppointment) => void
  onBookAgain: (appt: NormalizedAppointment) => void
  className?: string
}) {
  const [activityExpanded, setActivityExpanded] = React.useState(false)
  const visitIds = React.useMemo(
    () => new Set(visitAppointmentIds),
    [visitAppointmentIds],
  )

  const total = derived.total
  const pct = (count: number) =>
    total === 0 ? 0 : (count / total) * 100

  const segments = [
    { key: "completed", count: derived.completed, label: "Completed", style: { backgroundColor: "var(--status-completed-fg)" } },
    { key: "remaining", count: derived.remaining, label: "Remaining", style: { backgroundColor: "var(--color-primary)" } },
    { key: "cancelled", count: derived.cancelled, label: "Cancelled", style: { backgroundColor: "var(--status-cancelled-fg)" } },
    ...(derived.noShow > 0
      ? [{ key: "no-show", count: derived.noShow, label: "No-show", style: { backgroundColor: "var(--status-no-show-fg)" } }]
      : []),
  ]

  const activityItems = activityExpanded
    ? derived.activity
    : derived.activity.slice(0, 3)
  const hasAttention =
    derived.overdue.length > 0 || derived.completedWithoutVisit.length > 0

  const activityAction = (appt: NormalizedAppointment) => {
    if (appt.status === "completed") {
      if (visitIds.has(appt.id)) {
        return (
          <Button asChild variant="secondary" size="sm">
            <Link to={`/patients/${appt.patient_id}`}>View visit</Link>
          </Button>
        )
      }
      if (!canManagePatients) return null
      return (
        <Button size="sm" onClick={() => onRecordVisit(appt)}>
          Record visit
        </Button>
      )
    }
    if (!canBookAppointments) return null
    return (
      <Button size="sm" variant="secondary" onClick={() => onBookAgain(appt)}>
        {appt.status === "no_show" ? "Reschedule" : "Book again"}
      </Button>
    )
  }

  return (
    <section
      aria-labelledby="overview-title"
      className={cn(
        "min-w-0 rounded-xl border border-border bg-surface p-4 shadow-elev-1 sm:p-5",
        className,
      )}
    >
      <SectionHeading id="overview-title" title="Today’s overview" />

      <p className="mt-3 text-sm leading-5 text-text-muted tabular-nums">
        {progressStatement(derived)}
      </p>

      <div
        role="img"
        aria-label={
          total === 0
            ? "No appointments scheduled today."
            : `${derived.completed} completed, ${derived.remaining} remaining, ${derived.cancelled} cancelled${derived.noShow > 0 ? `, ${derived.noShow} no-show` : ""} of ${total} appointments today.`
        }
        className="mt-2.5 flex h-2 w-full overflow-hidden rounded-full bg-surface-high"
      >
        {total === 0 ? (
          <span className="h-full w-full bg-border-subtle" />
        ) : (
          segments
            .filter((segment) => segment.count > 0)
            .map((segment) => (
              <span
                key={segment.key}
                title={`${segment.label}: ${segment.count}`}
                className="h-full transition-[width] duration-300 ease-out"
                style={{ width: `${pct(segment.count)}%`, ...segment.style }}
              />
            ))
        )}
      </div>

      <dl
        className={cn(
          "mt-3.5 grid gap-2",
          derived.noShow > 0 ? "grid-cols-4" : "grid-cols-3",
        )}
      >
        <div>
          <dd className="font-heading text-xl leading-6 font-semibold text-foreground tabular-nums">
            {derived.completed}
          </dd>
          <dt className="text-[11px] leading-4 font-medium tracking-[0.06em] text-text-muted uppercase">
            Completed
          </dt>
        </div>
        <div>
          <dd className="font-heading text-xl leading-6 font-semibold text-foreground tabular-nums">
            {derived.remaining}
          </dd>
          <dt className="text-[11px] leading-4 font-medium tracking-[0.06em] text-text-muted uppercase">
            Remaining
          </dt>
        </div>
        <div>
          <dd className="font-heading text-xl leading-6 font-semibold text-foreground tabular-nums">
            {derived.cancelled}
          </dd>
          <dt className="text-[11px] leading-4 font-medium tracking-[0.06em] text-text-muted uppercase">
            Cancelled
          </dt>
        </div>
        {derived.noShow > 0 && (
          <div>
            <dd className="font-heading text-xl leading-6 font-semibold text-foreground tabular-nums">
              {derived.noShow}
            </dd>
            <dt className="text-[11px] leading-4 font-medium tracking-[0.06em] text-text-muted uppercase">
              No-show
            </dt>
          </div>
        )}
      </dl>

      <div className="mt-4 border-t border-border pt-3.5">
        <h3 className="text-[11px] leading-4 font-semibold tracking-[0.08em] text-text-muted uppercase">
          Needs attention
        </h3>
        {hasAttention ? (
          <ul className="mt-2 space-y-1.5">
            {derived.overdue.length > 0 && (
              <li>
                <a
                  href="#next-up"
                  className="group flex items-center gap-2 rounded-md text-[13px] leading-5 font-medium text-warning-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
                  <span className="min-w-0">
                    {derived.overdue.length}{" "}
                    {derived.overdue.length === 1 ? "appointment" : "appointments"}{" "}
                    past their scheduled end
                  </span>
                </a>
              </li>
            )}
            {derived.completedWithoutVisit.length > 0 && (
              <li>
                <a
                  href="#today-activity"
                  className="group flex items-center gap-2 rounded-md text-[13px] leading-5 font-medium text-warning-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
                  <span className="min-w-0">
                    {derived.completedWithoutVisit.length} completed without a
                    visit record
                  </span>
                </a>
              </li>
            )}
          </ul>
        ) : (
          <p className="mt-2 flex items-center gap-1.5 text-[13px] leading-5 text-text-muted">
            <Check aria-hidden="true" className="size-4 shrink-0 text-success-text" />
            Nothing needs your attention.
          </p>
        )}
      </div>

      <div id="today-activity" className="mt-4 scroll-mt-24 border-t border-border pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">Today’s activity</h3>
          {derived.activity.length > 3 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={activityExpanded}
              onClick={() => setActivityExpanded((open) => !open)}
              className="text-primary"
            >
              {activityExpanded ? "Show less" : "Show all"}
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "size-3.5 transition-transform duration-200",
                  activityExpanded && "rotate-180",
                )}
              />
            </Button>
          )}
        </div>

        {derived.activity.length === 0 ? (
          <p className="mt-2 text-[13px] leading-5 text-text-muted">
            No completed or cancelled appointments yet today.
          </p>
        ) : (
          <ul className="mt-1 divide-y divide-border">
            {activityItems.map((appt) => (
              <li key={appt.id} className="flex items-center gap-2.5 py-2.5">
                <DicebearAvatar
                  id={appt.patient_id}
                  name={appt.patient_name}
                  className="size-8 shrink-0"
                />
                <span className="min-w-0 flex-1">
                  <Link
                    to={`/patients/${appt.patient_id}`}
                    className="block truncate text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                  >
                    {appt.patient_name}
                  </Link>
                  <span className="block truncate text-xs text-text-muted tabular-nums">
                    {appt.timeLabel}–{appt.endLabel}
                    {appt.reason ? ` · ${appt.reason}` : ""}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <StatusChip status={appt.status} />
                  {activityAction(appt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
