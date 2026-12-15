import * as React from "react"
import { Clock3, ShieldCheck, UserMinus, Users, UserPlus } from "lucide-react"
import { useSearchParams } from "react-router"
import { useAuth } from "@/features/auth"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Button } from "@/shared/ui/primitives/button"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import { cn } from "@/shared/lib/utils"
import { useClinicSettings } from "@/features/settings"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/primitives/dialog"
import { AccessRequests } from "../components/AccessRequests"
import { AdminActivitySection } from "../components/AdminActivitySection"
import { InviteMemberDialog } from "../components/InviteMemberDialog"
import { InvitationsSection } from "../components/InvitationsSection"
import { ShareInvitationPanel } from "../components/ShareInvitationPanel"
import { invitationStatus } from "../api/invitations.ts"
import { MemberDrawer } from "../components/MemberDrawer"
import { RolesPermissionsDialog } from "../components/RolesPermissions"
import { TeamActionConfirmation } from "../components/TeamActionConfirmation"
import { TeamDirectory } from "../components/TeamDirectory"
import { useTeamManagement } from "../model/useTeamManagement"
import type { UserDirectoryRecord } from "../api/team.ts"
import { ContextualTip } from "@/shared/ui/composites/contextual-tip"
import { useCriticalOperationState } from "@/shared/lib/critical-operations"

type StatusFilter = "all" | "active" | "deactivated"
type TeamTab = "members" | "invitations" | "requests" | "activity"

