import { CheckCircle2, Clock3, UserCheck, XCircle } from "lucide-react"
import { formatKolkataDateTime as formatKolkataDate } from "@/shared/lib/date"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { PageHeader } from "@/shared/ui/composites"
import type { AccessRequestRecord } from "../api/team.ts"
import type { PendingAction } from "../model/useTeamManagement"

export function AccessRequests({ pendingRequests, reviewedRequests, loading, canManage, onAction }: {
  pendingRequests: AccessRequestRecord[]
  reviewedRequests: AccessRequestRecord[]
  loading: boolean
  canManage: boolean
  onAction: (action: PendingAction) => void
}) {
  return (
    <>
      <section aria-label="Pending access requests" className="px-4 py-6 sm:px-6">
        <PageHeader
          title="Pending access requests"
          description="Review staff access requests before granting clinic access."
        />
        <div className="mt-4">
          {loading ? (
            <div className="flex items-center gap-2 py-4 text-sm text-gray-500">
              <Spinner aria-hidden="true" />
              Loading access requests…
            </div>
          ) : pendingRequests.length === 0 ? (
            <p className="py-2 text-sm text-gray-500">
              No pending access requests.
            </p>
          ) : (
            <div className="divide-y divide-gray-200 border-t border-gray-200">
              {pendingRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-gray-900">
                        {req.full_name}
                      </span>
                      <Badge variant="secondary">
                        <Clock3 aria-hidden="true" />
                        Pending
                      </Badge>
                    </div>
                    <p className="truncate text-sm text-gray-500">
                      {req.email}
                      {req.designation ? ` · ${req.designation}` : ""}
                    </p>
                    <p className="text-xs text-gray-500">
                      Requested {formatKolkataDate(req.requested_at)}
                    </p>
                  </div>

                  {canManage && (
                    <div className="flex shrink-0 items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() =>
                        onAction({ type: "approve", request: req })
                      }
                    >
                      <UserCheck aria-hidden="true" />
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        onAction({ type: "reject", request: req })
                      }
                    >
                      Reject
                    </Button>
                  </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {!loading && reviewedRequests.length > 0 && (
        <section aria-label="Reviewed requests" className="px-4 py-6 sm:px-6">
          <PageHeader
            title="Reviewed requests"
            description="Recently approved and declined access requests."
          />
          <div className="mt-4 divide-y divide-gray-200 border-t border-gray-200">
            {reviewedRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-gray-900">
                      {req.full_name}
                    </span>
                    <Badge
                      variant={
                        req.status === "approved" ? "success" : "destructive"
                      }
                    >
                      {req.status === "approved" ? (
                        <CheckCircle2 aria-hidden="true" />
                      ) : (
                        <XCircle aria-hidden="true" />
                      )}
                      {req.status === "approved" ? "Approved" : "Rejected"}
                    </Badge>
                  </div>
                  <p className="truncate text-sm text-gray-500">
                    {req.email}
                    {req.designation ? ` · ${req.designation}` : ""}
                  </p>
                </div>
                <p className="text-xs tabular-nums text-gray-500">
                  {req.reviewed_at
                    ? `Reviewed ${formatKolkataDate(req.reviewed_at)}`
                    : `Requested ${formatKolkataDate(req.requested_at)}`}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  )
}
