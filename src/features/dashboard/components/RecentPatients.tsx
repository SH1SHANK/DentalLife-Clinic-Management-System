import { Link } from "react-router"
import { ChevronRight } from "lucide-react"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import { formatDateIN } from "@/shared/lib/date"
import { cn } from "@/shared/lib/utils"
import type { RecentPatientRegistration } from "@/features/patients"
import { SectionHeading } from "./SectionHeading"

export function RecentPatients({
  patients,
  canManagePatients,
  className,
}: {
  patients: RecentPatientRegistration[]
  canManagePatients: boolean
  className?: string
}) {
  return (
    <aside
      aria-labelledby="recent-title"
      className={cn(
        "min-w-0 rounded-xl border border-border bg-surface p-4 shadow-elev-1 sm:p-5",
        className,
      )}
    >
      <SectionHeading
        id="recent-title"
        title="Recent patients"
        meta="Recently registered"
        action={
          <Link
            to="/patients"
            className="rounded-sm text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            All patients
          </Link>
        }
      />

      {patients.length === 0 ? (
        <div className="mt-3">
          <p className="text-sm text-text-muted">
            No patients have been registered yet.
          </p>
          {canManagePatients && (
            <Link
              to="/patients/new"
              className="mt-2 inline-block rounded-sm text-[13px] font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Register the first patient
            </Link>
          )}
        </div>
      ) : (
        <ul className="mt-1 divide-y divide-border">
          {patients.map((patient) => (
            <li key={patient.id}>
              <Link
                to={`/patients/${patient.id}`}
                className="group flex items-center gap-3 rounded-md px-1 py-2.5 transition-colors duration-150 hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <DicebearAvatar
                  id={patient.id}
                  name={patient.full_name}
                  className="size-9 shrink-0"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium underline-offset-4 group-hover:underline">
                    {patient.full_name}
                  </span>
                  <span className="block truncate text-xs text-text-muted tabular-nums">
                    OP {patient.op_number}
                  </span>
                </span>
                <span className="shrink-0 text-xs text-text-muted tabular-nums">
                  {formatDateIN(patient.created_at)}
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-text-muted opacity-0 transition-all duration-150 motion-safe:group-hover:translate-x-0.5 group-hover:opacity-100"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
