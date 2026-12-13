import { CheckCircle2, Clock3, UserCheck, XCircle } from "lucide-react"
import { formatKolkataDateTime as formatKolkataDate } from "@/shared/lib/date"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { Card, CardContent, CardDescription, CardHeader } from "@/shared/ui/primitives/card"
import { Spinner } from "@/shared/ui/primitives/spinner"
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
      <Card className="shadow-(--shadow-elev-2)">
        <CardHeader>
          
          <h2 className="editorial-heading">Pending access requests</h2>
          <CardDescription>
            Review staff access requests before granting clinic access.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
              <Spinner aria-hidden="true" />
              Loading access requests…
            </div>
          ) : pendingRequests.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              No pending access requests.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {pendingRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">
                        {req.full_name}
                      </span>
                      <Badge variant="secondary">
                        <Clock3 aria-hidden="true" />
                        Pending
                      </Badge>
                    </div>
                    <p className="truncate text-sm text-muted-foreground">
                      {req.email}
                      {req.designation ? ` · ${req.designation}` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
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
        </CardContent>
      </Card>

      {!loading && reviewedRequests.length > 0 && (
        <Card>
          <CardHeader>
            <p className="text-xs font-medium text-muted-foreground mb-2">History</p>
            <h2 className="editorial-heading">Reviewed requests</h2>
            <CardDescription>
              Recently approved and declined access requests.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-border">
              {reviewedRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">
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
                    <p className="truncate text-sm text-muted-foreground">
                      {req.email}
                      {req.designation ? ` · ${req.designation}` : ""}
                    </p>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {req.reviewed_at
                      ? `Reviewed ${formatKolkataDate(req.reviewed_at)}`
                      : `Requested ${formatKolkataDate(req.requested_at)}`}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

    </>
  )
}
