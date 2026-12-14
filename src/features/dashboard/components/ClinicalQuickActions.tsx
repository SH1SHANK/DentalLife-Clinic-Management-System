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
  // Mobile-first: three equal icon-over-label tiles; from @sm the
  // horizontal desktop tile with description and arrow takes over.
  const tileClass =
    "group flex min-h-[80px] w-full flex-col items-center justify-center gap-1.5 rounded-xl px-2 py-3 text-center transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 active:scale-[0.97] motion-reduce:active:scale-100 @lg:min-h-[72px] @lg:flex-row @lg:justify-start @lg:gap-3.5 @lg:px-4 @lg:py-3.5 @lg:text-left"

  const arrow = (accentClass?: string) => (
    <ArrowRight
      aria-hidden="true"
      className={cn(
        "ml-auto hidden size-4 shrink-0 opacity-40 transition-all duration-150 ease-[var(--ease-out)] motion-safe:group-hover:translate-x-[3px] group-hover:opacity-100 @lg:block",
        accentClass,
      )}
    />
  )

  const iconBox =
    "flex size-10 shrink-0 items-center justify-center rounded-lg transition-transform duration-150 ease-[var(--ease-out)] motion-safe:group-hover:-translate-y-px"

  return (
    <section aria-label="Quick actions" className={cn("grid grid-cols-3 gap-2.5 @lg:gap-3", className)}>
      {showNewPatient && (
        <Link
          to="/patients/new"
          className={cn(
            tileClass,
            "border border-primary/30 bg-primary-soft/60 text-foreground hover:border-primary/50 hover:bg-primary-soft dark:border-primary/25 dark:bg-primary-soft/40",
          )}
        >
          <span className={cn(iconBox, "bg-primary text-on-primary")}>
            <UserPlus aria-hidden="true" className="size-5" />
          </span>
          <span className="w-full min-w-0 text-center @lg:w-auto @lg:text-left">
            <span className="block max-w-full text-[13px] leading-4 font-semibold text-primary-hover @lg:truncate @lg:text-sm @lg:leading-5">
              New patient
            </span>
            <span className="hidden truncate text-xs leading-4 text-text-muted @lg:block">
              Register a patient.
            </span>
          </span>
          {arrow("text-primary-hover")}
        </Link>
      )}

      {showNewAppointment && (
        <button
          type="button"
          onClick={onNewAppointment}
          className={cn(
            tileClass,
            "border border-border bg-surface text-foreground hover:border-indigo-400/60 hover:bg-hover-subtle dark:hover:border-indigo-400/40",
          )}
        >
          <span className={cn(iconBox, "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300")}>
            <CalendarPlus aria-hidden="true" className="size-5" />
          </span>
          <span className="w-full min-w-0 text-center @lg:w-auto @lg:text-left">
            <span className="block max-w-full text-[13px] leading-4 font-medium transition-colors duration-150 group-hover:text-indigo-700 @lg:truncate @lg:text-sm @lg:leading-5 dark:group-hover:text-indigo-300">
              <span className="@lg:hidden">Appointment</span>
              <span className="hidden @lg:inline">New appointment</span>
            </span>
            <span className="hidden truncate text-xs leading-4 text-text-muted @lg:block">
              Schedule a consultation.
            </span>
          </span>
          {arrow("text-indigo-600 dark:text-indigo-300")}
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
          <span className="w-full min-w-0 text-center @lg:w-auto @lg:text-left">
            <span className="block max-w-full text-[13px] leading-4 font-medium transition-colors duration-150 group-hover:text-teal-700 @lg:truncate @lg:text-sm @lg:leading-5 dark:group-hover:text-teal-300">
              New visit
            </span>
            <span className="hidden truncate text-xs leading-4 text-text-muted @lg:block">
              Record a walk-in or consultation.
            </span>
          </span>
          {arrow("text-teal-600 dark:text-teal-300")}
        </button>
      )}
    </section>
  )
}
