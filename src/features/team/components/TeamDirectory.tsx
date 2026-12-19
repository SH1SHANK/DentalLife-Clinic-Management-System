import * as React from "react"
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Ellipsis,
  Eye,
  Search,
  SlidersHorizontal,
  UserCheck,
  UserMinus,
  UserRound,
  X,
} from "lucide-react"
import { useNavigate } from "react-router"
import { notifySuccess } from "@/shared/lib/toast"
import { formatKolkataDateTime as formatKolkataDate } from "@/shared/lib/date"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { Input } from "@/shared/ui/primitives/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/primitives/table"
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/shared/ui/composites"
import { useWorkspacePreferences } from "@/shared/lib/preferences"
import { cn } from "@/shared/lib/utils"
import type { ClinicRole } from "@/features/auth"
import type { StaffMemberAction, UserDirectoryRecord as UserDirectoryRow } from "../api/team.ts"
import type { PendingAction } from "../model/useTeamManagement"
import { MemberAvatar, MemberStatusBadge, RoleBadge } from "./MemberBadges"

type MemberSort = "name" | "joined" | "last-login"

export function TeamDirectory({
  users,
  loading,
  currentUserId,
  onAction,
  canManage,
  onOpenMember,
  statusFilter,
  onStatusFilterChange,
}: {
  users: UserDirectoryRow[]
  loading: boolean
  currentUserId?: string
  onAction: (action: PendingAction) => void
  canManage: (target: UserDirectoryRow, action: StaffMemberAction) => boolean
  onOpenMember: (user: UserDirectoryRow) => void
  statusFilter: "all" | "active" | "deactivated"
  onStatusFilterChange: (value: "all" | "active" | "deactivated") => void
}) {
  const navigate = useNavigate()
  const prefs = useWorkspacePreferences()
  const [search, setSearch] = React.useState("")
  const [roleFilter, setRoleFilter] = React.useState<"all" | ClinicRole>("all")
  const [sort, setSort] = React.useState<MemberSort>("name")
  const [filtersOpen, setFiltersOpen] = React.useState(false)
  const [draftRole, setDraftRole] = React.useState<"all" | ClinicRole>("all")
  const [draftStatus, setDraftStatus] = React.useState<"all" | "active" | "deactivated">("all")
  const [draftSort, setDraftSort] = React.useState<MemberSort>("name")
  const activeFilterCount =
    (roleFilter !== "all" ? 1 : 0) +
    (statusFilter !== "all" ? 1 : 0) +
    (sort !== "name" ? 1 : 0)
  const openFilters = () => {
    setDraftRole(roleFilter)
    setDraftStatus(statusFilter)
    setDraftSort(sort)
    setFiltersOpen(true)
  }
  const applyFilters = () => {
    setRoleFilter(draftRole)
    onStatusFilterChange(draftStatus)
    setSort(draftSort)
    setFiltersOpen(false)
  }
  const resetFilters = () => {
    setDraftRole("all")
    setDraftStatus("all")
    setDraftSort("name")
  }

  const filteredUsers = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false
      if (statusFilter !== "all" && u.status !== statusFilter) return false
      if (
        q &&
        !u.full_name.toLowerCase().includes(q) &&
        !u.email.toLowerCase().includes(q) &&
        !(u.designation ?? "").toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    })
    const sorted = [...filtered]
    if (sort === "name") {
      sorted.sort((a, b) => a.full_name.localeCompare(b.full_name))
    } else if (sort === "joined") {
      sorted.sort((a, b) => b.joined_at.localeCompare(a.joined_at))
    } else {
      sorted.sort((a, b) => (b.last_login_at ?? "").localeCompare(a.last_login_at ?? ""))
    }
    return sorted
  }, [users, search, roleFilter, statusFilter, sort])

  const hasActiveFilters = search.trim() !== "" || roleFilter !== "all" || statusFilter !== "all"
  const clearFilters = () => {
    setSearch("")
    setRoleFilter("all")
    onStatusFilterChange("all")
  }

  const cellPad =
    prefs.density === "compact"
      ? "py-2"
      : prefs.density === "balanced"
        ? "py-2.5"
        : prefs.density === "spacious"
          ? "py-4"
          : "py-3"

  const renderMenuItems = (u: UserDirectoryRow) => {
    const statusAction = u.status === "active" ? "deactivate" : "reactivate"
    const canPromote = canManage(u, "promote_to_admin")
    const canDemote = canManage(u, "demote_to_staff")
    const canStatus = canManage(u, statusAction)
    const hasRoutine = canPromote || canDemote
    const isSelf = u.id === currentUserId
    return (
      <>
        <MenuItem className="min-h-10 text-sm" onSelect={() => onOpenMember(u)}>
          <Eye aria-hidden="true" /> View member
        </MenuItem>
        <MenuItem
          className="min-h-10 text-sm"
          onSelect={() => {
            void navigator.clipboard?.writeText(u.email).then(() => notifySuccess("Email copied."))
          }}
        >
          <Copy aria-hidden="true" /> Copy email address
        </MenuItem>
        {isSelf && (
          <MenuItem className="min-h-10 text-sm" onSelect={() => navigate("/profile")}>
            <UserRound aria-hidden="true" /> Go to my profile
          </MenuItem>
        )}
        {(hasRoutine || canStatus) && <MenuSeparator />}
        {canPromote && (
          <MenuItem className="min-h-10 text-sm" onSelect={() => onAction({ type: "promote_to_admin", user: u })}>
            <ArrowUp aria-hidden="true" /> Promote to Admin
          </MenuItem>
        )}
        {canDemote && (
          <MenuItem className="min-h-10 text-sm" onSelect={() => onAction({ type: "demote_to_staff", user: u })}>
            <ArrowDown aria-hidden="true" /> Demote to Staff
          </MenuItem>
        )}
        {canStatus && (
          <>
            {hasRoutine && <MenuSeparator />}
            {u.status === "active" ? (
              <MenuItem
                className="min-h-10 text-sm text-danger-text data-[highlighted]:bg-danger-soft"
                onSelect={() => onAction({ type: "deactivate", user: u })}
              >
                <UserMinus aria-hidden="true" /> Deactivate access
              </MenuItem>
            ) : (
              <MenuItem className="min-h-10 text-sm" onSelect={() => onAction({ type: "reactivate", user: u })}>
                <UserCheck aria-hidden="true" /> Reactivate access
              </MenuItem>
            )}
          </>
        )}
      </>
    )
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-elev-1">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 pt-4 pb-3">
        <h2 className="font-heading text-[15px] font-semibold">Team members</h2>
        <span className="text-[13px] text-text-muted tabular-nums">
          {users.length} member{users.length === 1 ? "" : "s"}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle px-4 py-3">
        <div className="group relative w-full max-w-xs flex-1">
          <Search
            aria-hidden="true"
            strokeWidth={2.2}
            className="pointer-events-none absolute top-1/2 left-3 size-[17px] -translate-y-1/2 text-text-muted transition-colors duration-150 group-focus-within:text-primary-hover"
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or email…"
            aria-label="Search team members by name, email or designation"
            className="h-9 rounded-lg bg-surface pl-9 shadow-elev-1"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 gap-1.5 md:hidden"
          aria-label="Open member filters"
          onClick={openFilters}
        >
          <SlidersHorizontal aria-hidden="true" className="size-4" />
          Filters
          {activeFilterCount > 0 && (
            <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-on-primary">
              {activeFilterCount}
            </span>
          )}
        </Button>
        <div className="hidden md:ml-auto md:flex md:flex-wrap md:items-center md:gap-2">
          <Select value={roleFilter} onValueChange={(v) => setRoleFilter(v as "all" | ClinicRole)}>
            <SelectTrigger className="h-9 w-full min-w-0 sm:w-36" aria-label="Filter by role">
              <SelectValue placeholder="All roles" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All roles</SelectItem>
              <SelectItem value="super_admin">Super Admin</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="staff">Staff</SelectItem>
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={(v) => onStatusFilterChange(v as "all" | "active" | "deactivated")}>
            <SelectTrigger className="h-9 w-full min-w-0 sm:w-40" aria-label="Filter by account status">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="deactivated">Deactivated</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={(v) => setSort(v as MemberSort)}>
            <SelectTrigger className="col-span-2 h-9 w-full min-w-0 sm:col-span-1 sm:w-44" aria-label="Sort team members">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="name">Name (A–Z)</SelectItem>
              <SelectItem value="joined">Recently joined</SelectItem>
              <SelectItem value="last-login">Last sign-in</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {hasActiveFilters && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-surface-low/60 px-4 py-2">
          <span className="text-xs text-text-muted tabular-nums">
            {filteredUsers.length} of {users.length} members
          </span>
          <button
            type="button"
            onClick={clearFilters}
            className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X aria-hidden="true" className="size-3" /> Clear filters
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col divide-y divide-border-subtle" aria-label="Loading team members">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-4 px-4 py-4 sm:px-5">
              <Skeleton className="size-10 shrink-0 rounded-full" />
              <Skeleton className="h-4 w-44" />
              <Skeleton className="hidden h-4 w-28 md:block" />
              <Skeleton className="ml-auto h-4 w-20" />
            </div>
          ))}
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <p className="text-sm font-medium">
            {users.length === 0 ? "No team members yet" : "No members match your search and filters"}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-[13px] text-text-muted">
            {users.length === 0
              ? "Invite your first team member to get started."
              : "Try a different search, or clear the filters to see everyone."}
          </p>
          {hasActiveFilters && (
            <Button type="button" variant="secondary" size="sm" className="mt-4" onClick={clearFilters}>
              Clear search and filters
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <Table className="min-w-[820px] table-fixed">
              <caption className="sr-only">Clinic team members</caption>
              <colgroup>
                <col style={{ width: "30%" }} />
                <col style={{ width: "16%" }} />
                <col style={{ width: "16%" }} />
                <col style={{ width: "13%" }} />
                <col style={{ width: "13%" }} />
                <col style={{ width: "12%" }} />
              </colgroup>
              <TableHeader className="bg-surface-low">
                <TableRow className="hover:bg-transparent">
                  <TableHead scope="col" className="px-4 text-[13px] font-medium text-text-muted">Team member</TableHead>
                  <TableHead scope="col" className="px-4 text-[13px] font-medium text-text-muted">Role</TableHead>
                  <TableHead scope="col" className="px-4 text-[13px] font-medium text-text-muted">Designation</TableHead>
                  <TableHead scope="col" className="px-4 text-[13px] font-medium text-text-muted">Status</TableHead>
                  <TableHead scope="col" className="px-4 text-[13px] font-medium text-text-muted">Last sign-in</TableHead>
                  <TableHead scope="col" className="px-4 text-right text-[13px] font-medium text-text-muted">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredUsers.map((u) => (
                  <TableRow key={u.id} className="transition-colors hover:bg-hover-subtle">
                    <TableCell className={cn("px-4", cellPad)}>
                      <button
                        type="button"
                        onClick={() => onOpenMember(u)}
                        aria-label={`Manage ${u.full_name}`}
                        className="flex min-w-0 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <MemberAvatar id={u.id} name={u.full_name} avatarRef={u.avatar_url} />
                        <span className="min-w-0">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-text">{u.full_name}</span>
                            {u.id === currentUserId && (
                              <Badge variant="secondary" className="shrink-0">You</Badge>
                            )}
                          </span>
                          <span className="block truncate text-xs text-text-muted">{u.email}</span>
                        </span>
                      </button>
                    </TableCell>
                    <TableCell className={cn("px-4", cellPad)}>
                      <RoleBadge role={u.role} />
                    </TableCell>
                    <TableCell className={cn("truncate px-4 text-sm text-text-muted", cellPad)}>
                      {u.designation || "—"}
                    </TableCell>
                    <TableCell className={cn("px-4", cellPad)}>
                      <MemberStatusBadge status={u.status} />
                    </TableCell>
                    <TableCell className={cn("px-4 tabular-nums", cellPad)}>
                      <span className="block text-sm text-text-muted">
                        {u.last_login_at ? formatKolkataDate(u.last_login_at) : "Not recorded"}
                      </span>
                      <span className="block text-xs text-text-muted">
                        Joined {formatKolkataDate(u.joined_at)}
                      </span>
                    </TableCell>
                    <TableCell className={cn("px-4", cellPad)}>
                      <div className="flex items-center justify-end gap-1.5">
                        <Menu>
                          <MenuTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-9 text-text-muted"
                              aria-label={`Actions for ${u.full_name}`}
                              title="More actions"
                            >
                              <Ellipsis aria-hidden="true" />
                            </Button>
                          </MenuTrigger>
                          <MenuContent align="end" className="w-56 p-1.5">
                            {renderMenuItems(u)}
                          </MenuContent>
                        </Menu>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <ul className="flex flex-col divide-y divide-border-subtle md:hidden">
            {filteredUsers.map((u) => (
              <li key={u.id} className="flex items-start gap-3 px-4 py-3">
                <MemberAvatar id={u.id} name={u.full_name} avatarRef={u.avatar_url} />
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onOpenMember(u)}
                    aria-label={`Manage ${u.full_name}`}
                    className="block max-w-full truncate text-left text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {u.full_name}
                    {u.id === currentUserId && <span className="ml-2 text-xs font-medium text-text-muted">(You)</span>}
                  </button>
                  <p className="truncate text-xs text-text-muted">{u.email}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <RoleBadge role={u.role} />
                    <MemberStatusBadge status={u.status} />
                    {u.designation && <span className="text-xs text-text-muted">{u.designation}</span>}
                  </div>
                </div>
                <Menu>
                  <MenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-9 shrink-0 text-text-muted"
                      aria-label={`Actions for ${u.full_name}`}
                      title="More actions"
                    >
                      <Ellipsis aria-hidden="true" />
                    </Button>
                  </MenuTrigger>
                  <MenuContent align="end" className="w-56 p-1.5">
                    {renderMenuItems(u)}
                  </MenuContent>
                </Menu>
              </li>
            ))}
          </ul>
        </>
      )}

      {!loading && filteredUsers.length > 0 && (
        <div className="border-t border-border px-4 py-2.5">
          <p className="text-[13px] text-text-muted tabular-nums">
            Showing {filteredUsers.length} of {users.length} member{users.length === 1 ? "" : "s"}
            {statusFilter !== "all" ? ` · ${statusFilter}` : ""}
            {roleFilter !== "all" ? ` · ${roleFilter.replace("_", " ")}` : ""}
          </p>
        </div>
      )}

      <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}>
        <DialogContent mobileSheet aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Filters &amp; sort</DialogTitle>
            <DialogDescription>
              {activeFilterCount > 0
                ? `${activeFilterCount} active`
                : "None active"}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div>
              <label htmlFor="team-filter-role" className="text-[13px] font-medium">Role</label>
              <Select value={draftRole} onValueChange={(v) => setDraftRole(v as "all" | ClinicRole)}>
                <SelectTrigger id="team-filter-role" className="mt-1.5 h-11 w-full" aria-label="Filter by role">
                  <SelectValue placeholder="All roles" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All roles</SelectItem>
                  <SelectItem value="super_admin">Super Admin</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="staff">Staff</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label htmlFor="team-filter-status" className="text-[13px] font-medium">Account status</label>
              <Select
                value={draftStatus}
                onValueChange={(v) => setDraftStatus(v as "all" | "active" | "deactivated")}
              >
                <SelectTrigger id="team-filter-status" className="mt-1.5 h-11 w-full" aria-label="Filter by account status">
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="deactivated">Deactivated</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label htmlFor="team-filter-sort" className="text-[13px] font-medium">Sort by</label>
              <Select value={draftSort} onValueChange={(v) => setDraftSort(v as MemberSort)}>
                <SelectTrigger id="team-filter-sort" className="mt-1.5 h-11 w-full" aria-label="Sort team members">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="name">Name (A–Z)</SelectItem>
                  <SelectItem value="joined">Recently joined</SelectItem>
                  <SelectItem value="last-login">Last sign-in</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="mt-4 flex-row items-center justify-between gap-2">
            <Button type="button" variant="ghost" size="sm" className="text-primary" onClick={resetFilters}>
              Reset
            </Button>
            <Button type="button" size="sm" onClick={applyFilters}>
              Apply filters
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
