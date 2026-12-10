import * as React from "react"
import { UserPlus } from "lucide-react"
import { hasCapability, useAuth } from "@/features/auth"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Button } from "@/shared/ui/primitives/button"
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
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 sm:p-6">
      {team.error && (
        <Alert variant="destructive">
          <AlertDescription>{team.error}</AlertDescription>
        </Alert>
      )}

      <section
        aria-label="Team at a glance"
        className="border-y border-border py-4"
      >
        <ol className="grid grid-cols-3 gap-x-6 gap-y-4">
          {[
            {
              label: "Active members",
              value: activeUsers,
              note: `${activeAdmins} admins · ${activeStaff} staff`,
            },
            {
              label: "Pending requests",
              value: pendingRequests.length,
              note: pendingRequests.length > 0 ? "Awaiting review below" : "Nothing waiting",
              warn: pendingRequests.length > 0,
            },
            {
              label: "Deactivated",
              value: deactivatedCount,
              note: `of ${totalUsers} total accounts`,
            },
          ].map((item) => (
            <li key={item.label}>
              <span className="block text-xs font-medium text-muted-foreground">
                {item.label}
              </span>
              <span
                className={`editorial-figure mt-1.5 block text-2xl ${
                  item.warn ? "text-[var(--color-warning-text)]" : ""
                }`}
              >
                {loading ? "—" : item.value}
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {item.note}
              </span>
            </li>
          ))}
        </ol>
      </section>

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
