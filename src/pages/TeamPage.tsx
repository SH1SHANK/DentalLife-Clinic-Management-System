import * as React from "react"
import {
  CheckCircle2,
  Clock3,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserMinus,
  Users,
  XCircle,
} from "lucide-react"
import { toast } from "sonner"
import { DashboardConfirmDialog } from "@/components/block/dashboard-shell"
import { useShellHeader } from "@/components/layout/ShellLayout"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { supabase } from "@/lib/supabase"

interface AccessRequestRow {
  id: string
  full_name: string
  email: string
  designation: string | null
  status: "pending" | "approved" | "rejected"
  requested_at: string
  reviewed_at: string | null
  rejection_reason: string | null
}

interface StaffMemberRow {
  id: string
  user_id: string
  full_name: string
  email: string
  designation: string | null
  role: "admin" | "staff"
  status: "active" | "deactivated"
  joined_at: string
  deactivated_at: string | null
}

type PendingAction =
  | { type: "approve"; request: AccessRequestRow }
  | { type: "reject"; request: AccessRequestRow }
  | { type: "deactivate"; member: StaffMemberRow }
  | { type: "reactivate"; member: StaffMemberRow }

function formatKolkataDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value))
}

export function TeamPage() {
  const [requests, setRequests] = React.useState<AccessRequestRow[]>([])
  const [members, setMembers] = React.useState<StaffMemberRow[]>([])
  const [loading, setLoading] = React.useState(true)
  const [pageError, setPageError] = React.useState<string | null>(null)
  const [confirmAction, setConfirmAction] = React.useState<PendingAction | null>(
    null
  )
  const [submitting, setSubmitting] = React.useState(false)

  const headerConfig = React.useMemo(() => ({ title: "Team & Access" }), [])
  useShellHeader(headerConfig)

  const loadData = React.useCallback(async () => {
    if (!supabase) {
      setPageError("Supabase is not configured.")
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const [reqRes, staffRes] = await Promise.all([
        supabase.functions.invoke("list-access-requests", { method: "GET" }),
        supabase.functions.invoke("manage-staff", { method: "GET" }),
      ])
      if (reqRes.error || staffRes.error) {
        setPageError("Could not load team and access request data.")
      } else {
        setRequests(
          ((reqRes.data as { requests?: AccessRequestRow[] } | null)
            ?.requests ?? []) as AccessRequestRow[]
        )
        setMembers(
          ((staffRes.data as { members?: StaffMemberRow[] } | null)?.members ??
            []) as StaffMemberRow[]
        )
        setPageError(null)
      }
    } catch {
      setPageError("Could not load team and access request data.")
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    const timer = window.setTimeout(() => void loadData(), 0)
    return () => window.clearTimeout(timer)
  }, [loadData])

  const executeAction = async () => {
    if (!supabase || !confirmAction || submitting) return
    setSubmitting(true)
    try {
      if (confirmAction.type === "approve") {
        const { error } = await supabase.functions.invoke(
          "approve-access-request",
          { body: { request_id: confirmAction.request.id } }
        )
        if (error) throw error
        toast.success(
          `Approved ${confirmAction.request.full_name} and provisioned staff access.`
        )
      } else if (confirmAction.type === "reject") {
        const { error } = await supabase.functions.invoke(
          "reject-access-request",
          { body: { request_id: confirmAction.request.id } }
        )
        if (error) throw error
        toast.success(`Rejected access request for ${confirmAction.request.full_name}.`)
      } else if (
        confirmAction.type === "deactivate" ||
        confirmAction.type === "reactivate"
      ) {
        const { error } = await supabase.functions.invoke("manage-staff", {
          body: {
            action: confirmAction.type,
            member_id: confirmAction.member.id,
          },
        })
        if (error) throw error
        toast.success(
          confirmAction.type === "deactivate"
            ? `Deactivated ${confirmAction.member.full_name}.`
            : `Reactivated ${confirmAction.member.full_name}.`
        )
      }
      setConfirmAction(null)
      await loadData()
    } catch {
      toast.error("Action failed. Please try again.")
    } finally {
      setSubmitting(false)
    }
  }

  const pendingRequests = requests.filter((r) => r.status === "pending")
  const reviewedRequests = requests.filter((r) => r.status !== "pending")
  const approvedStaffCount = members.filter(
    (m) => m.role === "staff" && m.status === "active"
  ).length

  const dialogCopy = (() => {
    if (!confirmAction) return null
    switch (confirmAction.type) {
      case "approve":
        return {
          title: "Approve access request?",
          description: `This will invite ${confirmAction.request.full_name} (${confirmAction.request.email}) as a staff member with clinic receptionist access.`,
          confirmLabel: "Approve & Invite",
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
          title: "Deactivate staff account?",
          description: `${confirmAction.member.full_name} will immediately lose access to DentalLife records and appointments.`,
          confirmLabel: "Deactivate",
          destructive: true,
        }
      case "reactivate":
        return {
          title: "Reactivate staff account?",
          description: `${confirmAction.member.full_name} will regain staff access to DentalLife.`,
          confirmLabel: "Reactivate",
          destructive: false,
        }
    }
  })()

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-3 sm:p-5">
      {pageError && (
        <Alert variant="destructive">
          <AlertDescription>{pageError}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <Clock3 aria-hidden="true" className="size-4" />
              Pending requests
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {loading ? "—" : pendingRequests.length}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <Users aria-hidden="true" className="size-4" />
              Approved active staff
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {loading ? "—" : approvedStaffCount}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div>
            <CardTitle>Pending Access Requests</CardTitle>
            <CardDescription className="mt-1">
              Review staff access requests before granting clinic access.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => void loadData()}
          >
            <RefreshCw aria-hidden="true" />
            Refresh
          </Button>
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

                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() =>
                        setConfirmAction({ type: "approve", request: req })
                      }
                    >
                      <UserCheck aria-hidden="true" />
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setConfirmAction({ type: "reject", request: req })
                      }
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {!loading && reviewedRequests.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Reviewed Requests</CardTitle>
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

      <Card>
        <CardHeader>
          <CardTitle>Staff Directory</CardTitle>
          <CardDescription>
            Manage active and deactivated clinic accounts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
              <Spinner aria-hidden="true" />
              Loading staff directory…
            </div>
          ) : (
            <div className="divide-y divide-border">
              {members.map((member) => (
                <div
                  key={member.id}
                  className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">
                        {member.full_name}
                      </span>
                      <Badge
                        variant={
                          member.role === "admin" ? "default" : "secondary"
                        }
                      >
                        {member.role === "admin" && (
                          <ShieldCheck aria-hidden="true" />
                        )}
                        {member.role === "admin" ? "Main Admin" : "Staff"}
                      </Badge>
                      <Badge
                        variant={
                          member.status === "active"
                            ? "success"
                            : "destructive"
                        }
                      >
                        {member.status === "active"
                          ? "Active"
                          : "Deactivated"}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {member.email}
                      {member.designation ? ` · ${member.designation}` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Joined {formatKolkataDate(member.joined_at)}
                    </p>
                  </div>

                  {member.role === "staff" && (
                    <div className="flex shrink-0 items-center gap-2">
                      {member.status === "active" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setConfirmAction({ type: "deactivate", member })
                          }
                        >
                          <UserMinus aria-hidden="true" />
                          Deactivate
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setConfirmAction({ type: "reactivate", member })
                          }
                        >
                          <UserCheck aria-hidden="true" />
                          Reactivate
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {dialogCopy && (
        <DashboardConfirmDialog
          open={Boolean(confirmAction)}
          onOpenChange={(open) => {
            if (!open && !submitting) setConfirmAction(null)
          }}
          title={dialogCopy.title}
          description={dialogCopy.description}
          confirmLabel={submitting ? "Working..." : dialogCopy.confirmLabel}
          tone={dialogCopy.destructive ? "danger" : "default"}
          onConfirm={() => void executeAction()}
        />
      )}
    </div>
  )
}
