import * as React from "react"
import { motion } from "motion/react"
import {
  Clock3,
  Crown,
  Mail,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react"
import { useSearchParams } from "react-router"
import { useAuth } from "@/features/auth"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Button } from "@/shared/ui/primitives/button"
import { cn } from "@/shared/lib/utils"
import { AccessRequests } from "../components/AccessRequests"
import { InviteStaffDialog } from "../components/InviteStaffDialog"
import { MemberDrawer } from "../components/MemberDrawer"
import { RolesPermissions } from "../components/RolesPermissions"
import { TeamActionConfirmation } from "../components/TeamActionConfirmation"
import { TeamDirectory } from "../components/TeamDirectory"
import { useTeamManagement } from "../model/useTeamManagement"
import type { UserDirectoryRecord } from "../api/team.ts"

type TeamTab = "members" | "requests" | "roles"

let lastTeamTab: TeamTab = "members"

const TABS: { id: TeamTab; label: string; icon: React.ElementType }[] = [
  { id: "members", label: "Members", icon: Users },
  { id: "requests", label: "Access Requests", icon: UserCheck },
  { id: "roles", label: "Roles & Permissions", icon: ShieldCheck },
]

export function TeamPage() {
  const auth = useAuth()
  const [inviteOpen, setInviteOpen] = React.useState(false)
  const [selectedUserId, setSelectedUserId] = React.useState<string | null>(null)
  const [statusFilter, setStatusFilter] = React.useState<"all" | "active" | "deactivated">("all")
  const team = useTeamManagement(auth)
  const canManage = auth.can("team.manage")

  const [searchParams, setSearchParams] = useSearchParams()
  const paramTab = ((): TeamTab | null => {
    const raw = searchParams.get("tab")
    return raw === "members" || raw === "requests" || raw === "roles" ? raw : null
  })()
  const [tab, setTabState] = React.useState<TeamTab>(() => paramTab ?? lastTeamTab)
  const selectTab = React.useCallback(
    (id: TeamTab) => {
      lastTeamTab = id
      setTabState(id)
      setSearchParams(id === "members" ? {} : { tab: id }, { replace: true })
    },
    [setSearchParams],
  )
  React.useEffect(() => {
    if (paramTab && paramTab !== tab) {
      lastTeamTab = paramTab
      setTabState(paramTab)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramTab])

  const tabRefs = React.useRef(new Map<TeamTab, HTMLButtonElement>())
  const onTabKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Home" && event.key !== "End") return
    const order = TABS.map((t) => t.id)
    const index = order.indexOf(tab)
    let nextIndex = index
    if (event.key === "ArrowRight") nextIndex = (index + 1) % order.length
    if (event.key === "ArrowLeft") nextIndex = (index - 1 + order.length) % order.length
    if (event.key === "Home") nextIndex = 0
    if (event.key === "End") nextIndex = order.length - 1
    event.preventDefault()
    const next = order[nextIndex]
    selectTab(next)
    tabRefs.current.get(next)?.focus()
  }

  const headerConfig = React.useMemo(
    () => ({
      title: "Team & Access",
      headerActions: canManage ? (
        <Button variant="primary" size="md" onClick={() => setInviteOpen(true)}>
          <UserPlus aria-hidden="true" />
          <span>Invite Staff</span>
        </Button>
      ) : undefined,
    }),
    [canManage],
  )
  useShellHeader(headerConfig)

  const { requests, users, loading } = team
  const pendingRequests = requests.filter((r) => r.status === "pending")
  const reviewedRequests = requests.filter((r) => r.status !== "pending")

  const activeUsers = users.filter((u) => u.status === "active").length
  const deactivatedCount = users.filter((u) => u.status === "deactivated").length
  const activeRoleCounts = {
    super_admin: users.filter((u) => u.role === "super_admin" && u.status === "active").length,
    admin: users.filter((u) => u.role === "admin" && u.status === "active").length,
    staff: users.filter((u) => u.role === "staff" && u.status === "active").length,
  }

  const currentUserId = auth.state.status === "ready" ? auth.state.userId : undefined
  const actorRole = auth.state.status === "ready" ? auth.state.access.role : "staff"
  const selectedUser = users.find((u) => u.id === selectedUserId) ?? null

  const protectionNoticeFor = (user: UserDirectoryRecord): string | null => {
    if (user.id === currentUserId) {
      return "This is your own account. Manage it in Profile instead — administrators cannot modify their own access here."
    }
    const activeSupers = users.filter((u) => u.role === "super_admin" && u.status === "active")
    if (user.role === "super_admin" && user.status === "active" && activeSupers.length === 1) {
      return "This account is the clinic's only active Super Admin. Assign another Super Admin before changing its access."
    }
    if (user.role === "super_admin" && actorRole !== "super_admin") {
      return "Super Admin accounts can only be managed by another Super Admin."
    }
    return null
  }

  const overviewCards: {
    label: string
    value: number | undefined
    hint: string
    icon: React.ElementType
    iconClass: string
    selectedClass: string
    barClass: string
    active: boolean
    onSelect?: () => void
  }[] = [
    {
      label: "Active members",
      value: loading ? undefined : activeUsers,
      hint: "Authorised clinic members",
      icon: Users,
      iconClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
      selectedClass: "bg-emerald-50/80 dark:bg-emerald-500/10",
      barClass: "bg-emerald-600 dark:bg-emerald-400",
      active: tab === "members" && statusFilter === "active",
      onSelect: () => {
        setStatusFilter("active")
        selectTab("members")
      },
    },
    {
      label: "Pending requests",
      value: loading ? undefined : pendingRequests.length,
      hint: "Awaiting review",
      icon: Clock3,
      iconClass: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300",
      selectedClass: "bg-amber-50/80 dark:bg-amber-500/10",
      barClass: "bg-amber-600 dark:bg-amber-400",
      active: tab === "requests",
      onSelect: () => selectTab("requests"),
    },
    {
      label: "Deactivated",
      value: loading ? undefined : deactivatedCount,
      hint: "Access disabled",
      icon: UserMinus,
      iconClass: "bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300",
      selectedClass: "bg-slate-100 dark:bg-slate-500/15",
      barClass: "bg-slate-500 dark:bg-slate-400",
      active: tab === "members" && statusFilter === "deactivated",
      onSelect: () => {
        setStatusFilter("deactivated")
        selectTab("members")
      },
    },
  ]

  const drawerCapabilities = selectedUser
    ? {
        canPromote: team.canManageMember(selectedUser, "promote_to_admin"),
        canDemote: team.canManageMember(selectedUser, "demote_to_staff"),
        canDeactivate: team.canManageMember(selectedUser, "deactivate"),
        canReactivate: team.canManageMember(selectedUser, "reactivate"),
      }
    : { canPromote: false, canDemote: false, canDeactivate: false, canReactivate: false }

  return (
    <div className="density-scope flex min-w-0 flex-col px-4 pt-5 pb-10 sm:px-6 lg:px-8">
      {/* Heading */}
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex size-10 items-center justify-center rounded-lg bg-primary-soft text-primary-hover"
        >
          <ShieldCheck className="size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="font-heading text-[22px] leading-7 font-semibold tracking-[-0.02em]">Team &amp; Access</h1>
          <p className="text-sm text-text-muted">
            Manage your clinic&apos;s team, staff invitations and access permissions.
          </p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9"
            onClick={() => selectTab("roles")}
          >
            <Crown aria-hidden="true" />
            <span className="hidden sm:inline">Roles &amp; permissions</span>
          </Button>
        </div>
      </div>

      {team.error && (
        <div className="mt-4">
          <Alert variant="destructive">
            <AlertDescription className="flex items-center justify-between gap-3">
              <span>{team.error}</span>
              <Button variant="secondary" size="sm" onClick={() => void team.refresh()}>
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      )}

      {/* Overview cards double as navigation */}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="Team overview">
        {overviewCards.map((card) => {
          const Icon = card.icon
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onSelect}
              aria-pressed={card.active}
              className={cn(
                "relative flex items-center gap-3 overflow-hidden rounded-xl border border-border bg-surface px-4 py-3.5 text-left shadow-elev-1 transition-colors duration-[var(--motion-press)] ease-[var(--ease-out)] hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                card.active && card.selectedClass,
              )}
            >
              <span aria-hidden="true" className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", card.iconClass)}>
                <Icon className="size-[18px]" />
              </span>
              <span className="min-w-0">
                <span className={cn("block truncate text-xs", card.active ? "font-semibold text-text" : "font-medium text-text-muted")}>
                  {card.label}
                </span>
                <span className="block font-heading text-[22px] leading-6 font-semibold tabular-nums">
                  {card.value ?? "—"}
                </span>
                <span className="block truncate text-[11px] text-text-muted">{card.hint}</span>
              </span>
              {card.active && (
                <span aria-hidden="true" className={cn("absolute inset-x-4 bottom-0 h-0.5 rounded-full", card.barClass)} />
              )}
            </button>
          )
        })}
        <div
          className="flex items-center gap-3 rounded-xl border border-dashed border-border bg-surface-low/50 px-4 py-3.5"
          aria-label="Invitations are not tracked as persistent records"
          title="Invitations are sent directly and are not stored as persistent invitation records."
        >
          <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400">
            <Mail className="size-[18px]" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-xs font-medium text-text-muted">Invitations</span>
            <span className="block font-heading text-[22px] leading-6 font-semibold tabular-nums">—</span>
            <span className="block truncate text-[11px] text-text-muted">Sent directly, not tracked here</span>
          </span>
        </div>
      </div>

      {/* Pending-request notification (only when there is something to review) */}
      {!loading && pendingRequests.length > 0 && tab !== "requests" && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-warning/50 bg-warning-soft px-4 py-3">
          <Clock3 aria-hidden="true" className="size-5 shrink-0 text-warning-text" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-warning-text">
              {pendingRequests.length} {pendingRequests.length === 1 ? "person is" : "people are"} waiting for clinic access
            </p>
            <p className="text-[13px] text-warning-text/80">
              Review their requests before granting access to DentalLife.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0 border-warning/60 text-warning-text hover:bg-warning-soft hover:text-warning-text"
            onClick={() => selectTab("requests")}
          >
            Review requests
          </Button>
        </div>
      )}

      {/* Management tabs */}
      <div className="mt-5 border-b border-border">
        <div
          role="tablist"
          aria-label="Team management sections"
          onKeyDown={onTabKeyDown}
          className="flex gap-1 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {TABS.map((section) => {
            const Icon = section.icon
            const active = tab === section.id
            return (
              <button
                key={section.id}
                ref={(node) => {
                  if (node) tabRefs.current.set(section.id, node)
                  else tabRefs.current.delete(section.id)
                }}
                type="button"
                role="tab"
                id={`team-tab-${section.id}`}
                aria-selected={active}
                aria-controls={`team-panel-${section.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => selectTab(section.id)}
                className={cn(
                  "relative flex h-11 shrink-0 items-center gap-2 px-3.5 text-sm font-medium whitespace-nowrap transition-colors duration-[var(--motion-press)] ease-[var(--ease-out)] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  active ? "text-primary" : "text-text-muted hover:text-text",
                )}
              >
                <Icon aria-hidden="true" className="size-4" />
                {section.label}
                {section.id === "requests" && pendingRequests.length > 0 && (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-warning px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
                    {pendingRequests.length}
                  </span>
                )}
                {active && (
                  <motion.span
                    layoutId="team-tab-indicator"
                    transition={{ type: "spring", stiffness: 550, damping: 32, mass: 0.7 }}
                    aria-hidden="true"
                    className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-primary"
                  />
                )}
              </button>
            )
          })}
        </div>
      </div>

      <motion.div
        key={tab}
        role="tabpanel"
        id={`team-panel-${tab}`}
        aria-labelledby={`team-tab-${tab}`}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="mt-5"
      >
        {tab === "members" && (
          <div className="flex flex-col gap-5">
            <TeamDirectory
              users={users}
              loading={loading}
              currentUserId={currentUserId}
              onRefresh={() => void team.refresh()}
              onAction={team.selectAction}
              canManage={team.canManageMember}
              onOpenMember={(user) => setSelectedUserId(user.id)}
              statusFilter={statusFilter}
              onStatusFilterChange={setStatusFilter}
            />
            {canManage && !loading && activeUsers <= 2 && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface px-5 py-4 shadow-elev-1">
                <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-hover">
                  <Users className="size-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">Grow your clinic team</p>
                  <p className="text-[13px] text-text-muted">
                    Invite trusted team members to help manage patients, appointments and daily clinic operations.
                  </p>
                </div>
                <Button type="button" size="sm" onClick={() => setInviteOpen(true)}>
                  <UserPlus aria-hidden="true" /> Invite staff
                </Button>
              </div>
            )}
          </div>
        )}

        {tab === "requests" && (
          <AccessRequests
            pendingRequests={pendingRequests}
            reviewedRequests={reviewedRequests}
            loading={loading}
            canManage={canManage && !team.busy && !team.error}
            onAction={team.selectAction}
          />
        )}

        {tab === "roles" && <RolesPermissions activeCounts={activeRoleCounts} />}
      </motion.div>

      <MemberDrawer
        user={selectedUser}
        isCurrentUser={selectedUser?.id === currentUserId}
        protectionNotice={selectedUser ? protectionNoticeFor(selectedUser) : null}
        capabilities={drawerCapabilities}
        onClose={() => setSelectedUserId(null)}
        onAction={team.selectAction}
      />

      {canManage && (
        <InviteStaffDialog
          inviteOpen={inviteOpen}
          inviting={team.busy === "invite"}
          onClose={() => setInviteOpen(false)}
          onInvite={team.invite}
        />
      )}
      {team.action && (
        <TeamActionConfirmation
          action={team.action}
          submitting={team.busy === "action"}
          onClose={team.dismissAction}
          onConfirm={() => void team.confirmAction()}
        />
      )}
    </div>
  )
}
