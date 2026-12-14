import * as React from "react"
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  TriangleAlert,
  UserCheck,
  UserMinus,
  X,
} from "lucide-react"
import { formatKolkataDateTime as formatKolkataDate } from "@/shared/lib/date"
import { formatRoleLabel } from "@/shared/lib/clinic-role"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { notifySuccess } from "@/shared/lib/toast"
import type { UserDirectoryRecord } from "../api/team.ts"
import type { PendingAction } from "../model/useTeamManagement"
import { capabilitiesForRole, CAPABILITY_LABELS, ROLE_EXPLANATIONS } from "../model/role-info"
import { MemberAvatar, MemberStatusBadge, RoleBadge } from "./MemberBadges"

function copyText(value: string, label: string) {
  void navigator.clipboard?.writeText(value).then(() => notifySuccess(`${label} copied.`))
}

function DrawerSection({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section aria-label={title} className="border-t border-border-subtle px-5 py-4">
      <h3 className="pb-3 text-xs font-semibold tracking-wide text-text-muted uppercase">{title}</h3>
      {children}
    </section>
  )
}

function InfoRow({
  label,
  children,
  copyValue,
}: {
  label: string
  children: React.ReactNode
  copyValue?: string
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="shrink-0 text-sm text-text-muted">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1.5 text-right text-sm font-medium">
        <span className="min-w-0 truncate">{children}</span>
        {copyValue && (
          <button
            type="button"
            aria-label={`Copy ${label.toLowerCase()}`}
            title={`Copy ${label.toLowerCase()}`}
            onClick={() => copyText(copyValue, label)}
            className="shrink-0 rounded p-0.5 text-text-muted transition-colors hover:bg-hover-subtle hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Copy aria-hidden="true" className="size-3.5" />
          </button>
        )}
      </dd>
    </div>
  )
}

/**
 * Member management drawer: identity, role explanation, authorised account
 * actions and a danger zone. Destructive/privilege actions route through
 * the shared confirmation flow in the parent (model-owned).
 */
