import * as React from "react"
import { isValidEmail } from "@/features/clinical-records"
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock3,
  Crown,
  Eye,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  XCircle,
} from "lucide-react"
import { toast } from "sonner"
import { ConfirmDialog } from "@/shared/ui/composites"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/shared/ui/primitives/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { Field, FieldGroup, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select"
import { Spinner } from "@/shared/ui/primitives/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/ui/primitives/table"
import {
  approveAccessRequest,
  createStaffMember,
  formatKolkataDateTime as formatKolkataDate,
  formatRoleLabel as roleLabel,
  loadTeamDirectory,
  manageStaffMember,
  rejectAccessRequest,
  type AccessRequestRecord as AccessRequestRow,
  type ClinicRole,
  type UserDirectoryRecord as UserDirectoryRow,
} from "@/features/auth"
import { isSupabaseConfigured } from "@/infrastructure/supabase/client"

type PendingAction =
  | { type: "approve"; request: AccessRequestRow }
  | { type: "reject"; request: AccessRequestRow }
  | { type: "deactivate"; user: UserDirectoryRow }
  | { type: "reactivate"; user: UserDirectoryRow }
  | { type: "promote_to_admin"; user: UserDirectoryRow }
  | { type: "demote_to_staff"; user: UserDirectoryRow }

export function TeamPage({
  currentUserRole = "admin",
}: {
  currentUserRole?: ClinicRole
}) {
  const [requests, setRequests] = React.useState<AccessRequestRow[]>([])
  const [users, setUsers] = React.useState<UserDirectoryRow[]>([])
  const [loading, setLoading] = React.useState(true)
  const [pageError, setPageError] = React.useState<string | null>(null)
  const [confirmAction, setConfirmAction] =
    React.useState<PendingAction | null>(null)
  const [submitting, setSubmitting] = React.useState(false)

  const [search, setSearch] = React.useState("")
  const [roleFilter, setRoleFilter] = React.useState<"all" | ClinicRole>("all")
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | "active" | "deactivated"
  >("all")

  const [selectedUser, setSelectedUser] =
    React.useState<UserDirectoryRow | null>(null)

  const [inviteOpen, setInviteOpen] = React.useState(false)
  const [inviteName, setInviteName] = React.useState("")
  const [inviteEmail, setInviteEmail] = React.useState("")
  const [inviteDesignation, setInviteDesignation] = React.useState("")
  const [inviting, setInviting] = React.useState(false)

  const isSuperAdmin = currentUserRole === "super_admin"

  const headerConfig = React.useMemo(
    () => ({
      title: "Team & Access",
      headerActions: (
        <Button size="sm" onClick={() => setInviteOpen(true)}>
          <UserPlus aria-hidden="true" />
          Invite Staff
        </Button>
      ),
    }),
    [],
  )
  useShellHeader(headerConfig)

  const loadData = React.useCallback(async () => {
    if (!isSupabaseConfigured) {
      setPageError("Supabase is not configured.")
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const dir = await loadTeamDirectory()
      setRequests(dir.requests)
      setUsers(dir.members)
      setPageError(null)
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
    if (!isSupabaseConfigured || !confirmAction || submitting) return
    setSubmitting(true)
    try {
      if (confirmAction.type === "approve") {
        await approveAccessRequest(confirmAction.request.id)
        toast.success(
          `Approved ${confirmAction.request.full_name} and sent staff invitation.`,
        )
      } else if (confirmAction.type === "reject") {
        await rejectAccessRequest(confirmAction.request.id)
        toast.success(
          `Rejected access request for ${confirmAction.request.full_name}.`,
        )
      } else {
        await manageStaffMember(confirmAction.type, confirmAction.user.id)
        const labels: Record<string, string> = {
          deactivate: `Deactivated ${confirmAction.user.full_name}.`,
          reactivate: `Reactivated ${confirmAction.user.full_name}.`,
          promote_to_admin: `Promoted ${confirmAction.user.full_name} to Admin.`,
          demote_to_staff: `Demoted ${confirmAction.user.full_name} to Staff.`,
        }
        toast.success(labels[confirmAction.type])
      }
      setConfirmAction(null)
      await loadData()
    } catch {
      toast.error("Action failed. Please try again.")
    } finally {
      setSubmitting(false)
    }
  }

  const handleInviteStaff = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isSupabaseConfigured || inviting) return
    const name = inviteName.trim()
    const email = inviteEmail.trim().toLowerCase()
    if (name.length < 2) {
      toast.error("Enter the staff member's full name.")
      return
    }
    if (!isValidEmail(email)) {
      toast.error("Enter a valid email address.")
      return
    }
    setInviting(true)
    try {
      await createStaffMember({
        fullName: name,
        email,
        designation: inviteDesignation,
      })
      toast.success(`Staff invitation sent to ${email}.`)
      setInviteOpen(false)
      setInviteName("")
      setInviteEmail("")
      setInviteDesignation("")
      await loadData()
    } catch {
      toast.error(
        "Could not invite staff member. Check if the email already exists.",
      )
    } finally {
      setInviting(false)
    }
  }

  const pendingRequests = requests.filter((r) => r.status === "pending")
  const reviewedRequests = requests.filter((r) => r.status !== "pending")

  const totalUsers = users.length
  const activeUsers = users.filter((u) => u.status === "active").length
  const activeAdmins = users.filter(
    (u) =>
      (u.role === "admin" || u.role === "super_admin") && u.status === "active",
  ).length
  const activeStaff = users.filter(
    (u) => u.role === "staff" && u.status === "active",
  ).length
  const deactivatedCount = users.filter(
    (u) => u.status === "deactivated",
  ).length

  const filteredUsers = users.filter((u) => {
    if (roleFilter !== "all" && u.role !== roleFilter) return false
    if (statusFilter !== "all" && u.status !== statusFilter) return false
    const q = search.trim().toLowerCase()
    if (
      q &&
      !u.full_name.toLowerCase().includes(q) &&
      !u.email.toLowerCase().includes(q)
    ) {
      return false
    }
    return true
  })

  const dialogCopy = (() => {
    if (!confirmAction) return null
    switch (confirmAction.type) {
      case "approve":
        return {
          title: "Approve access request?",
          description: `This will invite ${confirmAction.request.full_name} (${confirmAction.request.email}) as a Staff member with clinic receptionist access.`,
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
          title: "Deactivate user account?",
          description: `${confirmAction.user.full_name} will immediately lose access to DentalLife records, appointments, and Edge Functions.`,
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
  })()

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 sm:p-6">
      <p className="editorial-kicker">Team · Access</p>
      {pageError && (
        <Alert variant="destructive">
          <AlertDescription>{pageError}</AlertDescription>
        </Alert>
      )}

      <section
        aria-label="Team at a glance"
        className="border-y border-border py-4"
      >
        <ol className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Total users", value: totalUsers },
            { label: "Active users", value: activeUsers },
            { label: "Active admins", value: activeAdmins },
            { label: "Active staff", value: activeStaff },
            { label: "Pending requests", value: pendingRequests.length },
            { label: "Deactivated", value: deactivatedCount },
          ].map((item) => (
            <li key={item.label}>
              <span className="editorial-kicker block">{item.label}</span>
              <span className="editorial-figure mt-1.5 block text-2xl">
                {loading ? "—" : item.value}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="editorial-kicker mb-2">Directory</p>
            <h2 className="editorial-heading">User directory</h2>
            <CardDescription className="mt-1">
              View clinic users, roles, and account statuses.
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
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                placeholder="Search by name or email…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select
              value={roleFilter}
              onValueChange={(v) => setRoleFilter(v as "all" | ClinicRole)}
            >
              <SelectTrigger className="w-full sm:w-40">
                <SelectValue placeholder="All roles" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All roles</SelectItem>
                <SelectItem value="super_admin">Super Admin</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
                <SelectItem value="staff">Staff</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={statusFilter}
              onValueChange={(v) =>
                setStatusFilter(v as "all" | "active" | "deactivated")
              }
            >
              <SelectTrigger className="w-full sm:w-40">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="deactivated">Deactivated</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {loading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Spinner aria-hidden="true" />
              Loading users…
            </div>
          ) : filteredUsers.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">
              No users match the current filters.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Designation</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Joined</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredUsers.map((u) => {
                    const canManageStatus =
                      u.role !== "super_admin" &&
                      (u.role === "staff" || isSuperAdmin)
                    return (
                      <TableRow key={u.id}>
                        <TableCell className="font-medium">
                          {u.full_name}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {u.email}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              u.role === "super_admin" || u.role === "admin"
                                ? "default"
                                : "secondary"
                            }
                          >
                            {u.role === "super_admin" && (
                              <Crown aria-hidden="true" />
                            )}
                            {u.role === "admin" && (
                              <ShieldCheck aria-hidden="true" />
                            )}
                            {roleLabel(u.role)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {u.designation || "—"}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              u.status === "active" ? "success" : "destructive"
                            }
                          >
                            {u.status === "active" ? "Active" : "Deactivated"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatKolkataDate(u.created_at)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setSelectedUser(u)}
                              title="View profile"
                            >
                              <Eye aria-hidden="true" />
                              View
                            </Button>
                            {isSuperAdmin && u.role === "staff" && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setConfirmAction({
                                    type: "promote_to_admin",
                                    user: u,
                                  })
                                }
                              >
                                <ArrowUp aria-hidden="true" />
                                Promote
                              </Button>
                            )}
                            {isSuperAdmin && u.role === "admin" && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setConfirmAction({
                                    type: "demote_to_staff",
                                    user: u,
                                  })
                                }
                              >
                                <ArrowDown aria-hidden="true" />
                                Demote
                              </Button>
                            )}
                            {canManageStatus &&
                              (u.status === "active" ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    setConfirmAction({
                                      type: "deactivate",
                                      user: u,
                                    })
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
                                    setConfirmAction({
                                      type: "reactivate",
                                      user: u,
                                    })
                                  }
                                >
                                  <UserCheck aria-hidden="true" />
                                  Reactivate
                                </Button>
                              ))}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <p className="editorial-kicker mb-2">Queue</p>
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
            <p className="editorial-kicker mb-2">History</p>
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

      {/* Invite Staff Dialog */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite Staff Member</DialogTitle>
            <DialogDescription>
              Send an account setup invitation with the Staff role.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleInviteStaff}>
            <FieldGroup className="gap-4 py-2">
              <Field>
                <FieldLabel htmlFor="inv-name">Full name</FieldLabel>
                <Input
                  id="inv-name"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Priya Sharma"
                  disabled={inviting}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="inv-email">Email</FieldLabel>
                <Input
                  id="inv-email"
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="staff@clinic.example"
                  disabled={inviting}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="inv-desig">
                  Designation (optional)
                </FieldLabel>
                <Input
                  id="inv-desig"
                  value={inviteDesignation}
                  onChange={(e) => setInviteDesignation(e.target.value)}
                  placeholder="Receptionist"
                  disabled={inviting}
                />
              </Field>
            </FieldGroup>
            <DialogFooter className="pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setInviteOpen(false)}
                disabled={inviting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={inviting}>
                {inviting ? "Sending…" : "Send invitation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* User Details Dialog */}
      <Dialog
        open={Boolean(selectedUser)}
        onOpenChange={(open) => {
          if (!open) setSelectedUser(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{selectedUser?.full_name}</DialogTitle>
            <DialogDescription>{selectedUser?.email}</DialogDescription>
          </DialogHeader>
          {selectedUser && (
            <dl className="grid grid-cols-[120px_1fr] gap-y-3 text-sm">
              <dt className="text-muted-foreground">Role</dt>
              <dd className="font-medium">{roleLabel(selectedUser.role)}</dd>
              <dt className="text-muted-foreground">Status</dt>
              <dd className="font-medium capitalize">{selectedUser.status}</dd>
              <dt className="text-muted-foreground">Phone</dt>
              <dd>{selectedUser.phone || "—"}</dd>
              <dt className="text-muted-foreground">Designation</dt>
              <dd>{selectedUser.designation || "—"}</dd>
              <dt className="text-muted-foreground">Joined</dt>
              <dd>{formatKolkataDate(selectedUser.created_at)}</dd>
              <dt className="text-muted-foreground">Last login</dt>
              <dd>{formatKolkataDate(selectedUser.last_login_at)}</dd>
            </dl>
          )}
        </DialogContent>
      </Dialog>

      {dialogCopy && (
        <ConfirmDialog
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
