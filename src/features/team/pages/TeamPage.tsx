import * as React from "react"
import { UserPlus } from "lucide-react"
import { hasCapability, useAuth } from "@/features/auth"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Button } from "@/shared/ui/primitives/button"
import { KpiStrip, KpiStripItem } from "@/shared/ui/composites"
import { AccessRequests } from "../components/AccessRequests"
import { InviteStaffDialog } from "../components/InviteStaffDialog"
import { TeamActionConfirmation } from "../components/TeamActionConfirmation"
import { TeamDirectory } from "../components/TeamDirectory"
import { useTeamManagement } from "../model/useTeamManagement"

export function TeamPage() {
  const auth = useAuth()
  const [inviteOpen, setInviteOpen] = React.useState(false)
  const team = useTeamManagement(auth)
  const canManage = auth.can("team.manage")

  const headerConfig = React.useMemo(
    () => ({
      title: "Team & Access",
      headerActions: canManage ? (
        <Button size="sm" onClick={() => setInviteOpen(true)}>
          <UserPlus aria-hidden="true" />
          Invite Staff
        </Button>
      ) : undefined,
    }),
    [canManage],
  )
  useShellHeader(headerConfig)

  const { requests, users, loading } = team
  const pendingRequests = requests.filter((r) => r.status === "pending")
  const reviewedRequests = requests.filter((r) => r.status !== "pending")

  const totalUsers = users.length
  const activeUsers = users.filter((u) => u.status === "active").length
  const activeAdmins = users.filter(
    (u) =>
      hasCapability(u.role, "team.manage") && u.status === "active",
  ).length
  const activeStaff = users.filter(
    (u) => u.role === "staff" && u.status === "active",
  ).length
  const deactivatedCount = users.filter(
    (u) => u.status === "deactivated",
  ).length

  return (
    <div className="flex flex-col bg-surface">
      {team.error && (
        <div className="border-b border-border px-4 py-3 sm:px-6">
          <Alert variant="destructive">
            <AlertDescription>{team.error}</AlertDescription>
          </Alert>
        </div>
      )}

      <section
        aria-label="Team at a glance"
        className="border-b border-border px-4 py-5 sm:px-6"
      >
        <KpiStrip>
          <KpiStripItem
            label="Active members"
            value={loading ? "—" : activeUsers}
            hint={`${activeAdmins} admins · ${activeStaff} staff`}
            tone="accent"
          />
          <KpiStripItem
            label="Pending requests"
            value={loading ? "—" : pendingRequests.length}
            hint={pendingRequests.length > 0 ? "Awaiting review" : "None waiting"}
            tone={pendingRequests.length > 0 ? "warn" : "default"}
          />
          <KpiStripItem
            label="Deactivated"
            value={loading ? "—" : deactivatedCount}
            hint={`of ${totalUsers} accounts`}
          />
        </KpiStrip>
      </section>

      <div className="divide-y divide-border-subtle">
        <AccessRequests
          pendingRequests={pendingRequests}
          reviewedRequests={reviewedRequests}
          loading={loading}
          canManage={canManage && !team.busy && !team.error}
          onAction={team.selectAction}
        />
        <TeamDirectory
          users={users}
          loading={loading}
          onRefresh={() => void team.refresh()}
          onAction={team.selectAction}
          canManage={team.canManageMember}
        />
      </div>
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
