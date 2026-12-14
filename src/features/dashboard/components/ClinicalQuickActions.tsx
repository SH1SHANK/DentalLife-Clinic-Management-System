import { Link } from "react-router"
import { ArrowRight, CalendarPlus, Stethoscope, UserPlus } from "lucide-react"
import { cn } from "@/shared/lib/utils"

/**
 * Compact clinical action bar: the three essential workflows as equally
 * weighted tiles. Patient search lives in the global header / command
 * palette, so no duplicate search field appears here.
 */
export function ClinicalQuickActions({
  showNewPatient,
  showNewAppointment,
  showNewVisit,
  onNewAppointment,
  onNewVisit,
  className,
}: {
  showNewPatient: boolean
  showNewAppointment: boolean
  showNewVisit: boolean
  onNewAppointment: () => void
  onNewVisit: () => void
  className?: string
}) {
  const tileClass =
    "group flex min-h-[72px] w-full items-center gap-3 rounded-xl px-4 py-3.5 text-left transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 active:scale-[0.99] motion-reduce:active:scale-100"

  const arrow = (
    <ArrowRight
      aria-hidden="true"
      className="ml-auto size-4 shrink-0 opacity-40 transition-all duration-150 ease-[var(--ease-out)] motion-safe:group-hover:translate-x-[3px] group-hover:opacity-100"
    />
  )

  const iconBox =
    "flex size-10 shrink-0 items-center justify-center rounded-lg transition-transform duration-150 ease-[var(--ease-out)] motion-safe:group-hover:-translate-y-px"

  return (
    <section aria-label="Quick actions" className={cn("grid gap-3 @sm:grid-cols-3", className)}>
      {showNewPatient && (
        <Link
          to="/patients/new"
          className={cn(
            tileClass,
            "border border-transparent bg-primary text-on-primary hover:bg-primary-hover",
          )}
        >
          <span className={cn(iconBox, "bg-white/15")}>
            <UserPlus aria-hidden="true" className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm leading-5 font-medium">
              New patient
            </span>
            <span className="block truncate text-xs leading-4 opacity-80">
              Register a patient.
            </span>
          </span>
          {arrow}
        </Link>
      )}

      {showNewAppointment && (
        <button
          type="button"
          onClick={onNewAppointment}
          className={cn(
            tileClass,
            "border border-border bg-surface text-foreground hover:border-primary/40 hover:bg-hover-subtle",
          )}
        >
          <span className={cn(iconBox, "bg-primary-soft text-primary-hover")}>
            <CalendarPlus aria-hidden="true" className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm leading-5 font-medium transition-colors duration-150 group-hover:text-primary-hover">
              New appointment
            </span>
            <span className="block truncate text-xs leading-4 text-text-muted">
              Schedule a consultation.
            </span>
          </span>
          {arrow}
        </button>
      )}

      {showNewVisit && (
        <button
          type="button"
          onClick={onNewVisit}
          className={cn(
            tileClass,
            "border border-border bg-surface text-foreground hover:border-teal-600/40 hover:bg-hover-subtle",
          )}
        >
          <span className={cn(iconBox, "bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300")}>
            <Stethoscope aria-hidden="true" className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm leading-5 font-medium transition-colors duration-150 group-hover:text-teal-700 dark:group-hover:text-teal-300">
              New visit
            </span>
            <span className="block truncate text-xs leading-4 text-text-muted">
              Record a walk-in or consultation.
            </span>
          </span>
          {arrow}
        </button>
      )}
    </section>
  )
}
