import { Link } from "react-router"
import { ArrowRight, CalendarPlus, UserPlus } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { cn } from "@/shared/lib/utils"

/**
 * Single combined empty state for a completely clear schedule (no
 * appointments today and none in the next 7 days). Replaces both the
 * Next Up and Upcoming cards — one message, one call to action,
 * instead of two empty states saying the same thing. With no
 * patients registered yet, the call to action adapts to registering
 * the first patient.
 */
export function EmptySchedule({
  hasPatients,
  canManagePatients,
  canBookAppointments,
  onNewAppointment,
  className,
}: {
  hasPatients: boolean
  canManagePatients: boolean
  canBookAppointments: boolean
  onNewAppointment: () => void
  className?: string
}) {
  return (
    <section
      aria-labelledby="empty-schedule-title"
      className={cn(
        "min-w-0 rounded-xl border border-border bg-surface p-4 sm:p-5",
        className,
      )}
    >
      <div className="flex items-start gap-3.5">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-xl",
            hasPatients
              ? "bg-primary-soft text-primary-hover"
              : "bg-success-soft text-success-text",
          )}
        >
          {hasPatients ? (
            <CalendarPlus aria-hidden="true" className="size-5" />
          ) : (
            <UserPlus aria-hidden="true" className="size-5" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <h2
            id="empty-schedule-title"
            className="font-heading text-lg leading-6 font-semibold text-foreground"
          >
            {hasPatients ? "No appointments on the horizon" : "No patients yet"}
          </h2>
          <p className="mt-1 max-w-md text-sm leading-5 text-text-muted">
            {hasPatients
              ? "Nothing is scheduled for today or the next 7 days. Add an appointment whenever you’re ready."
              : "Register your first patient to start building today’s schedule."}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {hasPatients ? (
              canBookAppointments && (
                <Button type="button" onClick={onNewAppointment}>
                  <CalendarPlus aria-hidden="true" /> Schedule an appointment
                </Button>
              )
            ) : canManagePatients ? (
              <Button asChild>
                <Link to="/patients/new">
                  <UserPlus aria-hidden="true" /> Register a patient
                </Link>
              </Button>
            ) : (
              canBookAppointments && (
                <Button type="button" onClick={onNewAppointment}>
                  <CalendarPlus aria-hidden="true" /> Schedule an appointment
                </Button>
              )
            )}
            {hasPatients && (
              <Button type="button" variant="ghost" asChild>
                <Link to="/calendar">
                  View calendar
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
