import { Crown, ShieldCheck, User } from "lucide-react"
import { Badge } from "@/shared/ui/primitives/badge"
import { formatRoleLabel } from "@/shared/lib/clinic-role"
import type { ClinicRole } from "@/features/auth"
import { cn } from "@/shared/lib/utils"

const AVATAR_TINTS = [
  "bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  "bg-teal-100 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300",
  "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300",
  "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
  "bg-slate-200 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300",
]

export function memberAvatarTint(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  return AVATAR_TINTS[hash % AVATAR_TINTS.length]
}

export function memberInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("")
}

export function MemberAvatar({
  id,
  name,
  className,
}: {
  id: string
  name: string
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
        memberAvatarTint(id),
        className,
      )}
    >
      {memberInitials(name)}
    </span>
  )
}

/** Role presentation: Super Admin violet, Admin blue, Staff neutral. */
export function RoleBadge({ role }: { role: ClinicRole }) {
  if (role === "super_admin") {
    return (
      <Badge className="border-violet-600/30 bg-violet-600/10 text-violet-700 dark:border-violet-400/30 dark:bg-violet-400/10 dark:text-violet-300">
        <Crown aria-hidden="true" />
        Super Admin
      </Badge>
    )
  }
  if (role === "admin") {
    return (
      <Badge className="border-blue-600/30 bg-blue-600/10 text-blue-700 dark:border-blue-400/30 dark:bg-blue-400/10 dark:text-blue-300">
        <ShieldCheck aria-hidden="true" />
        Admin
      </Badge>
    )
  }
  return (
    <Badge variant="secondary">
      <User aria-hidden="true" />
      Staff
    </Badge>
  )
}

export function MemberStatusBadge({ status }: { status: "active" | "deactivated" }) {
  if (status === "active") {
    return (
      <Badge variant="success">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
        Active
      </Badge>
    )
  }
  return <Badge variant="secondary">Deactivated</Badge>
}

export { formatRoleLabel }
