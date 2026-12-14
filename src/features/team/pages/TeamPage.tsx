import * as React from "react"
import { Clock3, ShieldCheck, UserMinus, Users, UserPlus } from "lucide-react"
import { useSearchParams } from "react-router"
import { useAuth } from "@/features/auth"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Button } from "@/shared/ui/primitives/button"
import { cn } from "@/shared/lib/utils"
import { AccessRequests } from "../components/AccessRequests"
import { InviteStaffDialog } from "../components/InviteStaffDialog"
import { MemberDrawer } from "../components/MemberDrawer"
import { RolesPermissionsDialog } from "../components/RolesPermissions"
import { TeamActionConfirmation } from "../components/TeamActionConfirmation"
import { TeamDirectory } from "../components/TeamDirectory"
import { useTeamManagement } from "../model/useTeamManagement"
import type { UserDirectoryRecord } from "../api/team.ts"

type StatusFilter = "all" | "active" | "deactivated"

/**
 * Unified team administration workspace (consolidation pass): compact
 * overview strip, conditional pending queue, dominant directory, and
 * reference material on demand. No page-level tabs.
 */
export function TeamPage() {
  const auth = useAuth()
  const [inviteOpen, setInviteOpen] = React.useState(false)
  const [rolesOpen, setRolesOpen] = React.useState(false)
  const [selectedUserId, setSelectedUserId] = React.useState<string | null>(null)
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all")
  const team = useTeamManagement(auth)
  const canManage = auth.can("team.manage")

  const [searchParams, setSearchParams] = useSearchParams()
  // Backward-compatible deep links from the previous tabbed layout.
  React.useEffect(() => {
    if (searchParams.get("invite") === "1" && canManage) {
      setInviteOpen(true)
      setSearchParams({}, { replace: true })
    }
    const legacyTab = searchParams.get("tab")
    if (legacyTab === "roles") {
      setRolesOpen(true)
      setSearchParams({}, { replace: true })
      return
    }
    if (legacyTab === "requests") {
      const timer = window.setTimeout(() => {
        document.getElementById("pending-access-requests")?.scrollIntoView({ behavior: "smooth", block: "start" })
      }, 400)
      setSearchParams({}, { replace: true })
      return () => window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const headerConfig = React.useMemo(
    () => ({
      title: "Team & Access",
      headerActions: canManage ? (
        <>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 shrink-0 text-text-muted sm:hidden"
            aria-label="Roles and permissions"
            title="Roles and permissions"
            onClick={() => setRolesOpen(true)}
          >
            <ShieldCheck aria-hidden="true" />
          </Button>
          <Button type="button" variant="primary" size="sm" className="h-9" onClick={() => setInviteOpen(true)}>
          <UserPlus aria-hidden="true" />
          <span className="hidden min-[420px]:inline">Invite staff</span>
          <span className="min-[420px]:hidden">Invite</span>
          </Button>
        </>
      ) : undefined,
    }),
    [canManage],
  )
  useShellHeader(headerConfig)

  const { requests, users, loading } = team
  const pendingRequests = requests.filter((r) => r.status === "pending")
  const reviewedRequests = requests.filter((r) => r.status !== "pending")

  const activeUsers = users.filter((u) => u.status === "active").length
  const deactivatedCount = users.filter((u) => u.status === "deactivated").length
  const activeAdmins = users.filter(
    (u) => u.status === "active" && (u.role === "admin" || u.role === "super_admin"),
  ).length
  const activeStaff = users.filter((u) => u.role === "staff" && u.status === "active").length
  const activeRoleCounts = {
    super_admin: users.filter((u) => u.role === "super_admin" && u.status === "active").length,
    admin: users.filter((u) => u.role === "admin" && u.status === "active").length,
    staff: activeStaff,
  }

  const currentUserId = auth.state.status === "ready" ? auth.state.userId : undefined
  const actorRole = auth.state.status === "ready" ? auth.state.access.role : "staff"
  const selectedUser = users.find((u) => u.id === selectedUserId) ?? null

  const protectionNoticeFor = (user: UserDirectoryRecord): string | null => {
    if (user.id === currentUserId) {
      return "This is your own account. Manage it in Profile instead — administrators cannot modify their own access here."
    }
    const activeSupers = users.filter((u) => u.role === "super_admin" && u.status === "active")
    if (user.role === "super_admin" && user.status === "active" && activeSupers.length === 1) {
      return "This account is the clinic's only active Super Admin. Assign another Super Admin before changing its access."
    }
    if (user.role === "super_admin" && actorRole !== "super_admin") {
      return "Super Admin accounts can only be managed by another Super Admin."
    }
    return null
  }

  const drawerCapabilities = selectedUser
    ? {
        canPromote: team.canManageMember(selectedUser, "promote_to_admin"),
        canDemote: team.canManageMember(selectedUser, "demote_to_staff"),
        canDeactivate: team.canManageMember(selectedUser, "deactivate"),
        canReactivate: team.canManageMember(selectedUser, "reactivate"),
      }
    : { canPromote: false, canDemote: false, canDeactivate: false, canReactivate: false }

  const scrollToPending = () => {
    document.getElementById("pending-access-requests")?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  const overviewSegments: {
    label: string
    value: number | undefined
    hint: string
    icon: React.ElementType
    iconClass: string
    selected: boolean
    onSelect?: () => void
  }[] = [
    {
      label: "Active members",
      value: loading ? undefined : activeUsers,
      hint: `${activeAdmins} admin${activeAdmins === 1 ? "" : "s"} · ${activeStaff} staff`,
      icon: Users,
      iconClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
      selected: statusFilter === "active",
      onSelect: () => setStatusFilter(statusFilter === "active" ? "all" : "active"),
    },
    {
      label: "Pending requests",
      value: loading ? undefined : pendingRequests.length,
      hint: pendingRequests.length > 0 ? "Awaiting review" : "None waiting",
      icon: Clock3,
      iconClass:
        pendingRequests.length > 0
          ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
          : "bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300",
      selected: false,
      onSelect: pendingRequests.length > 0 ? scrollToPending : undefined,
    },
    {
      label: "Deactivated",
      value: loading ? undefined : deactivatedCount,
      hint: "Access disabled",
      icon: UserMinus,
      iconClass: "bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300",
      selected: statusFilter === "deactivated",
      onSelect: () => setStatusFilter(statusFilter === "deactivated" ? "all" : "deactivated"),
    },
  ]

  return (
    <div className="density-scope flex min-w-0 flex-col px-4 pt-5 pb-10 sm:px-6 lg:px-8">
      {/* Heading with the page's single primary action */}
      <div className="flex flex-wrap items-center gap-3">
        <span
          aria-hidden="true"
          className="hidden size-10 items-center justify-center rounded-lg bg-primary-soft text-primary-hover sm:flex"
        >
          <ShieldCheck className="size-5" />
        </span>
        <div className="hidden min-w-0 flex-1 sm:block">
          <h1 className="font-heading text-[22px] leading-7 font-semibold tracking-[-0.02em]">Team &amp; Access</h1>
          <p className="text-sm text-text-muted">Manage clinic members and control access to DentalLife.</p>
        </div>
        <div className="hidden shrink-0 items-center gap-2 sm:flex">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 text-text-muted"
            onClick={() => setRolesOpen(true)}
          >
            <ShieldCheck aria-hidden="true" />
            <span className="hidden sm:inline">Roles &amp; permissions</span>
          </Button>
        </div>
      </div>

      {team.error && (
        <div className="mt-4">
          <Alert variant="destructive">
            <AlertDescription className="flex items-center justify-between gap-3">
              <span>{team.error}</span>
              <Button variant="secondary" size="sm" onClick={() => void team.refresh()}>
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      )}

      {/* Compact overview strip (segments double as filters) */}
      <div
        className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-border bg-border-subtle bg-surface shadow-elev-1 sm:flex sm:gap-0 sm:divide-x sm:divide-border-subtle sm:bg-surface"
        role="group"
        aria-label="Team overview"
      >
        {overviewSegments.map((segment) => {
          const Icon = segment.icon
          const content = (
            <>
              <span aria-hidden="true" className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg sm:size-8", segment.iconClass)}>
                <Icon className="size-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs leading-tight font-medium text-text-muted sm:truncate sm:text-[13px]">{segment.label}</span>
                <span className="flex items-baseline gap-1.5">
                  <span className="font-heading text-lg leading-5 font-semibold tabular-nums">
                    {segment.value ?? "—"}
                  </span>
                  <span className="hidden text-[11px] text-text-muted lg:inline">{segment.hint}</span>
                </span>
              </span>
            </>
          )
          const cls = cn(
            "flex min-w-0 flex-1 flex-col items-start gap-1.5 px-3 py-3 text-left transition-colors duration-[var(--motion-press)] sm:flex-row sm:items-center sm:gap-2.5 sm:px-3.5",
            "bg-surface",
            segment.selected && "bg-primary-soft/60",
          )
          return segment.onSelect ? (
            <button
              key={segment.label}
              type="button"
              onClick={segment.onSelect}
              aria-pressed={segment.selected}
              className={cn(cls, "outline-none hover:bg-hover-subtle focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")}
            >
              {content}
            </button>
          ) : (
            <div key={segment.label} className={cls} aria-label={`${segment.label}: ${segment.value ?? "—"}`}>
              {content}
            </div>
          )
        })}
      </div>

      {/* Pending queue (renders nothing when the queue is empty) */}
      <div className="mt-4 empty:mt-0">
        <AccessRequests
          pendingRequests={pendingRequests}
          reviewedRequests={reviewedRequests}
          loading={loading}
          canManage={canManage && !team.busy && !team.error}
          onAction={team.selectAction}
        />
      </div>

      {/* Directory — the dominant component */}
      <div className="mt-4">
        <TeamDirectory
          users={users}
          loading={loading}
          currentUserId={currentUserId}
          onAction={team.selectAction}
          canManage={team.canManageMember}
          onOpenMember={(user) => setSelectedUserId(user.id)}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
        />
      </div>

      <MemberDrawer
        user={selectedUser}
        isCurrentUser={selectedUser?.id === currentUserId}
        protectionNotice={selectedUser ? protectionNoticeFor(selectedUser) : null}
        capabilities={drawerCapabilities}
        onClose={() => setSelectedUserId(null)}
        onAction={team.selectAction}
      />

      <RolesPermissionsDialog open={rolesOpen} onOpenChange={setRolesOpen} activeCounts={activeRoleCounts} />

      {canManage && (
        <InviteStaffDialog
          inviteOpen={inviteOpen}
          inviting={team.busy === "invite"}
          onClose={() => setInviteOpen(false)}
          onInvite={team.invite}
        />
      )}
      {team.action && (
        <TeamActionConfirmation
          action={team.action}
          submitting={team.busy === "action"}
          onClose={team.dismissAction}
          onConfirm={() => void team.confirmAction()}
        />
      )}
    </div>
  )
}
