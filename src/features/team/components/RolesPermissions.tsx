import * as React from "react"
import { Check, ChevronDown, Crown, Minus, ShieldCheck, User } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/primitives/dialog"
import { hasCapability, type ClinicRole } from "@/features/auth"
import { cn } from "@/shared/lib/utils"
import { ALL_CAPABILITIES, CAPABILITY_LABELS, ROLE_EXPLANATIONS } from "../model/role-info"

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
 * Roles & Permissions reference dialog (progressive disclosure): compact
 * role descriptions first, the full capability matrix on demand. Content is
 * derived from the enforced capability model — read-only by design.
 */
export function RolesPermissionsDialog({
  open,
  onOpenChange,
  activeCounts,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeCounts: Record<ClinicRole, number>
}) {
  const [matrixOpen, setMatrixOpen] = React.useState(false)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl" mobileSheet>
        <DialogHeader>
          <DialogTitle>Roles &amp; permissions</DialogTitle>
          <DialogDescription>
            What each clinic role can do in DentalLife. These permissions are enforced by the
            server for every account — they cannot be edited here.
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[65vh] flex-col gap-5 overflow-y-auto pr-1">
          <ul className="divide-y divide-border-subtle rounded-xl border border-border">
            {ROLE_ORDER.map((role) => {
              const info = ROLE_EXPLANATIONS[role]
              const Icon = ROLE_ICONS[role]
              return (
                <li key={role} className="flex gap-3.5 px-4 py-3.5">
                  <span aria-hidden="true" className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", ROLE_TINTS[role])}>
                    <Icon className="size-[18px]" />
                  </span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-heading text-[15px] font-semibold">{info.title}</span>
                      <span className="text-xs text-text-muted tabular-nums">
                        {activeCounts[role]} active member{activeCounts[role] === 1 ? "" : "s"}
                      </span>
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-text-muted">{info.description}</p>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-text-muted">
                      <span className="font-medium text-text">Mainly: </span>
                      {info.responsibilities.join(" · ")}
                    </p>
                    {info.restrictions.length > 0 && (
                      <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
                        <span className="font-medium text-text">Restrictions: </span>
                        {info.restrictions.join(". ")}.
                      </p>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>

          <div className="rounded-xl border border-border">
            <button
              type="button"
              aria-expanded={matrixOpen}
              onClick={() => setMatrixOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>
                <span className="block text-sm font-semibold">Compare permissions</span>
                <span className="block text-[13px] text-text-muted">Every capability, each role.</span>
              </span>
              <ChevronDown
                aria-hidden="true"
                className={cn("size-4 shrink-0 text-text-muted transition-transform duration-150", matrixOpen && "rotate-180")}
              />
            </button>
            {matrixOpen && (
              <div className="overflow-x-auto border-t border-border-subtle">
                <table className="w-full min-w-[560px] border-collapse text-sm">
                  <caption className="sr-only">Capability comparison by clinic role</caption>
                  <thead>
                    <tr className="bg-surface-low text-left">
                      <th scope="col" className="px-4 py-2.5 text-[13px] font-medium text-text-muted">Capability</th>
                      {ROLE_ORDER.map((role) => (
                        <th key={role} scope="col" className="px-3 py-2.5 text-center text-[13px] font-medium text-text-muted">
                          {ROLE_EXPLANATIONS[role].title}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {ALL_CAPABILITIES.map((capability) => (
                      <tr key={capability} className="transition-colors hover:bg-hover-subtle">
                        <th scope="row" className="px-4 py-2 text-left font-normal">
                          {CAPABILITY_LABELS[capability]}
                        </th>
                        {ROLE_ORDER.map((role) => (
                          <td key={role} className="px-3 py-2 text-center">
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
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
