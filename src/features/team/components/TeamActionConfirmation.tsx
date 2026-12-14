import * as React from "react"
import { ConfirmDialog } from "@/shared/ui/composites"
import { formatRoleLabel as roleLabel } from "@/shared/lib/clinic-role"
import { cn } from "@/shared/lib/utils"
import type { PendingAction } from "../model/useTeamManagement"
import type { ClinicInvitationRole } from "../api/invitations.ts"

function confirmationCopy(confirmAction: PendingAction, approveRole: ClinicInvitationRole) {
  switch (confirmAction.type) {
    case "approve":
      return {
        title: "Approve access request?",
        description: `${confirmAction.request.full_name} (${confirmAction.request.email}) will receive an onboarding invitation to join as ${approveRole === "admin" ? "an Administrator" : "Staff"}. Membership activates only after they verify their email and accept.`,
        confirmLabel: "Approve and invite",
        destructive: false,
      }
    case "reject":
      return {
        title: "Decline access request?",
        description: `This declines the current request from ${confirmAction.request.full_name} (${confirmAction.request.email}). It does not block future requests or affect any existing account.`,
        confirmLabel: "Decline request",
        destructive: true,
      }
    case "deactivate":
      return {
        title: "Deactivate user account?",
        description: `${confirmAction.user.full_name} will no longer be able to sign in or access DentalLife. Their patient records, visits and history remain intact and attributable, and access can be reactivated later.`,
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
        description: `${confirmAction.user.full_name} will lose administrative permissions and retain standard Staff access.`,
        confirmLabel: "Demote to Staff",
        destructive: true,
      }
  }
}

export function TeamActionConfirmation({ action, submitting, canAssignAdmin, onClose, onConfirm }: {
  action: PendingAction
  submitting: boolean
  canAssignAdmin: boolean
  onClose: () => void
  onConfirm: (approveRole?: ClinicInvitationRole) => void
}) {
  const actionKey = action.type === "approve" ? `approve:${action.request.id}` : action.type
  const [roleState, setRoleState] = React.useState<{ key: string; role: ClinicInvitationRole }>({
    key: actionKey,
    role: "staff",
  })
  // Reset the approval role whenever a different action is confirmed
  // (render-adjust pattern; no effect needed).
  if (roleState.key !== actionKey) {
    setRoleState({ key: actionKey, role: "staff" })
  }
  const approveRole = roleState.role
  const setApproveRole = (role: ClinicInvitationRole) => setRoleState({ key: actionKey, role })
  const copy = confirmationCopy(action, approveRole)
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => { if (!open) onClose() }}
      title={copy.title}
      description={copy.description}
      confirmLabel={submitting ? "Working..." : copy.confirmLabel}
      confirmDisabled={submitting}
      tone={copy.destructive ? "danger" : "default"}
      onConfirm={() => onConfirm(action.type === "approve" ? approveRole : undefined)}
    >
      {action.type === "approve" ? (
        <div>
          <p className="mb-2 text-sm font-medium text-text">Role on approval</p>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Role on approval">
            {(
              [
                { value: "staff", label: "Staff", hint: "Standard clinic access" },
                { value: "admin", label: "Administrator", hint: "Team & settings access" },
              ] as const
            ).map((option) => {
              const disabled = option.value === "admin" && !canAssignAdmin
              const selected = approveRole === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={disabled || submitting}
                  onClick={() => setApproveRole(option.value)}
                  className={cn(
                    "rounded-lg border px-3 py-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                    selected ? "border-primary bg-primary-soft" : "border-border bg-surface hover:bg-hover-subtle",
                  )}
                >
                  <span className="block text-sm font-medium text-text">{option.label}</span>
                  <span className="block text-xs text-text-muted">{option.hint}</span>
                </button>
              )
            })}
          </div>
          {!canAssignAdmin ? (
            <p className="mt-2 text-xs text-text-muted">Only a Super Admin can approve administrator access.</p>
          ) : null}
        </div>
      ) : null}
    </ConfirmDialog>
  )
}
