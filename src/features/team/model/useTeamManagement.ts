import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import type { UseAuthResult } from "@/features/auth"
import {
  approveAccessRequest,
  createStaffMember,
  loadTeamDirectory,
  manageStaffMember,
  rejectAccessRequest,
  type StaffMemberAction,
  type UserDirectoryRecord,
} from "../api/team.ts"
import { memberActions, type PendingAction } from "./actions"

type DirectoryState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: Awaited<ReturnType<typeof loadTeamDirectory>> }

const emptyDirectory = { members: [], requests: [] }

export function useTeamManagement({ can, canManage }: UseAuthResult) {
  const [directory, setDirectory] = useState<DirectoryState>({ status: "loading" })
  const [action, selectAction] = useState<PendingAction | null>(null)
  const [busy, setBusy] = useState<"action" | "invite" | null>(null)
  const mutation = useRef(false)
  const generation = useRef(0)
  const lifetime = useRef<AbortController>(null)
  const { members, requests } = directory.status === "ready" ? directory.data : emptyDirectory
  const canLoad = can("team.view")

  const refresh = useCallback(async () => {
    const signal = lifetime.current?.signal
    if (!canLoad || !signal || signal.aborted) return
    const id = ++generation.current
    setDirectory({ status: "loading" })
    try {
      const data = await loadTeamDirectory()
      if (!signal.aborted && id === generation.current) setDirectory({ status: "ready", data })
    } catch {
      if (!signal.aborted && id === generation.current) {
        setDirectory({ status: "error", message: "Could not load team and access request data." })
      }
    }
  }, [canLoad])

  useEffect(() => {
    const controller = new AbortController()
    lifetime.current = controller
    const timer = window.setTimeout(() => void refresh(), 0)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [refresh])

  function canManageMember(target: UserDirectoryRecord, memberAction: StaffMemberAction) {
    return !busy && canManage(target, memberActions[memberAction])
  }

  async function mutate(kind: "action" | "invite", operation: () => Promise<string>, failure: string) {
    const signal = lifetime.current?.signal
    if (!signal || signal.aborted || mutation.current || !can("team.manage")) return false
    mutation.current = true
    setBusy(kind)
    try {
      const message = await operation()
      if (signal.aborted) return false
      toast.success(message)
      selectAction(null)
      await refresh()
      return !signal.aborted
    } catch {
      if (!signal.aborted) {
        toast.error(failure)
        await refresh()
      }
      return false
    } finally {
      mutation.current = false
      if (!signal.aborted) setBusy(null)
    }
  }

  async function confirmAction() {
    if (!action || busy || directory.status !== "ready") return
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
    error: directory.status === "error" ? directory.message : null,
    loading: directory.status === "loading",
    refresh,
  }
}
