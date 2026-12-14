import * as React from "react"
import { Link } from "react-router"
import { Check, ChevronDown, ChevronRight, TriangleAlert } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import { cn } from "@/shared/lib/utils"
import type { NormalizedAppointment } from "@/features/appointments"
import { SectionHeading } from "./SectionHeading"
import { StatusChip } from "./StatusChip"
import { formatShortClinicDate, type TodayDerivation } from "../model/today"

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

  // Next Up's attention summary can ask for the full activity list.
  React.useEffect(() => {
    const expand = () => setActivityExpanded(true)
    window.addEventListener("dentallife:today-expand-activity", expand)
    return () =>
      window.removeEventListener("dentallife:today-expand-activity", expand)
  }, [])

  const total = derived.total
  const pct = (count: number) => (total === 0 ? 0 : (count / total) * 100)

  const segments = [
    { key: "completed", count: derived.completed, label: "Completed", style: { backgroundColor: "var(--status-completed-fg)" } },
    { key: "remaining", count: derived.remaining, label: "Remaining", style: { backgroundColor: "var(--color-primary)" } },
    { key: "cancelled", count: derived.cancelled, label: "Cancelled", style: { backgroundColor: "var(--status-cancelled-fg)" } },
    ...(derived.noShow > 0
      ? [{ key: "no-show", count: derived.noShow, label: "No-show", style: { backgroundColor: "var(--status-no-show-fg)" } }]
      : []),
  ]

  const metrics = [
    { label: "Completed", value: derived.completed },
    { label: "Remaining", value: derived.remaining },
    { label: "Cancelled", value: derived.cancelled },
    ...(derived.noShow > 0 ? [{ label: "No-show", value: derived.noShow }] : []),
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
        <Button size="sm" variant="secondary" onClick={() => onRecordVisit(appt)}>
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

  const attentionRowClass =
    "group flex items-center gap-2.5 rounded-lg bg-warning-soft/70 px-3 py-2.5 ring-1 ring-warning/25 transition-colors duration-150 hover:bg-warning-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

  return (
    <section
      aria-labelledby="overview-title"
      className={cn(
        "min-w-0 rounded-xl border border-border bg-surface p-4 sm:p-5",
        className,
      )}
    >
      <SectionHeading
        id="overview-title"
        title="Today’s overview"
        meta={formatShortClinicDate(derived.todayKey)}
      />

      {total === 0 ? (
        <p className="mt-3 text-sm leading-5 text-text-muted">
          No appointments scheduled today.
        </p>
      ) : (
        <>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="font-heading text-[28px] leading-8 font-semibold tracking-[-0.02em] text-foreground tabular-nums">
              {derived.completed}
              <span className="text-text-muted"> / {total}</span>
            </span>
            <span className="text-[13px] leading-5 text-text-muted">
              {total === 1 ? "Appointment completed" : "Appointments completed"}
            </span>
          </div>

          <div
            role="img"
            aria-label={`${derived.completed} completed, ${derived.remaining} remaining, ${derived.cancelled} cancelled${derived.noShow > 0 ? `, ${derived.noShow} no-show` : ""} of ${total} appointments today.`}
            className="mt-2.5 flex h-1.5 w-full overflow-hidden rounded-full bg-surface-high"
          >
            {segments
              .filter((segment) => segment.count > 0)
              .map((segment) => (
                <span
                  key={segment.key}
                  title={`${segment.label}: ${segment.count}`}
                  className="h-full transition-[width] duration-[400ms] ease-[var(--ease-out)]"
                  style={{ width: `${pct(segment.count)}%`, ...segment.style }}
                />
              ))}
          </div>

          <dl
            className={cn(
              "mt-3 grid gap-2",
              metrics.length === 4 ? "grid-cols-4" : "grid-cols-3",
            )}
          >
            {metrics.map((metric) => (
              <div key={metric.label}>
                <dd
                  className={cn(
                    "font-heading text-lg leading-6 tabular-nums",
                    metric.value > 0
                      ? "font-semibold text-foreground"
                      : "font-medium text-text-muted",
                  )}
                >
                  {metric.value}
                </dd>
                <dt className="text-[11px] leading-4 font-medium tracking-[0.04em] text-text-muted">
                  {metric.label}
                </dt>
              </div>
            ))}
          </dl>
        </>
      )}

      {hasAttention ? (
        <div className="mt-4 border-t border-border pt-3.5">
          <h3 className="text-[11px] leading-4 font-semibold tracking-[0.08em] text-text-muted uppercase">
            Needs attention
          </h3>
          <ul className="mt-2.5 space-y-2">
            {derived.overdue.length > 0 && (
              <li>
                <a href="#next-up" className={attentionRowClass}>
                  <TriangleAlert
                    aria-hidden="true"
                    className="size-4 shrink-0 text-warning-text"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] leading-5 font-semibold text-foreground">
                      Past-due appointments
                    </span>
                    <span className="block text-xs leading-4 text-text-muted tabular-nums">
                      {derived.overdue.length}{" "}
                      {derived.overdue.length === 1 ? "appointment" : "appointments"}{" "}
                      past their scheduled end.
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 shrink-0 text-warning-text transition-transform duration-150 motion-safe:group-hover:translate-x-0.5"
                  />
                </a>
              </li>
            )}
            {derived.completedWithoutVisit.length > 0 && (
              <li>
                <a href="#today-activity" className={attentionRowClass}>
                  <TriangleAlert
                    aria-hidden="true"
                    className="size-4 shrink-0 text-warning-text"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] leading-5 font-semibold text-foreground">
                      Visit records pending
                    </span>
                    <span className="block text-xs leading-4 text-text-muted tabular-nums">
                      {derived.completedWithoutVisit.length} completed{" "}
                      {derived.completedWithoutVisit.length === 1
                        ? "appointment requires"
                        : "appointments require"}{" "}
                      documentation.
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 shrink-0 text-warning-text transition-transform duration-150 motion-safe:group-hover:translate-x-0.5"
                  />
                </a>
              </li>
            )}
          </ul>
        </div>
      ) : (
        <p className="mt-3 flex items-center gap-1.5 text-[13px] leading-5 text-text-muted">
          <Check aria-hidden="true" className="size-4 shrink-0 text-success-text" />
          Nothing needs your attention.
        </p>
      )}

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
          <ul
            key={activityExpanded ? "expanded" : "preview"}
            className="mt-1 divide-y divide-border motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-[250ms]"
          >
            {activityItems.map((appt) => (
              <li key={appt.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 py-2.5 @sm:flex-nowrap">
                <DicebearAvatar
                  id={appt.patient_id}
                  name={appt.patient_name}
                  className="size-8 shrink-0"
                />
                <span className="min-w-0 flex-1">
                  <Link
                    to={`/patients/${appt.patient_id}`}
                    title={appt.patient_name}
                    className="block truncate text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                  >
                    {appt.patient_name}
                  </Link>
                  <span
                    title={
                      appt.reason
                        ? `${appt.timeLabel}–${appt.endLabel} · ${appt.reason}`
                        : undefined
                    }
                    className="block text-xs leading-4 text-text-muted tabular-nums [overflow-wrap:anywhere]"
                  >
                    {appt.timeLabel}–{appt.endLabel}
                    {appt.reason ? ` · ${appt.reason}` : ""}
                  </span>
                </span>
                <span className="flex w-full shrink-0 items-center justify-end gap-2 pl-[44px] @sm:w-auto @sm:pl-0">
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
