import { useMemo, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import type { MemberAction, UseAuthResult } from "@/features/auth"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { classifyError } from "@/shared/lib/errors"
import { trackCriticalOperation } from "@/shared/lib/critical-operations"
import {
  loadTeamDirectory,
  manageStaffMember,
  rejectAccessRequest,
  type AccessRequestRecord,
  type StaffMemberAction,
  type UserDirectoryRecord,
} from "../api/team.ts"
import {
  createInvitation,
  loadAdminActivity,
  loadInvitations,
  recordInvitationShared,
  regenerateInvitation,
  revokeInvitation,
  sendInvitationEmail,
  type AdminActivityRecord,
  type ClinicInvitation,
  type ClinicInvitationRole,
  type CreateInvitationParams,
  type InvitationResult,
} from "../api/invitations.ts"
import { teamKeys, teamPolicy } from "../api/query-keys.ts"

export interface ShareInvitationState {
  result: InvitationResult
  recipientName: string
}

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
  const [shareInvitation, setShareInvitation] = useState<ShareInvitationState | null>(null)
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

  const invitationsQuery = useQuery({
    queryKey: teamKeys.invitations(identity),
    queryFn: loadInvitations,
    enabled: canLoad && authState.status === "ready",
    ...teamPolicy,
  })

  const activityQuery = useQuery({
    queryKey: teamKeys.activity(identity),
    queryFn: () => loadAdminActivity(100),
    enabled: canLoad && authState.status === "ready",
    ...teamPolicy,
  })

  async function refresh() {
    if (!canLoad) return
    await Promise.all([
      directoryQuery.refetch(),
      invitationsQuery.refetch(),
      activityQuery.refetch(),
    ])
  }

  async function refreshInvitations() {
    await invitationsQuery.refetch()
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

  async function confirmAction(approveRole: ClinicInvitationRole = "staff") {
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
          const result = await createInvitation({
            email: request.email,
            recipientName: request.full_name,
            designation: request.designation ?? undefined,
            role: approveRole,
            accessRequestId: request.id,
          })
          setShareInvitation({ result, recipientName: request.full_name })
          return result.delivery === "sent"
            ? `Approved ${request.full_name} — onboarding invitation emailed.`
            : `Approved ${request.full_name} — share the onboarding invitation link to finish setup.`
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

  async function invite(params: CreateInvitationParams): Promise<InvitationResult | null> {
    if (mutation.current || !can("team.manage")) return null
    mutation.current = true
    setBusy("invite")
    try {
      const result = await trackCriticalOperation("admin-operation", () => createInvitation(params))
      if (result.delivery === "sent") {
        toast.success(`Invitation emailed to ${params.email}.`)
      } else if (result.delivery === "failed") {
        toast.warning(`Invitation created for ${params.email}, but the email could not be sent. Share the link manually.`)
      } else {
        toast.success(`Invitation created — share the link with ${params.email}.`)
      }
      await refreshInvitations()
      return result
    } catch (error) {
      const { kind: reason, message } = classifyError(error)
      toast.error(reason === "conflict" || reason === "unexpected" ? "Could not create the invitation. Check the account status, then retry with the same email." : message)
      return null
    } finally {
      mutation.current = false
      setBusy(null)
    }
  }

  async function regenerate(id: string): Promise<InvitationResult | null> {
    if (mutation.current || !can("team.manage")) return null
    mutation.current = true
    setBusy("action")
    try {
      const result = await trackCriticalOperation("admin-operation", () => regenerateInvitation(id))
      await refreshInvitations()
      return result
    } catch (error) {
      const { kind: reason, message } = classifyError(error)
      toast.error(reason === "conflict" || reason === "unexpected" ? "Could not generate a replacement link. Review the invitation status, then retry." : message)
      return null
    } finally {
      mutation.current = false
      setBusy(null)
    }
  }

  async function revoke(id: string): Promise<boolean> {
    if (mutation.current || !can("team.manage")) return false
    mutation.current = true
    setBusy("action")
    try {
      await trackCriticalOperation("admin-operation", () => revokeInvitation(id))
      toast.success("Invitation revoked.")
      await refreshInvitations()
      return true
    } catch (error) {
      const { kind: reason, message } = classifyError(error)
      toast.error(reason === "conflict" || reason === "unexpected" ? "Could not revoke this invitation. Refresh and try again." : message)
      return false
    } finally {
      mutation.current = false
      setBusy(null)
    }
  }

  async function sendEmail(id: string, token: string): Promise<InvitationResult | null> {
    try {
      return await sendInvitationEmail(id, token)
    } catch {
      return null
    }
  }

  async function recordShared(id: string) {
    await recordInvitationShared(id)
    await refreshInvitations()
  }

  return {
    action,
    selectAction,
    confirmAction,
    dismissAction: () => { if (!mutation.current) selectAction(null) },
    invite,
    regenerate,
    revoke,
    sendEmail,
    recordShared,
    shareInvitation,
    setShareInvitation,
    invitations: (invitationsQuery.data ?? []) as ClinicInvitation[],
    invitationsLoading: invitationsQuery.isPending,
    invitationsError: invitationsQuery.isError,
    activity: (activityQuery.data ?? []) as AdminActivityRecord[],
    activityLoading: activityQuery.isPending,
    activityError: activityQuery.isError,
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
