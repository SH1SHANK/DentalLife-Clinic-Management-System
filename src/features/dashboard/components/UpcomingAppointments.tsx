import { Link } from "react-router"
import { ArrowRight, CalendarPlus, ChevronRight } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import { cn } from "@/shared/lib/utils"
import type { NormalizedAppointment } from "@/features/appointments"
import { SectionHeading } from "./SectionHeading"
import { clinicDateBlockParts, type UpcomingGroup } from "../model/today"

export function UpcomingAppointments({
  groups,
  hasFeaturedFuture,
  hasMoreUpcoming,
  canBookAppointments,
  onSelect,
  onNewAppointment,
  className,
}: {
  groups: UpcomingGroup[]
  /** Next Up already features the next future appointment. */
  hasFeaturedFuture: boolean
  hasMoreUpcoming: boolean
  canBookAppointments: boolean
  onSelect: (appt: NormalizedAppointment) => void
  onNewAppointment: () => void
  className?: string
}) {
  return (
    <section
      aria-labelledby="upcoming-title"
      className={cn(
        "min-w-0 rounded-xl border border-border bg-surface p-4 sm:p-5",
        className,
      )}
    >
      <SectionHeading
        id="upcoming-title"
        title="Upcoming appointments"
        meta="Next 7 days"
        action={
          <Link
            to="/calendar"
            className="inline-flex items-center gap-1 rounded-sm text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            View calendar
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
        }
      />

      {groups.length === 0 ? (
        <div className="mt-3">
          <p className="text-sm text-text-muted">
            {hasFeaturedFuture
              ? "No additional appointments in the next 7 days."
              : "No appointments scheduled in the next 7 days."}
          </p>
          {!hasFeaturedFuture && canBookAppointments && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={onNewAppointment}
            >
              <CalendarPlus aria-hidden="true" /> Schedule appointment
            </Button>
          )}
        </div>
      ) : (
        <>
          {groups.map((group) => {
            const block = clinicDateBlockParts(group.date)
            return (
              <div key={group.date} className="mt-4 flex gap-3.5 first:mt-3">
                <div
                  aria-hidden="true"
                  className="flex size-12 shrink-0 flex-col items-center justify-center rounded-lg border border-border bg-surface-low"
                >
                  <span className="text-[9px] leading-3 font-semibold tracking-[0.08em] text-text-muted uppercase">
                    {block.weekdayShort}
                  </span>
                  <span className="font-heading text-lg leading-5 font-semibold text-foreground tabular-nums">
                    {block.dayNumber}
                  </span>
                  <span className="text-[9px] leading-3 text-text-muted">
                    {block.monthShort}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-xs font-medium text-text-muted tabular-nums">
                    {group.heading}
                  </h3>
                  <ul className="mt-0.5 divide-y divide-border-subtle">
                    {group.items.map((appt) => (
                      <li key={appt.id}>
                        <button
                          type="button"
                          onClick={() => onSelect(appt)}
                          className="group flex w-full items-center gap-3 rounded-md px-1 py-2.5 text-left transition-colors duration-150 hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label={`View appointment with ${appt.patient_name} at ${appt.timeLabel}`}
                        >
                          <DicebearAvatar
                            id={appt.patient_id}
                            name={appt.patient_name}
                            className="size-9 shrink-0"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium underline-offset-4 group-hover:underline">
                              {appt.patient_name}
                            </span>
                            <span className="block truncate text-xs text-text-muted tabular-nums">
                              OP {appt.patient_op}
                              {appt.reason ? ` · ${appt.reason}` : ""}
                            </span>
                          </span>
                          <span className="shrink-0 text-sm font-semibold tabular-nums">
                            {appt.timeLabel}
                          </span>
                          <ChevronRight
                            aria-hidden="true"
                            className="size-4 shrink-0 text-text-muted opacity-0 transition-[opacity,transform] duration-150 motion-safe:group-hover:translate-x-0.5 group-hover:opacity-100"
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )
          })}

          {hasMoreUpcoming && (
            <Link
              to="/calendar"
              className="mt-3 inline-flex items-center gap-1.5 rounded-md px-1 py-1 text-[13px] font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              View all upcoming appointments
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          )}
        </>
      )}
    </section>
  )
}
