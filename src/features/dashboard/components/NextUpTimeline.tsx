import * as React from "react"
import { Link } from "react-router"
import {
  ArrowRight,
  Ban,
  CalendarDays,
  CalendarPlus,
  ChevronRight,
  Ellipsis,
  Stethoscope,
  User,
} from "lucide-react"
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/shared/ui/composites"
import { Button } from "@/shared/ui/primitives/button"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import { cn } from "@/shared/lib/utils"
import type { NormalizedAppointment } from "@/features/appointments"
import { SectionHeading } from "./SectionHeading"
import {
  formatUpcomingHeading,
  type NextUpItem,
  type TodayDerivation,
} from "../model/today"

/** 4 entries at wide section widths, 3 on smaller layouts. */
function useTimelineLimit<T extends HTMLElement>() {
  const ref = React.useRef<T | null>(null)
  const [limit, setLimit] = React.useState(4)

  React.useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => {
      setLimit(element.clientWidth >= 880 ? 4 : 3)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return { ref, limit }
}

export function NextUpTimeline({
  derived,
  canManagePatients,
  canBookAppointments,
  onViewDetails,
  onStartVisit,
  onResolve,
  onReschedule,
  onCancel,
  onNewAppointment,
  className,
}: {
  derived: TodayDerivation
  canManagePatients: boolean
  canBookAppointments: boolean
  onViewDetails: (appt: NormalizedAppointment) => void
  onStartVisit: (appt: NormalizedAppointment) => void
  onResolve: (appt: NormalizedAppointment) => void
  onReschedule: (appt: NormalizedAppointment) => void
  onCancel: (appt: NormalizedAppointment) => void
  onNewAppointment: () => void
  className?: string
}) {
  const { ref: listRef, limit } = useTimelineLimit<HTMLOListElement>()
  const items = derived.nextUpItems
  const visible = items.slice(0, limit)
  const hiddenCount = items.length - visible.length

  const meta =
    derived.overdue.length > 0
      ? `${derived.overdue.length} need${derived.overdue.length === 1 ? "s" : ""} attention`
      : items.length > 0
        ? `${derived.remaining} remaining today`
        : undefined

  const primaryAction = (item: NextUpItem) => {
    const appt = item.appointment
    if (item.kind === "overdue") {
      return (
        <Button size="sm" onClick={() => onResolve(appt)}>
          Resolve
        </Button>
      )
    }
    if (!canManagePatients) {
      return (
        <Button size="sm" variant="secondary" onClick={() => onViewDetails(appt)}>
          View appointment
        </Button>
      )
    }
    if (item.kind === "current" || item.featured) {
      return (
        <Button size="sm" onClick={() => onStartVisit(appt)}>
          Start visit
        </Button>
      )
    }
    return (
      <Button size="sm" variant="secondary" onClick={() => onViewDetails(appt)}>
        View appointment
      </Button>
    )
  }

  const overflowMenu = (item: NextUpItem) => {
    const appt = item.appointment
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
          {canManagePatients && item.kind === "future" && (
            <MenuItem className="min-h-10" onSelect={() => onStartVisit(appt)}>
              <Stethoscope aria-hidden="true" /> Start visit
            </MenuItem>
          )}
          <MenuItem className="min-h-10" asChild>
            <Link to={`/patients/${appt.patient_id}`}>
              <User aria-hidden="true" /> View patient
            </Link>
          </MenuItem>
          <MenuItem className="min-h-10" onSelect={() => onViewDetails(appt)}>
            <CalendarDays aria-hidden="true" /> View appointment
          </MenuItem>
          {canManagePatients && (
            <>
              <MenuItem className="min-h-10" onSelect={() => onReschedule(appt)}>
                <CalendarPlus aria-hidden="true" /> Reschedule
              </MenuItem>
              <MenuItem
                className="min-h-10 text-danger-text"
                onSelect={() => onCancel(appt)}
              >
                <Ban aria-hidden="true" /> Cancel appointment
              </MenuItem>
            </>
          )}
        </MenuContent>
      </Menu>
    )
  }

  return (
    <section
      id="next-up"
      aria-labelledby="next-up-title"
      className={cn(
        "min-w-0 scroll-mt-24 rounded-xl border border-border bg-surface p-4 shadow-elev-1 sm:p-5",
        className,
      )}
    >
      <SectionHeading
        id="next-up-title"
        title="Next up"
        meta={meta}
        action={
          <Link
            to="/calendar"
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
          >
            View calendar
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
        }
      />

      {items.length === 0 ? (
        <div className="mt-4">
          {derived.emptyKind === "completed" && (
            <div className="rounded-lg border border-dashed border-border bg-surface-low/60 px-4 py-4">
              <p className="font-heading text-[15px] font-semibold text-foreground">
                You’re all caught up.
              </p>
              <p className="mt-0.5 text-[13px] leading-5 text-text-muted">
                {derived.completed === 1
                  ? "Today’s scheduled appointment is complete."
                  : `All ${derived.completed} scheduled appointments for today are complete.`}
              </p>
              {derived.nextFuture && (
                <button
                  type="button"
                  onClick={() => onViewDetails(derived.nextFuture!)}
                  className="group mt-3 flex w-full items-center gap-3 rounded-lg border border-border bg-surface px-3 py-2.5 text-left transition-colors duration-150 hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <DicebearAvatar
                    id={derived.nextFuture.patient_id}
                    name={derived.nextFuture.patient_name}
                    className="size-9 shrink-0"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium group-hover:underline">
                      {derived.nextFuture.patient_name}
                    </span>
                    <span className="block truncate text-xs text-text-muted tabular-nums">
                      Next · {formatUpcomingHeading(derived.nextFuture.date, derived.todayKey)} ·{" "}
                      {derived.nextFuture.timeLabel}
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 shrink-0 text-text-muted opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                  />
                </button>
              )}
              <a
                href="#today-activity"
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                View today’s activity
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </a>
            </div>
          )}

          {derived.emptyKind === "clear" && (
            <div className="rounded-lg border border-dashed border-border bg-surface-low/60 px-4 py-4">
              <p className="font-heading text-[15px] font-semibold text-foreground">
                A clear schedule today.
              </p>
              <p className="mt-0.5 text-[13px] leading-5 text-text-muted">
                There are no appointments scheduled for today.
              </p>
              {canBookAppointments && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={onNewAppointment}
                >
                  <CalendarPlus aria-hidden="true" /> New appointment
                </Button>
              )}
            </div>
          )}

          {derived.emptyKind === "cancelled" && (
            <div className="rounded-lg border border-dashed border-border bg-surface-low/60 px-4 py-4">
              <p className="font-heading text-[15px] font-semibold text-foreground">
                No remaining appointments.
              </p>
              <p className="mt-0.5 text-[13px] leading-5 text-text-muted">
                Today’s scheduled appointments have been cancelled.
              </p>
              {canBookAppointments && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={onNewAppointment}
                >
                  <CalendarPlus aria-hidden="true" /> New appointment
                </Button>
              )}
            </div>
          )}

          {derived.emptyKind === "settled" && (
            <div className="rounded-lg border border-dashed border-border bg-surface-low/60 px-4 py-4">
              <p className="font-heading text-[15px] font-semibold text-foreground">
                You’re all caught up.
              </p>
              <p className="mt-0.5 text-[13px] leading-5 text-text-muted tabular-nums">
                No appointments remain today · {derived.completed} completed
                {derived.cancelled > 0 ? ` · ${derived.cancelled} cancelled` : ""}
                {derived.noShow > 0 ? ` · ${derived.noShow} no-show` : ""}.
              </p>
              <a
                href="#today-activity"
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                View today’s activity
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </a>
            </div>
          )}
        </div>
      ) : (
        <>
          <ol ref={listRef} className="mt-2">
            {visible.map((item, index) => {
              const appt = item.appointment
              return (
                <li
                  key={appt.id}
                  className="group [animation-fill-mode:backwards] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200"
                  style={{ animationDelay: `${index * 30}ms` }}
                >
                  <div
                    className={cn(
                      "flex items-center gap-2.5 rounded-xl px-2.5 py-3 transition-colors duration-150 sm:gap-3.5 sm:px-3",
                      item.featured
                        ? item.kind === "overdue"
                          ? "bg-warning-soft/70 ring-1 ring-warning/30"
                          : "bg-primary-soft/70 ring-1 ring-primary/25"
                        : "hover:bg-hover-subtle",
                    )}
                  >
                    <div className="flex w-[58px] shrink-0 flex-col items-end sm:w-[68px]">
                      <span
                        className={cn(
                          "font-heading text-[15px] leading-5 font-semibold tracking-[-0.01em] tabular-nums",
                          item.kind === "overdue"
                            ? "text-warning-text"
                            : "text-foreground",
                        )}
                        aria-label={`Starts ${item.startLabel}`}
                      >
                        {item.startLabel}
                      </span>
                      <span className="text-[11px] leading-4 text-text-muted tabular-nums">
                        {item.endLabel} · {item.durationLabel}
                      </span>
                    </div>

                    <div
                      aria-hidden="true"
                      className="relative flex w-5 shrink-0 items-start justify-center self-stretch"
                    >
                      <span className="absolute inset-y-[-12px] w-px bg-border" />
                      <span
                        className={cn(
                          "relative mt-1.5 size-2.5 shrink-0 rounded-full ring-2 ring-surface transition-transform duration-150 motion-safe:group-hover:scale-125",
                          item.kind === "overdue"
                            ? "bg-warning"
                            : item.featured || item.kind === "current"
                              ? "bg-primary"
                              : "border border-border-strong bg-surface-high",
                        )}
                      />
                    </div>

                    <DicebearAvatar
                      id={appt.patient_id}
                      name={appt.patient_name}
                      className="size-10 shrink-0"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <Link
                          to={`/patients/${appt.patient_id}`}
                          className={cn(
                            "min-w-0 truncate underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm",
                            item.featured
                              ? "font-heading text-base leading-5 font-semibold tracking-[-0.01em]"
                              : "text-sm leading-5 font-medium",
                          )}
                        >
                          {appt.patient_name}
                        </Link>
                        {item.featuredLabel && (
                          <span
                            className={cn(
                              "text-[10px] leading-4 font-semibold tracking-[0.08em] uppercase",
                              item.kind === "overdue"
                                ? "text-warning-text"
                                : "text-primary-hover",
                            )}
                          >
                            {item.featuredLabel}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[13px] leading-5 text-text-muted">
                        <span className="tabular-nums">OP {appt.patient_op}</span>
                        {appt.reason ? ` · ${appt.reason}` : ""}
                        {` · ${item.relativeLabel}`}
                        {appt.invitation_status === "sent" && " · Invitation requested"}
                        {appt.invitation_status === "failed" && (
                          <span className="text-danger-text"> · Invitation failed</span>
                        )}
                        <span className="sr-only"> · Status Scheduled</span>
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {primaryAction(item)}
                      {overflowMenu(item)}
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>

          {hiddenCount > 0 && (
            <Link
              to="/calendar"
              className="mt-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[13px] font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              View all {hiddenCount} remaining appointment
              {hiddenCount === 1 ? "" : "s"}
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          )}
        </>
      )}
    </section>
  )
}
