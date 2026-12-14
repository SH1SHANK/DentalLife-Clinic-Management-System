import * as React from "react"
import { RefreshCw, Send, ShieldCheck } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import { formatDateIN } from "@/shared/lib/date"
import { cn } from "@/shared/lib/utils"
import {
  invitationStatus,
  type ClinicInvitation,
  type InvitationResult,
  type InvitationStatus,
} from "../api/invitations.ts"

const STATUS_META: Record<InvitationStatus, { label: string; className: string }> = {
  pending: { label: "Pending", className: "bg-warning-soft text-warning-text" },
  accepted: { label: "Accepted", className: "bg-success-soft text-success-text" },
  expired: { label: "Expired", className: "bg-surface-low text-text-muted" },
  revoked: { label: "Revoked", className: "bg-danger-soft text-danger-text" },
}

const DELIVERY_LABEL: Record<ClinicInvitation["last_delivery_status"], string> = {
  not_attempted: "Not sent yet",
  sent: "Emailed",
  failed: "Email failed",
  shared: "Shared manually",
}

interface InvitationsSectionProps {
  invitations: ClinicInvitation[]
  loading: boolean
  error: boolean
  canManage: boolean
  isSuperAdmin: boolean
  creatorNames: Map<string, string>
  busy: boolean
  onRetry: () => void
  onRegenerate: (id: string) => Promise<InvitationResult | null>
  onRevoke: (id: string) => Promise<boolean>
  onShareResult: (result: InvitationResult, recipientName: string) => void
}

/**
 * Invitation management list (Pass II WS8): every invitation with derived
 * status and delivery state. Plaintext links exist only at creation /
 * regeneration time — for older pending invitations the recovery action
 * is generating a replacement link (same row, previous token invalidated).
 */
export function InvitationsSection({
  invitations,
  loading,
  error,
  canManage,
  isSuperAdmin,
  creatorNames,
  busy,
  onRetry,
  onRegenerate,
  onRevoke,
  onShareResult,
}: InvitationsSectionProps) {
  const [revokeCandidate, setRevokeCandidate] = React.useState<string | null>(null)

  if (error) {
    return (
      <div className="rounded-xl border border-border bg-surface px-4 py-6 text-center">
        <p className="text-sm text-text-muted">Could not load invitations.</p>
        <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
          Retry
        </Button>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="space-y-2" aria-label="Loading invitations">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    )
  }

  if (invitations.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-surface px-4 py-8 text-center">
        <p className="text-sm font-medium text-text">No invitations yet</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-text-muted">
          Invitations you create — directly or by approving an access request — will appear here
          with their status and delivery state.
        </p>
      </div>
    )
  }

  return (
    <ul className="space-y-2" aria-label="Clinic invitations">
      {invitations.map((invitation) => {
        const status = invitationStatus(invitation)
        const meta = STATUS_META[status]
        const canManageThis = canManage && (invitation.role !== "admin" || isSuperAdmin)
        const creator = creatorNames.get(invitation.created_by)
        return (
          <li
            key={invitation.id}
            className="rounded-xl border border-border bg-surface px-4 py-3 shadow-elev-1"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-text">
                  {invitation.recipient_name}
                  <span className="ml-2 font-normal text-text-muted">{invitation.email}</span>
                </p>
                <p className="mt-0.5 text-xs text-text-muted">
                  {invitation.role === "admin" ? "Administrator" : "Staff"}
                  {invitation.designation ? ` · ${invitation.designation}` : ""}
                  {" · "}
                  {status === "accepted" && invitation.accepted_at
                    ? `Accepted ${formatDateIN(invitation.accepted_at)}`
                    : status === "revoked" && invitation.revoked_at
                      ? `Revoked ${formatDateIN(invitation.revoked_at)}`
                      : `Expires ${formatDateIN(invitation.expires_at)}`}
                  {creator ? ` · Invited by ${creator}` : ""}
                </p>
                <p className="mt-0.5 text-xs text-text-muted">
                  Delivery: {DELIVERY_LABEL[invitation.last_delivery_status]}
                  {invitation.delivery_attempts > 0 ? ` (${invitation.delivery_attempts} attempt${invitation.delivery_attempts === 1 ? "" : "s"})` : ""}
                  {invitation.last_delivery_at ? ` · ${formatDateIN(invitation.last_delivery_at)}` : ""}
                </p>
              </div>
              <span className={cn("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold", meta.className)}>
                {meta.label}
              </span>
            </div>

            {canManageThis && status !== "accepted" ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {revokeCandidate === invitation.id ? (
                  <>
                    <span className="text-xs font-medium text-danger-text">Revoke this invitation?</span>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={busy}
                      onClick={async () => {
                        if (await onRevoke(invitation.id)) setRevokeCandidate(null)
                      }}
                    >
                      Revoke
                    </Button>
                    <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setRevokeCandidate(null)}>
                      Keep
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={async () => {
                        const result = await onRegenerate(invitation.id)
                        if (result) onShareResult(result, invitation.recipient_name)
                      }}
                    >
                      <RefreshCw data-icon="inline-start" aria-hidden="true" />
                      {status === "pending" ? "Generate replacement link" : "Generate new link"}
                    </Button>
                    {status === "pending" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => setRevokeCandidate(invitation.id)}
                      >
                        <ShieldCheck data-icon="inline-start" aria-hidden="true" />
                        Revoke
                      </Button>
                    ) : null}
                    {status === "pending" && invitation.last_delivery_status === "failed" ? (
                      <span className="inline-flex items-center gap-1 text-xs text-warning-text">
                        <Send aria-hidden="true" className="size-3.5" />
                        Email failed — share the new link manually
                      </span>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
