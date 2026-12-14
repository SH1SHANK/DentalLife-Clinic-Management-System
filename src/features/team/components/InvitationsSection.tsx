import * as React from "react"
import { ChevronDown, RefreshCw, ShieldCheck } from "lucide-react"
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
  const [expandedId, setExpandedId] = React.useState<string | null>(null)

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
        <p className="text-sm font-medium text-text">Room for someone new.</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-text-muted">
          Create an invitation link when you're ready to welcome another team member. Links are
          shared manually by you and expire on their own.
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
                  Created {formatDateIN(invitation.created_at)}
                  {invitation.access_request_id ? " · From access request" : ""}
                </p>
              </div>
              <span className={cn("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold", meta.className)}>
                {meta.label}
              </span>
            </div>

            <div className="mt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 px-2 text-xs text-text-muted"
                aria-expanded={expandedId === invitation.id}
                onClick={() => setExpandedId(expandedId === invitation.id ? null : invitation.id)}
              >
                <ChevronDown
                  aria-hidden="true"
                  className={cn("size-3.5 transition-transform duration-150 motion-reduce:transition-none", expandedId === invitation.id && "rotate-180")}
                />
                {expandedId === invitation.id ? "Hide details" : "View details"}
              </Button>
              {expandedId === invitation.id ? (
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg bg-surface-low/60 px-3 py-2.5 text-xs sm:grid-cols-4">
                  <div>
                    <dt className="text-text-muted">Created</dt>
                    <dd className="mt-0.5 font-medium text-text">{formatDateIN(invitation.created_at)}</dd>
                  </div>
                  <div>
                    <dt className="text-text-muted">Expires</dt>
                    <dd className="mt-0.5 font-medium text-text">{formatDateIN(invitation.expires_at)}</dd>
                  </div>
                  <div>
                    <dt className="text-text-muted">Accepted</dt>
                    <dd className="mt-0.5 font-medium text-text">{invitation.accepted_at ? formatDateIN(invitation.accepted_at) : "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-text-muted">Revoked</dt>
                    <dd className="mt-0.5 font-medium text-text">{invitation.revoked_at ? formatDateIN(invitation.revoked_at) : "—"}</dd>
                  </div>
                  {invitation.message ? (
                    <div className="col-span-2 sm:col-span-4">
                      <dt className="text-text-muted">Personal message</dt>
                      <dd className="mt-0.5 font-medium whitespace-pre-line text-text">{invitation.message}</dd>
                    </div>
                  ) : null}
                </dl>
              ) : null}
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