/** Row skeleton for the requests tab while the directory has no data yet. */
function TeamRequestsSkeleton() {
  return (
    <div
      aria-busy="true"
      className="overflow-hidden rounded-xl border border-border bg-surface shadow-elev-1"
    >
      <span className="sr-only">Loading access requests…</span>
      <div aria-hidden="true" className="divide-y divide-border-subtle">
        {[0, 1, 2].map((row) => (
          /* Mirrors the pending-request row: stacked on mobile with the
              Review/Approve actions indented below, inline from sm. */
          <div key={row} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Skeleton className="size-10 shrink-0 rounded-full" />
              <div className="min-w-0 space-y-1.5">
                <Skeleton className="h-4 w-44 max-w-full" />
                <Skeleton className="h-3.5 w-56 max-w-full" />
                <Skeleton className="h-3.5 w-40 max-w-full" />
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 pl-[52px] sm:pl-0">
              <Skeleton className="h-9 w-20 shrink-0" />
              <Skeleton className="h-9 w-24 shrink-0" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Membership-management workspace (Pass II overhaul): one overview strip,
 * then Members / Invitations / Requests / Activity tabs. Invitations are
 * the primary onboarding path; access requests are the secondary entry
 * point and approvals issue invitations through the same service.
 */
export function TeamPage() {
  const auth = useAuth()
  const { settings: clinicSettings } = useClinicSettings()
  const [tab, setTab] = React.useState<TeamTab>("members")
  const [inviteOpen, setInviteOpen] = React.useState(false)
  const [rolesOpen, setRolesOpen] = React.useState(false)
  const [selectedUserId, setSelectedUserId] = React.useState<string | null>(null)
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all")
  const criticalOps = useCriticalOperationState()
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
      setTab("requests")
      setSearchParams({}, { replace: true })
      return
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
          <span className="hidden min-[420px]:inline">Invite member</span>
          <span className="min-[420px]:hidden">Invite</span>
          </Button>
        </>
      ) : undefined,
    }),
    [canManage],
  )
  useShellHeader(headerConfig)

  const { requests, users, loading } = team
  const pendingInvitations = team.invitations.filter((inv) => invitationStatus(inv) === "pending").length
  const creatorNames = React.useMemo(
    () => new Map(users.map((u) => [u.id, u.full_name])),
    [users],
  )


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
      hint: loading ? "" : `${activeAdmins} admin${activeAdmins === 1 ? "" : "s"} · ${activeStaff} staff`,
      icon: Users,
      iconClass: "bg-success-soft text-success-text",
      selected: statusFilter === "active",
      onSelect: () => { setTab("members"); setStatusFilter(statusFilter === "active" ? "all" : "active") },
    },
    {
      label: "Pending requests",
      value: loading ? undefined : pendingRequests.length,
      hint: loading ? "" : pendingRequests.length > 0 ? "Awaiting review" : "None waiting",
      icon: Clock3,
      iconClass:
        pendingRequests.length > 0
          ? "bg-warning-soft text-warning-text"
          : "bg-surface-low text-text-muted",
      selected: tab === "requests",
      onSelect: () => setTab("requests"),
    },
    {
      label: "Deactivated",
      value: loading ? undefined : deactivatedCount,
      hint: "Access disabled",
      icon: UserMinus,
      iconClass: "bg-surface-low text-text-muted",
      selected: statusFilter === "deactivated",
      onSelect: () => { setTab("members"); setStatusFilter(statusFilter === "deactivated" ? "all" : "deactivated") },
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

      {auth.can("team.view") && (
        <ContextualTip
          surface="team"
          permission="team.view"
          dismissScopeId={auth.userId ?? undefined}
          paused={
            criticalOps.localCount > 0 ||
            inviteOpen ||
            rolesOpen ||
            selectedUser !== null ||
            Boolean(team.action) ||
            Boolean(team.shareInvitation)
          }
          className="mt-4"
        />
      )}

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

      {/* Membership lifecycle tabs */}
      <div className="mt-4 flex gap-1 overflow-x-auto pb-1" role="tablist" aria-label="Team sections">
        {(
          [
            { id: "members", label: "Members", count: loading ? undefined : users.length },
            { id: "invitations", label: "Invitations", count: team.invitationsLoading ? undefined : pendingInvitations },
            { id: "requests", label: "Requests", count: loading ? undefined : pendingRequests.length },
            { id: "activity", label: "Activity", count: undefined },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11",
              tab === item.id ? "bg-primary-soft text-primary-hover" : "text-text-muted hover:bg-hover-subtle hover:text-text",
            )}
          >
            {item.label}
            {item.count !== undefined ? (
              <span className="tabular-nums text-xs opacity-80">{item.count}</span>
            ) : null}
          </button>
        ))}
      </div>

      {tab === "members" ? (
        <div className="mt-4" aria-busy={loading && users.length === 0 || undefined}>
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
      ) : null}

      {tab === "invitations" ? (
        <div className="mt-4">
          <InvitationsSection
            invitations={team.invitations}
            loading={team.invitationsLoading}
            error={team.invitationsError}
            canManage={canManage}
            isSuperAdmin={actorRole === "super_admin"}
            creatorNames={creatorNames}
            busy={Boolean(team.busy)}
            onRetry={() => void team.refresh()}
            onRegenerate={team.regenerate}
            onRevoke={team.revoke}
            onShareResult={(result, recipientName) => team.setShareInvitation({ result, recipientName })}
          />
        </div>
      ) : null}

      {tab === "requests" ? (
        <div className="mt-4">
          {loading && requests.length === 0 ? (
            <TeamRequestsSkeleton />
          ) : (
            <AccessRequests
              pendingRequests={pendingRequests}
              reviewedRequests={reviewedRequests}
              loading={loading}
              canManage={canManage && !team.busy && !team.error}
              onAction={team.selectAction}
            />
          )}
        </div>
      ) : null}

      {tab === "activity" ? (
        <div className="mt-4">
          <AdminActivitySection
            activity={team.activity}
            loading={team.activityLoading}
            error={team.activityError}
            onRetry={() => void team.refresh()}
          />
        </div>
      ) : null}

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
        <InviteMemberDialog
          inviteOpen={inviteOpen}
          inviting={team.busy === "invite"}
          canInviteAdmin={actorRole === "super_admin"}
          clinicName={clinicSettings.clinicName}
          onClose={() => setInviteOpen(false)}
          onInvite={team.invite}
          onShared={() => void team.recordShared()}
        />
      )}
      <Dialog open={Boolean(team.shareInvitation)} onOpenChange={(open) => { if (!open) team.setShareInvitation(null) }}>
        <DialogContent mobileSheet>
          <DialogHeader>
            <DialogTitle>Invitation ready</DialogTitle>
            <DialogDescription>
              Share this link so they can set up their account and activate their membership.
            </DialogDescription>
          </DialogHeader>
          {team.shareInvitation ? (
            <ShareInvitationPanel
              result={team.shareInvitation.result}
              recipientName={team.shareInvitation.recipientName}
              clinicName={clinicSettings.clinicName}
              onShared={() => void team.recordShared()}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      {team.action && (
        <TeamActionConfirmation
          action={team.action}
          submitting={team.busy === "action"}
          canAssignAdmin={actorRole === "super_admin"}
          onClose={team.dismissAction}
          onConfirm={(role) => void team.confirmAction(role)}
        />
      )}
    </div>
  )
}
