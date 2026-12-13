import { useMemo, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import type { MemberAction, UseAuthResult } from "@/features/auth"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { classifyError } from "@/shared/lib/errors"
import { trackCriticalOperation } from "@/shared/lib/critical-operations"
import {
  approveAccessRequest,
  createStaffMember,
  loadTeamDirectory,
  manageStaffMember,
  rejectAccessRequest,
  type AccessRequestRecord,
  type StaffMemberAction,
  type UserDirectoryRecord,
} from "../api/team.ts"
import { teamKeys, teamPolicy } from "../api/query-keys.ts"

export type PendingAction =
  | { type: "approve"; request: AccessRequestRecord }
  | { type: "reject"; request: AccessRequestRecord }
  | { type: "deactivate"; user: UserDirectoryRecord }
  | { type: "reactivate"; user: UserDirectoryRecord }
  | { type: "promote_to_admin"; user: UserDirectoryRecord }
  | { type: "demote_to_staff"; user: UserDirectoryRecord }

const memberActions: Record<StaffMemberAction, MemberAction> = {
  deactivate: "deactivate",
  reactivate: "reactivate",
  promote_to_admin: "promote",
  demote_to_staff: "demote",
}

const emptyDirectory = { members: [], requests: [] }

export function useTeamManagement({ can, canManage, state: authState }: UseAuthResult) {
  const [action, selectAction] = useState<PendingAction | null>(null)
  const [busy, setBusy] = useState<"action" | "invite" | null>(null)
  const mutation = useRef(false)
  const canLoad = can("team.view")
  const identity = useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )

  const directoryQuery = useQuery({
    queryKey: teamKeys.directory(identity),
    queryFn: loadTeamDirectory,
    enabled: canLoad && authState.status === "ready",
    ...teamPolicy,
  })
  const directory =
    directoryQuery.data ?? emptyDirectory
  const { members, requests } = directory

  async function refresh() {
    if (canLoad) await directoryQuery.refetch()
  }

  function canManageMember(target: UserDirectoryRecord, memberAction: StaffMemberAction) {
    return !busy && !directoryQuery.isError && canManage(target, memberActions[memberAction])
  }

  async function mutate(kind: "action" | "invite", operation: () => Promise<string>, failure: string) {
    if (mutation.current || !can("team.manage")) return false
    mutation.current = true
    setBusy(kind)
    try {
      const message = await trackCriticalOperation("admin-operation", operation)
      toast.success(message)
      selectAction(null)
      await refresh()
      return true
    } catch (error) {
      const { kind: reason, message, code } = classifyError(error)
      if (code === "PT409" && action?.type === "reactivate") {
        toast.error("Resolve the separate sign-in restriction before reactivating this account.")
      } else if (code === "PT409" && action?.type === "promote_to_admin") {
        toast.error("Staff must be active and have a verified email before promotion.")
      } else {
        toast.error(reason === "conflict" || reason === "unexpected" ? failure : message)
      }
      await refresh()
      return false
    } finally {
      mutation.current = false
      setBusy(null)
    }
  }

  async function confirmAction() {
    if (!action || busy) return
    if ("request" in action) {
      const request = requests.find(({ id }) => id === action.request.id)
      if (!request || request.status !== "pending") {
        selectAction(null)
        toast.error("This access request has already changed. Review the current queue.")
        return
      }
      await mutate("action", async () => {
        if (action.type === "approve") {
          const { outcome } = await approveAccessRequest(request.id)
          return outcome === "invited"
            ? `Approved ${request.full_name} and requested an invitation.`
            : `Approved access for ${request.full_name}.`
        }
        await rejectAccessRequest(request.id)
        return `Rejected access request for ${request.full_name}.`
      }, "Could not confirm this request. Review its status, then retry if still pending.")
      return
    }

    const member = members.find(({ id }) => id === action.user.id)
    if (!member || !canManageMember(member, action.type)) {
      selectAction(null)
      toast.error("This account has changed. Review the current directory.")
      return
    }
    await mutate("action", async () => {
      await manageStaffMember(action.type, member.id)
      const labels = {
        deactivate: `Deactivated ${member.full_name}.`,
        reactivate: `Reactivated ${member.full_name}.`,
        promote_to_admin: `Promoted ${member.full_name} to Admin.`,
        demote_to_staff: `Demoted ${member.full_name} to Staff.`,
      }
      return labels[action.type]
    }, "Action failed. Please try again.")
  }

  function invite(params: Parameters<typeof createStaffMember>[0]) {
    return mutate("invite", async () => {
      const { outcome } = await createStaffMember(params)
      if (outcome === "existing") return `${params.email} already has staff access.`
      if (outcome === "authorized") return `Granted staff access to ${params.email}.`
      return `Invitation requested for ${params.email}.`
    }, "Could not confirm the invitation. Check the account status, then retry with the same email.")
  }

  return {
    action,
    selectAction,
    confirmAction,
    dismissAction: () => { if (!mutation.current) selectAction(null) },
    invite,
    busy,
    canManageMember,
    users: members,
    requests,
    error: directoryQuery.isError
      ? "Could not load team and access request data."
      : null,
    loading: directoryQuery.isPending,
    refresh,
  }
}
