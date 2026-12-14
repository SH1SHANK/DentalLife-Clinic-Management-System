import { Crown, ShieldCheck, User } from "lucide-react"
import { Badge } from "@/shared/ui/primitives/badge"
import { formatRoleLabel } from "@/shared/lib/clinic-role"
import type { ClinicRole } from "@/features/auth"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import { dicebearSeedFromRef } from "@/shared/ui/dicebear-assets/index"

export function MemberAvatar({
  id,
  name,
  avatarRef,
  className,
}: {
  id: string
  name: string
  /** staff.avatar_url — a dicebear: seed ref, a storage path, or null. */
  avatarRef?: string | null
  className?: string
}) {
  return (
    <DicebearAvatar
      id={id}
      seed={dicebearSeedFromRef(avatarRef ?? undefined)}
      name={name}
      className={className}
    />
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
