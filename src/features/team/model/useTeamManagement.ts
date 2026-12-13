import { useCallback, useMemo, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import type { MemberAction, UseAuthResult } from "@/features/auth"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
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
        ? { clinicId: authState.access.clinicId, userId: authState.userId, role: authState.access.role }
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

  const refresh = useCallback(async () => {
    if (!canLoad) return
    await directoryQuery.refetch()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canLoad])

  function canManageMember(target: UserDirectoryRecord, memberAction: StaffMemberAction) {
    return !busy && canManage(target, memberActions[memberAction])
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
    } catch {
      toast.error(failure)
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
          await approveAccessRequest(request.id)
          return `Approved ${request.full_name} and sent staff invitation.`
        }
        await rejectAccessRequest(request.id)
        return `Rejected access request for ${request.full_name}.`
      }, "Action failed. Please try again.")
      return
    }

    const member = members.find(({ id }) => id === action.user.id)
    if (!member || !canManageMember(member, action.type)) {
      selectAction(null)
      toast.error("This membership has changed. Review the current directory.")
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
      await createStaffMember(params)
      return `Staff invitation sent to ${params.email}.`
    }, "Could not invite staff member. Check if the email already exists.")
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
