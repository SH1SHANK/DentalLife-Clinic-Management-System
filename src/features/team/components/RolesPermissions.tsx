import { Check, Crown, Minus, ShieldCheck, User } from "lucide-react"
import type { ClinicRole } from "@/features/auth"
import { ALL_CAPABILITIES, CAPABILITY_LABELS, ROLE_EXPLANATIONS } from "../model/role-info"
import { hasCapability } from "@/features/auth"
import { cn } from "@/shared/lib/utils"

const ROLE_ORDER: ClinicRole[] = ["super_admin", "admin", "staff"]

const ROLE_ICONS: Record<ClinicRole, React.ElementType> = {
  super_admin: Crown,
  admin: ShieldCheck,
  staff: User,
}

const ROLE_TINTS: Record<ClinicRole, string> = {
  super_admin: "bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300",
  admin: "bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300",
  staff: "bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300",
}

/**
 * Roles & Permissions reference (read-only): descriptions and the comparison
 * matrix are derived from the enforced capability model, never invented.
 */
export function RolesPermissions({ activeCounts }: { activeCounts: Record<ClinicRole, number> }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="grid items-start gap-4 md:grid-cols-3">
        {ROLE_ORDER.map((role) => {
          const info = ROLE_EXPLANATIONS[role]
          const Icon = ROLE_ICONS[role]
          return (
            <section
              key={role}
              aria-label={`${info.title} role`}
              className="rounded-xl border border-border bg-surface px-5 py-4 shadow-elev-1"
            >
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", ROLE_TINTS[role])}>
                  <Icon className="size-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-heading text-[15px] font-semibold">{info.title}</h3>
                  <p className="text-xs text-text-muted tabular-nums">
                    {activeCounts[role]} active member{activeCounts[role] === 1 ? "" : "s"}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-text-muted">{info.description}</p>
              <ul className="mt-3 space-y-1.5">
                {info.responsibilities.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm">
                    <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
                    {item}
                  </li>
                ))}
              </ul>
              {info.restrictions.length > 0 && (
                <p className="mt-3 border-t border-border-subtle pt-3 text-[13px] leading-relaxed text-text-muted">
                  {info.restrictions.join(". ")}.
                </p>
              )}
            </section>
          )
        })}
      </div>

      <section
        aria-label="Permission comparison"
        className="overflow-hidden rounded-xl border border-border bg-surface shadow-elev-1"
      >
        <div className="border-b border-border-subtle px-5 py-4">
          <h3 className="font-heading text-[15px] font-semibold">What each role can do</h3>
          <p className="mt-0.5 text-[13px] text-text-muted">
            The exact permissions enforced by DentalLife for every account.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <caption className="sr-only">Capability comparison by clinic role</caption>
            <thead>
              <tr className="bg-surface-low text-left">
                <th scope="col" className="px-5 py-3 text-[13px] font-medium text-text-muted">Capability</th>
                {ROLE_ORDER.map((role) => (
                  <th key={role} scope="col" className="px-4 py-3 text-center text-[13px] font-medium text-text-muted">
                    {ROLE_EXPLANATIONS[role].title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {ALL_CAPABILITIES.map((capability) => (
                <tr key={capability} className="transition-colors hover:bg-hover-subtle">
                  <th scope="row" className="px-5 py-2.5 text-left font-normal">
                    {CAPABILITY_LABELS[capability]}
                  </th>
                  {ROLE_ORDER.map((role) => (
                    <td key={role} className="px-4 py-2.5 text-center">
                      {hasCapability(role, capability) ? (
                        <span className="inline-flex items-center justify-center text-success" aria-label="Included">
                          <Check aria-hidden="true" className="size-4" />
                        </span>
                      ) : (
                        <span className="inline-flex items-center justify-center text-text-muted" aria-label="Not included">
                          <Minus aria-hidden="true" className="size-4" />
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
