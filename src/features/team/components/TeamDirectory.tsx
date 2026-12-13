import * as React from "react"
import { ArrowDown, ArrowUp, Crown, Eye, RefreshCw, Search, ShieldCheck, UserCheck, UserMinus } from "lucide-react"
import { formatKolkataDateTime as formatKolkataDate } from "@/shared/lib/date"
import { formatRoleLabel as roleLabel } from "@/shared/lib/clinic-role"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { Card, CardContent, CardDescription, CardHeader } from "@/shared/ui/primitives/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/primitives/dialog"
import { Input } from "@/shared/ui/primitives/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/primitives/select"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/primitives/table"
import type { ClinicRole } from "@/features/auth"
import type { StaffMemberAction, UserDirectoryRecord as UserDirectoryRow } from "../api/team.ts"
import type { PendingAction } from "../model/useTeamManagement"

export function TeamDirectory({ users, loading, onRefresh, onAction, canManage }: {
  users: UserDirectoryRow[]
  loading: boolean
  onRefresh: () => void
  onAction: (action: PendingAction) => void
  canManage: (target: UserDirectoryRow, action: StaffMemberAction) => boolean
}) {
  const [search, setSearch] = React.useState("")
  const [roleFilter, setRoleFilter] = React.useState<"all" | ClinicRole>("all")
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | "active" | "deactivated"
  >("all")

  const [selectedUserId, setSelectedUserId] = React.useState<string | null>(null)
  const selectedUser = users.find(({ id }) => id === selectedUserId)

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

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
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
            onClick={onRefresh}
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
            <div className="hidden overflow-x-auto rounded-md border border-border md:block">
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
                    const statusAction = u.status === "active" ? "deactivate" : "reactivate"
                    const canManageStatus = canManage(u, statusAction)
                    const canPromote = canManage(u, "promote_to_admin")
                    const canDemote = canManage(u, "demote_to_staff")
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
                              onClick={() => setSelectedUserId(u.id)}
                              title="View profile"
                            >
                              <Eye aria-hidden="true" />
                              View
                            </Button>
                            {canPromote && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  onAction({
                                    type: "promote_to_admin",
                                    user: u,
                                  })
                                }
                              >
                                <ArrowUp aria-hidden="true" />
                                Promote
                              </Button>
                            )}
                            {canDemote && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  onAction({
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
                                    onAction({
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
                                    onAction({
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
          {!loading && filteredUsers.length > 0 && (
            <ul className="flex flex-col divide-y divide-border rounded-md border border-border md:hidden">
              {filteredUsers.map((u) => {
                const statusAction = u.status === "active" ? "deactivate" : "reactivate"
                return (
                  <li key={u.id} className="flex flex-col gap-2 px-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{u.full_name}</p>
                      <p className="break-all text-sm text-muted-foreground">{u.email}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant={
                          u.role === "super_admin" || u.role === "admin"
                            ? "default"
                            : "secondary"
                        }
                      >
                        {u.role === "super_admin" && <Crown aria-hidden="true" />}
                        {u.role === "admin" && <ShieldCheck aria-hidden="true" />}
                        {roleLabel(u.role)}
                      </Badge>
                      <Badge variant={u.status === "active" ? "success" : "destructive"}>
                        {u.status === "active" ? "Active" : "Deactivated"}
                      </Badge>
                      {u.designation && (
                        <span className="text-xs text-muted-foreground">{u.designation}</span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => setSelectedUserId(u.id)}>
                        <Eye aria-hidden="true" />
                        View
                      </Button>
                      {canManage(u, "promote_to_admin") && (
                        <Button size="sm" variant="outline" onClick={() => onAction({ type: "promote_to_admin", user: u })}>
                          <ArrowUp aria-hidden="true" />
                          Promote
                        </Button>
                      )}
                      {canManage(u, "demote_to_staff") && (
                        <Button size="sm" variant="outline" onClick={() => onAction({ type: "demote_to_staff", user: u })}>
                          <ArrowDown aria-hidden="true" />
                          Demote
                        </Button>
                      )}
                      {canManage(u, statusAction) &&
                        (u.status === "active" ? (
                          <Button size="sm" variant="outline" onClick={() => onAction({ type: "deactivate", user: u })}>
                            <UserMinus aria-hidden="true" />
                            Deactivate
                          </Button>
                        ) : (
                          <Button size="sm" variant="outline" onClick={() => onAction({ type: "reactivate", user: u })}>
                            <UserCheck aria-hidden="true" />
                            Reactivate
                          </Button>
                        ))}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* User Details Dialog */}
      <Dialog
        open={Boolean(selectedUser)}
        onOpenChange={(open) => {
          if (!open) setSelectedUserId(null)
        }}
      >
        <DialogContent mobileSheet>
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

    </>
  )
}
