import { formatKolkataDateTime } from "@/shared/lib/date"
import { Button } from "@/shared/ui/primitives/button"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import type { AdminActivityRecord } from "../api/invitations.ts"

const ACTION_LABELS: Record<string, string> = {
  invitation_created: "Invitation created",
  invitation_regenerated: "Invitation link regenerated",
  invitation_revoked: "Invitation revoked",
  invitation_accepted: "Invitation accepted",
  invitation_delivery_sent: "Invitation emailed",
  invitation_delivery_failed: "Invitation email failed",
  invitation_delivery_shared: "Invitation shared manually",
  access_request_approved: "Access request approved",
  access_request_rejected: "Access request declined",
  staff_provisioned: "Member activated",
  staff_reinvited: "Member re-invited",
  clinic_settings_updated: "Clinic settings updated",
  google_calendar_connected: "Google Calendar connected",
  google_calendar_disconnected: "Google Calendar disconnected",
}

function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action.replaceAll("_", " ")
}

interface AdminActivitySectionProps {
  activity: AdminActivityRecord[]
  loading: boolean
  error: boolean
  onRetry: () => void
}

/** Sanitized administrative audit feed (no clinical payloads or metadata). */
export function AdminActivitySection({ activity, loading, error, onRetry }: AdminActivitySectionProps) {
  if (error) {
    return (
      <div className="rounded-xl border border-border bg-surface px-4 py-6 text-center">
        <p className="text-sm text-text-muted">Could not load activity.</p>
        <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
          Retry
        </Button>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="space-y-2" aria-label="Loading activity">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    )
  }

  if (activity.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-surface px-4 py-8 text-center">
        <p className="text-sm font-medium text-text">No activity yet</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-text-muted">
          Invitation, membership, and settings events will appear here as administrators work.
        </p>
      </div>
    )
  }

  return (
    <ul className="divide-y divide-border-subtle rounded-xl border border-border bg-surface shadow-elev-1" aria-label="Administrative activity">
      {activity.map((entry, index) => (
        <li key={`${entry.occurred_at}-${index}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-4 py-3">
          <p className="min-w-0 text-sm text-text">
            <span className="font-medium">{actionLabel(entry.action)}</span>
            {entry.actor_name ? (
              <span className="text-text-muted"> · {entry.actor_name}</span>
            ) : null}
            {entry.actor_role ? (
              <span className="text-text-muted"> ({entry.actor_role})</span>
            ) : null}
          </p>
          <time className="shrink-0 text-xs tabular-nums text-text-muted" dateTime={entry.occurred_at}>
            {formatKolkataDateTime(entry.occurred_at)}
          </time>
        </li>
      ))}
    </ul>
  )
}