export function MemberDrawer({
  user,
  isCurrentUser,
  protectionNotice,
  capabilities,
  onClose,
  onAction,
}: {
  user: UserDirectoryRecord | null
  isCurrentUser: boolean
  protectionNotice: string | null
  capabilities: {
    canPromote: boolean
    canDemote: boolean
    canDeactivate: boolean
    canReactivate: boolean
  }
  onClose: () => void
  onAction: (action: PendingAction) => void
}) {
  const closeRef = React.useRef<HTMLButtonElement>(null)
  const returnFocusRef = React.useRef<Element | null>(null)

  React.useEffect(() => {
    if (user) {
      returnFocusRef.current = document.activeElement
      closeRef.current?.focus()
    }
    return () => {
      if (user && returnFocusRef.current instanceof HTMLElement) {
        returnFocusRef.current.focus()
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  React.useEffect(() => {
    if (!user) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [user, onClose])

  if (!user) return null

  const roleInfo = ROLE_EXPLANATIONS[user.role]
  const roleCaps = capabilitiesForRole(user.role)
  const showDangerZone = capabilities.canDeactivate || capabilities.canReactivate

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`Manage ${user.full_name}`}>
      <button
        type="button"
        aria-label="Close member details"
        className="absolute inset-0 bg-black/40 motion-safe:animate-in motion-safe:fade-in-0"
        onClick={onClose}
      />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-[560px] flex-col bg-surface shadow-elev-4 motion-safe:animate-in motion-safe:slide-in-from-right-4 motion-safe:fade-in-0 motion-safe:duration-200">
        <div className="bg-primary-soft/60 px-5 py-4 dark:bg-primary-soft/30">
          <div className="flex items-start gap-3.5">
            <MemberAvatar id={user.id} name={user.full_name} avatarRef={user.avatar_url} className="size-12 text-sm" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-lg leading-6 font-semibold tracking-[-0.01em]">{user.full_name}</h2>
                {isCurrentUser && <Badge variant="secondary">You</Badge>}
              </div>
              <p className="truncate text-sm text-text-muted">{user.email}</p>
              {user.designation && <p className="text-sm font-medium">{user.designation}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <RoleBadge role={user.role} />
                <MemberStatusBadge status={user.status} />
              </div>
            </div>
            <Button
              ref={closeRef}
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Close member details"
              onClick={onClose}
            >
              <X aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto pb-2">
          <DrawerSection title="Member overview">
            <dl className="divide-y divide-border-subtle/70">
              <InfoRow label="Email" copyValue={user.email}>
                {user.email}
              </InfoRow>
              <InfoRow label="Phone" copyValue={user.phone ?? undefined}>
                {user.phone ?? "Not provided"}
              </InfoRow>
              <InfoRow label="Designation">{user.designation ?? "Not provided"}</InfoRow>
              <InfoRow label="Clinic role">{formatRoleLabel(user.role)}</InfoRow>
              <InfoRow label="Account status">{user.status === "active" ? "Active" : "Deactivated"}</InfoRow>
              <InfoRow label="Joined">{formatKolkataDate(user.joined_at)}</InfoRow>
              <InfoRow label="Last sign-in">
                {user.last_login_at ? formatKolkataDate(user.last_login_at) : "Not recorded"}
              </InfoRow>
            </dl>
          </DrawerSection>

          <DrawerSection title="Role & permissions">
            <p className="text-sm leading-relaxed text-text-muted">{roleInfo.description}</p>
            <ul className="mt-3 space-y-1.5">
              {roleCaps.map((capability) => (
                <li key={capability} className="flex items-start gap-2 text-sm">
                  <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
                  {CAPABILITY_LABELS[capability]}
                </li>
              ))}
            </ul>
            {roleInfo.restrictions.length > 0 && (
              <p className="mt-3 text-[13px] leading-relaxed text-text-muted">
                {roleInfo.restrictions.join(". ")}.
              </p>
            )}
          </DrawerSection>

          {(protectionNotice || capabilities.canPromote || capabilities.canDemote || capabilities.canReactivate) && (
            <DrawerSection title="Access management">
              {protectionNotice && (
                <p className="mb-3 rounded-lg border border-warning/50 bg-warning-soft px-3 py-2 text-sm leading-relaxed text-warning-text">
                  {protectionNotice}
                </p>
              )}
              <div className="flex flex-col gap-2">
                {capabilities.canPromote && (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Promote to Admin</p>
                      <p className="text-[13px] text-text-muted">
                        Grants staff administration within the limits of the Admin role.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={() => onAction({ type: "promote_to_admin", user })}
                    >
                      <ArrowUp aria-hidden="true" /> Promote
                    </Button>
                  </div>
                )}
                {capabilities.canDemote && (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Demote to Staff</p>
                      <p className="text-[13px] text-text-muted">
                        Removes administrative permissions; standard clinic access remains.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={() => onAction({ type: "demote_to_staff", user })}
                    >
                      <ArrowDown aria-hidden="true" /> Demote
                    </Button>
                  </div>
                )}
                {capabilities.canReactivate && (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Reactivate access</p>
                      <p className="text-[13px] text-text-muted">
                        Restores {formatRoleLabel(user.role)} access at the role recorded for this account.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={() => onAction({ type: "reactivate", user })}
                    >
                      <UserCheck aria-hidden="true" /> Reactivate
                    </Button>
                  </div>
                )}
              </div>
            </DrawerSection>
          )}

          <DrawerSection title="Account security">
            <p className="text-sm leading-relaxed text-text-muted">
              Passwords and passkeys are managed by the member themselves in{" "}
              <strong className="text-text">Profile → Security &amp; sign-in</strong>. Administrators
              cannot view or set another person&apos;s credentials, and there is currently no
              administrator session-revocation action — deactivating access (below) blocks new
              sign-ins.
            </p>
          </DrawerSection>

          {showDangerZone && !protectionNotice && (
            <section
              aria-label="Danger zone"
              className="mx-5 mb-5 rounded-xl border border-danger/40 bg-danger-soft/50 px-4 py-4 dark:bg-danger-soft/30"
            >
              <h3 className="flex items-center gap-2 text-sm font-semibold text-danger-text">
                <TriangleAlert aria-hidden="true" className="size-4" />
                Danger zone
              </h3>
              {capabilities.canDeactivate ? (
                <>
                  <p className="mt-2 text-sm leading-relaxed text-text-muted">
                    Deactivating <strong className="text-text">{user.full_name}</strong> removes
                    their clinic access. Patient records, visits and history remain intact and
                    attributable, and access can be reactivated later.
                  </p>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    className="mt-3"
                    onClick={() => onAction({ type: "deactivate", user })}
                  >
                    <UserMinus aria-hidden="true" /> Deactivate access
                  </Button>
                </>
              ) : (
                <p className="mt-2 text-sm leading-relaxed text-text-muted">
                  This account is deactivated. Reactivate access from Access management above when
                  appropriate.
                </p>
              )}
            </section>
          )}
        </div>
      </aside>
    </div>
  )
}
