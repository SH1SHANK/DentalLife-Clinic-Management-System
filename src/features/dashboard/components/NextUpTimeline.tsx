import * as React from "react"
import { Link } from "react-router"
import {
  ArrowRight,
  Ban,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Ellipsis,
  Stethoscope,
  TriangleAlert,
  User,
} from "lucide-react"
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/shared/ui/composites"
import { Button } from "@/shared/ui/primitives/button"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import { cn } from "@/shared/lib/utils"
import type { NormalizedAppointment } from "@/features/appointments"
import { SectionHeading } from "./SectionHeading"
import {
  addDaysToKey,
  clinicDateBlockParts,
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

/**
 * Proper next-appointment preview used when today's actionable work is
 * done (or the day is clear): calendar date block, avatar, identity,
 * prominent time, and a clear View appointment action.
 */
function FutureAppointmentPreview({
  appt,
  todayKey,
  onView,
}: {
  appt: NormalizedAppointment
  todayKey: string
  onView: (appt: NormalizedAppointment) => void
}) {
  const block = clinicDateBlockParts(appt.date)
  const relativeDay =
    appt.date === addDaysToKey(todayKey, 1)
      ? "Tomorrow"
      : formatUpcomingHeading(appt.date, todayKey)
  return (
    <button
      type="button"
      onClick={() => onView(appt)}
      aria-label={`View appointment with ${appt.patient_name} on ${formatUpcomingHeading(appt.date, todayKey)} at ${appt.timeLabel}`}
      className="group mt-4 flex w-full flex-wrap items-center gap-x-3.5 gap-y-2 rounded-xl border border-border bg-surface px-3.5 py-3 text-left transition-colors duration-150 hover:border-primary/40 hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring @sm:flex-nowrap"
    >
      <span
        aria-hidden="true"
        className="flex size-14 shrink-0 flex-col items-center justify-center rounded-lg bg-primary-soft text-primary-hover"
      >
        <span className="text-[10px] leading-3 font-semibold tracking-[0.08em] uppercase">
          {block.weekdayShort}
        </span>
        <span className="font-heading text-xl leading-6 font-semibold tabular-nums">
          {block.dayNumber}
        </span>
        <span className="text-[10px] leading-3">{block.monthShort}</span>
      </span>
      <DicebearAvatar
        id={appt.patient_id}
        name={appt.patient_name}
        className="size-10 shrink-0"
      />
      <span className="min-w-[110px] flex-1">
        <span className="block break-words text-sm font-medium underline-offset-4 group-hover:underline @sm:truncate">
          {appt.patient_name}
        </span>
        <span className="block truncate text-xs text-text-muted tabular-nums">
          OP {appt.patient_op}
          {appt.reason ? ` · ${appt.reason}` : ""}
        </span>
        <span className="block truncate text-xs text-text-muted">{relativeDay}</span>
      </span>
      <span className="flex w-full items-center justify-between gap-2 pl-[68px] @sm:w-auto @sm:flex-col @sm:items-end @sm:justify-start @sm:pl-0">
        <span className="text-sm font-semibold tabular-nums">{appt.timeLabel}</span>
        <span className="hidden items-center gap-1 text-xs font-medium text-primary @sm:inline-flex">
          View appointment
          <ArrowRight
            aria-hidden="true"
            className="size-3.5 transition-transform duration-150 motion-safe:group-hover:translate-x-[3px]"
          />
        </span>
      </span>
    </button>
  )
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
  onRecordVisit,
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
  onRecordVisit: (appt: NormalizedAppointment) => void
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
      <Button
        size="sm"
        variant="secondary"
        className="hidden @sm:inline-flex"
        onClick={() => onViewDetails(appt)}
      >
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

  const docOutstanding = derived.completedWithoutVisit
  const daySettled =
    items.length === 0 && derived.total > 0 && derived.remaining === 0
  const showAttentionSummary = daySettled && docOutstanding.length > 0
  const showAllDone =
    daySettled &&
    docOutstanding.length === 0 &&
    derived.emptyKind !== "cancelled"
  const completedOnlyDay =
    derived.completed > 0 && derived.cancelled === 0 && derived.noShow === 0

  const attentionBody =
    docOutstanding.length === 1
      ? completedOnlyDay
        ? "Today’s appointments are complete, but one visit record is still outstanding."
        : "Today’s appointments are settled, but one visit record is still outstanding."
      : completedOnlyDay
        ? `Today’s appointments are complete, but ${docOutstanding.length} visit records are still outstanding.`
        : `Today’s appointments are settled, but ${docOutstanding.length} visit records are still outstanding.`

  const emptyStateKey = showAttentionSummary
    ? `attention-${docOutstanding.length}`
    : showAllDone
      ? "all-done"
      : (derived.emptyKind ?? "none")

  // The featured future appointment plus, when nothing else is scheduled
  // this week, a compact agenda footer replaces the standalone empty
  // Upcoming Appointments card.
  const futurePreview = derived.nextFuture ? (
    <>
      <FutureAppointmentPreview
        appt={derived.nextFuture}
        todayKey={derived.todayKey}
        onView={onViewDetails}
      />
      {derived.featuredFutureId && derived.upcomingGroups.length === 0 && (
        <p className="mt-4 border-t border-border-subtle pt-3 text-xs text-text-muted">
          No additional appointments in the next 7 days.
        </p>
      )}
    </>
  ) : null

  return (
    <section
      id="next-up"
      aria-labelledby="next-up-title"
      className={cn(
        "min-w-0 scroll-mt-24 rounded-xl border border-border bg-surface p-4 sm:p-5",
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
        <div
          key={emptyStateKey}
          className="mt-4 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200"
        >
          {showAttentionSummary && (
            <>
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-warning-soft text-warning-text">
                  <TriangleAlert aria-hidden="true" className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-heading text-base leading-6 font-semibold text-foreground">
                    {docOutstanding.length === 1
                      ? "One last thing to take care of"
                      : "Visit records to complete"}
                  </p>
                  <p className="mt-0.5 text-sm leading-5 text-text-muted">
                    {attentionBody}
                  </p>
                  <div className="mt-3">
                    {docOutstanding.length === 1 && canManagePatients ? (
                      <Button size="sm" onClick={() => onRecordVisit(docOutstanding[0])}>
                        Record visit
                      </Button>
                    ) : (
                      <Button asChild variant="secondary" size="sm">
                        <a
                          href="#today-activity"
                          onClick={() =>
                            window.dispatchEvent(
                              new CustomEvent("dentallife:today-expand-activity"),
                            )
                          }
                        >
                          Review visit records
                        </a>
                      </Button>
                    )}
                  </div>
                </div>
              </div>
              {futurePreview}
            </>
          )}

          {showAllDone && (
            <>
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success-text">
                  <CheckCircle2 aria-hidden="true" className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-heading text-base leading-6 font-semibold text-foreground">
                    All done for today.
                  </p>
                </div>
              </div>
              {futurePreview}
            </>
          )}

          {derived.emptyKind === "clear" && (
            <>
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-low text-text-muted">
                  <CalendarDays aria-hidden="true" className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-heading text-base leading-6 font-semibold text-foreground">
                    Your schedule is clear.
                  </p>
                  <p className="mt-0.5 text-sm leading-5 text-text-muted">
                    A quieter day ahead — no appointments are scheduled for today.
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
              </div>
              {futurePreview}
            </>
          )}

          {derived.emptyKind === "cancelled" && (
            <>
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-low text-text-muted">
                  <CalendarDays aria-hidden="true" className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-heading text-base leading-6 font-semibold text-foreground">
                    No remaining appointments.
                  </p>
                  <p className="mt-0.5 text-sm leading-5 text-text-muted">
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
              </div>
              {futurePreview}
            </>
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
                  className={cn(
                    "group [animation-fill-mode:backwards] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200",
                    index > 0 && "border-t border-border-subtle",
                  )}
                  style={{ animationDelay: `${index * 30}ms` }}
                >
                  <div
                    onClick={(event) => {
                      // Whole-row tap opens details on touch layouts; the
                      // explicit buttons/links keep their own actions.
                      if ((event.target as HTMLElement).closest("a, button")) return
                      onViewDetails(appt)
                    }}
                    className={cn(
                      "flex cursor-pointer flex-wrap items-center gap-x-2.5 gap-y-2 rounded-xl px-2.5 py-3 transition-colors duration-150 @lg:flex-nowrap @lg:gap-3.5 @lg:px-3",
                      item.featured
                        ? item.kind === "overdue"
                          ? "bg-warning-soft/70 ring-1 ring-warning/30"
                          : "bg-primary-soft/70 ring-1 ring-primary/25"
                        : "hover:bg-hover-subtle",
                    )}
                  >
                    <div className="flex w-[52px] shrink-0 flex-col items-end @lg:w-[68px]">
                      <span
                        className={cn(
                          "font-heading leading-5 font-semibold tracking-[-0.01em] tabular-nums",
                          item.featured ? "text-[17px]" : "text-[15px]",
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
                          "relative mt-1.5 shrink-0 rounded-full ring-2 ring-surface transition-transform duration-150 motion-safe:group-hover:scale-125",
                          item.featured ? "size-3" : "size-2.5",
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
                      className={cn("shrink-0", item.featured ? "size-11" : "size-9")}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <Link
                          to={`/patients/${appt.patient_id}`}
                          title={appt.patient_name}
                          className={cn(
                            "min-w-0 break-words underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm @lg:truncate",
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
                              "hidden text-[10px] leading-4 font-semibold tracking-[0.08em] uppercase sm:inline",
                              item.kind === "overdue"
                                ? "text-warning-text"
                                : "text-primary-hover",
                            )}
                          >
                            {item.featuredLabel}
                          </span>
                        )}
                      </div>
                      <p
                        title={[
                          `OP ${appt.patient_op}`,
                          appt.reason,
                          item.relativeLabel,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                        className="line-clamp-2 text-[13px] leading-5 text-text-muted"
                      >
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

                    <div className="flex w-full shrink-0 items-center justify-end gap-1 pl-[64px] @lg:w-auto @lg:pl-0">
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
