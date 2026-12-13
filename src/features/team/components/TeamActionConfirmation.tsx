import { ConfirmDialog } from "@/shared/ui/composites"
import { formatRoleLabel as roleLabel } from "@/shared/lib/clinic-role"
import type { PendingAction } from "../model/useTeamManagement"

function confirmationCopy(confirmAction: PendingAction) {
  switch (confirmAction.type) {
    case "approve":
      return {
        title: "Approve access request?",
        description: `${confirmAction.request.full_name} (${confirmAction.request.email}) will receive staff access. If they need to set up an account, they will be invited by email.`,
        confirmLabel: "Approve access",
        destructive: false,
      }
    case "reject":
      return {
        title: "Reject access request?",
        description: `This will decline the request from ${confirmAction.request.full_name} (${confirmAction.request.email}).`,
        confirmLabel: "Reject Request",
        destructive: true,
      }
    case "deactivate":
      return {
        title: "Deactivate user account?",
        description: `${confirmAction.user.full_name} will no longer be able to sign in or access DentalLife records and appointments.`,
        confirmLabel: "Deactivate",
        destructive: true,
      }
    case "reactivate":
      return {
        title: "Reactivate user account?",
        description: `${confirmAction.user.full_name} will regain ${roleLabel(confirmAction.user.role)} access to DentalLife.`,
        confirmLabel: "Reactivate",
        destructive: false,
      }
    case "promote_to_admin":
      return {
        title: "Promote Staff to Admin?",
        description: `${confirmAction.user.full_name} will gain Admin permissions (managing staff, access requests, Google Calendar, and settings). They still cannot modify Super Admin or other Admins.`,
        confirmLabel: "Promote to Admin",
        destructive: false,
      }
    case "demote_to_staff":
      return {
        title: "Demote Admin to Staff?",
        description: `${confirmAction.user.full_name} will lose administrative permissions and retain standard receptionist access.`,
        confirmLabel: "Demote to Staff",
        destructive: true,
      }
  }
}

export function TeamActionConfirmation({ action, submitting, onClose, onConfirm }: {
  action: PendingAction
  submitting: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  const copy = confirmationCopy(action)
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => { if (!open) onClose() }}
      title={copy.title}
      description={copy.description}
      confirmLabel={submitting ? "Working..." : copy.confirmLabel}
      confirmDisabled={submitting}
      tone={copy.destructive ? "danger" : "default"}
      onConfirm={onConfirm}
    />
  )
}
