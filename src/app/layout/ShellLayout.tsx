import * as React from "react"
import {
  Building2,
  CalendarDays,
  CalendarPlus,
  ChevronDown,
  Ellipsis,
  LayoutDashboard,
  LogOut,
  Monitor,
  Moon,
  Palette,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  User,
  UserRound,
  UserPlus,
  Users,
} from "lucide-react"
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router"
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from "@/shared/ui/composites"
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/ui/primitives/avatar"
import { Badge } from "@/shared/ui/primitives/badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/primitives/tooltip"
import { loadTeamDirectory, teamKeys, teamPolicy } from "@/features/team"
import { useQuery } from "@tanstack/react-query"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { Button } from "@/shared/ui/primitives/button"
import { motion } from "motion/react"
import { springs } from "@/shared/lib/motion"
import { ConnectivityBanner } from "../ConnectivityBanner"
import {
  AppShell,
  ShellHeaderProvider,
  type ShellHeaderConfig,
  type ShellNavSection,
} from "@/shared/ui/shell"
import { cn } from "@/shared/lib/utils"
import { isSupabaseConfigured } from "@/shared/config/env"
import { hasCapability } from "@/features/auth"
import { PatientCommandPalette } from "@/features/patients"
import { prefetchRouteChunk } from "../RoutePages"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { haptic } from "@/shared/lib/haptics"
import {
  getWorkspacePreferences,
  setWorkspacePreference,
  useWorkspacePreferences,
  type ThemeMode,
} from "@/shared/lib/preferences"

const SIDEBAR_WIDTH_KEY = "dentallife:sidebar-width"
const SIDEBAR_COLLAPSED_KEY = "dentallife:sidebar-collapsed"
const DEFAULT_SIDEBAR_WIDTH = 248

function readStoredSidebarWidth(): number {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_WIDTH_KEY)
    if (!raw) return DEFAULT_SIDEBAR_WIDTH
    const parsed = Number(raw)
    if (Number.isFinite(parsed) && parsed >= 180 && parsed <= 420) {
      return parsed
    }
  } catch {
    // Ignore storage access errors (private browsing / sandboxed frames).
  }
  return DEFAULT_SIDEBAR_WIDTH
}

function writeStoredSidebarWidth(width: number): void {
  try {
    window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(width))
  } catch {
    // Ignore storage access errors.
  }
}

function readStoredSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1"
  } catch {
    return false
  }
}

function writeStoredSidebarCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0")
  } catch {
    // Ignore storage access errors.
  }
}

const ShellRouterLink = React.forwardRef<
  HTMLAnchorElement,
  React.ComponentPropsWithoutRef<"a"> & { href?: string }
>(function ShellRouterLink({ href = "/", ...props }, ref) {
  return <Link ref={ref} to={href} {...props} />
})

interface ShellLayoutProps {
  userId?: string
  userEmail?: string
  userName?: string
  userRole?: "super_admin" | "admin" | "staff"
  avatarUrl?: string
  onSignOut: () => void
}

/**
 * Single navigation registry: one definition feeds the docked sidebar,
 * the mobile bottom bar / More sheet and (by shape) the command palette's
 * navigation commands. Practice destinations first; account destinations
 * live in the account menu, administration is permission-gated here.
 */
function buildNavigation(canViewTeam: boolean, teamPendingCount?: number): ShellNavSection[] {
  const sections: ShellNavSection[] = [
    {
      id: "clinic",
      title: "Practice",
      items: [
        { id: "today", label: "Today", href: "/today", icon: LayoutDashboard },
        { id: "patients", label: "Patients", href: "/patients", icon: Users },
        { id: "calendar", label: "Calendar", href: "/calendar", icon: CalendarDays },
      ],
    },
  ]
  if (canViewTeam) {
    sections.push({
      id: "admin",
      title: "Administration",
      items: [
        {
          id: "team",
          label: "Team & Access",
          href: "/team",
          icon: ShieldCheck,
          ...(teamPendingCount !== undefined && teamPendingCount > 0
            ? { count: teamPendingCount }
            : {}),
        },
      ],
    })
  }
  return sections
}

function QuickActionsMenu({
  collapsed,
  canRegister,
  canBook,
  shortcutLabel,
  onNavigate,
  onOpenPalette,
}: {
  collapsed: boolean
  canRegister: boolean
  canBook: boolean
  shortcutLabel: string
  onNavigate: (path: string) => void
  onOpenPalette: () => void
}) {
  const [open, setOpen] = React.useState(false)
  return (
    <span className="relative block">
      <Menu open={open} onOpenChange={setOpen}>
        <MenuTrigger asChild>
          {collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="mx-auto flex size-10 shadow-none"
                  aria-label="Quick actions"
                >
                  <Plus aria-hidden="true" className="size-[18px]" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">Quick actions</TooltipContent>
            </Tooltip>
          ) : (
            <Button type="button" variant="outline" className="h-10 w-full justify-between shadow-none">
              <span className="flex items-center gap-2">
                <Plus aria-hidden="true" className="size-4" />
                Quick actions
              </span>
              <ChevronDown
                aria-hidden="true"
                className={cn("size-4 text-text-muted transition-transform duration-150", open && "rotate-180")}
              />
            </Button>
          )}
        </MenuTrigger>
        <MenuContent side={collapsed ? "right" : "bottom"} align="start" className="w-60 p-1.5">
          {canRegister && (
            <MenuItem className="min-h-10 text-sm" onSelect={() => onNavigate("/patients/new")}>
              <UserPlus aria-hidden="true" /> Register patient
            </MenuItem>
          )}
          {canBook && (
            <MenuItem className="min-h-10 text-sm" onSelect={() => onNavigate("/calendar?newAppointment=1")}>
              <CalendarPlus aria-hidden="true" /> Book appointment
            </MenuItem>
          )}
          <MenuItem className="min-h-10 text-sm" onSelect={onOpenPalette}>
            <Search aria-hidden="true" /> Find patient
            <kbd className="ml-auto rounded border border-border bg-surface-low px-1.5 py-0.5 font-sans text-[10px] font-medium text-text-muted">
              {shortcutLabel}
            </kbd>
          </MenuItem>
          <MenuItem className="min-h-10 text-sm" onSelect={onOpenPalette}>
            <Ellipsis aria-hidden="true" /> Open command palette
            <kbd className="ml-auto rounded border border-border bg-surface-low px-1.5 py-0.5 font-sans text-[10px] font-medium text-text-muted">
              {shortcutLabel}
            </kbd>
          </MenuItem>
        </MenuContent>
      </Menu>
    </span>
  )
}

function SidebarAccountFooter({
  collapsed,
  setHoverSuspended,
  userName,
  userEmail,
  roleLabel,
  avatarUrl,
  initials,
  canAdmin,
  isProfileActive,
  onSignOut,
  onNavigate,
}: {
  collapsed: boolean
  setHoverSuspended?: (suspended: boolean) => void
  userName?: string
  userEmail?: string
  roleLabel: string
  avatarUrl?: string
  initials: string
  canAdmin: boolean
  isProfileActive: boolean
  onSignOut: () => void
  onNavigate: (path: string) => void
}) {
  const [open, setOpen] = React.useState(false)
  const prefs = useWorkspacePreferences()
  const displayName = userName ?? "Doctor"

  const avatar = (
    <Avatar className="size-9 shrink-0">
      {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
      <AvatarFallback className="bg-primary-soft text-xs font-semibold text-primary-hover">
        {initials}
      </AvatarFallback>
    </Avatar>
  )

  const themeOptions: { id: ThemeMode; label: string; icon: React.ElementType }[] = [
    { id: "light", label: "Light", icon: Sun },
    { id: "system", label: "System", icon: Monitor },
    { id: "dark", label: "Dark", icon: Moon },
  ]

  return (
    <Menu
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setHoverSuspended?.(next)
      }}
    >
      <MenuTrigger asChild>
        <Button
          variant="ghost"
          size="md"
          aria-label="Account menu"
          className={cn(
            "h-auto w-full justify-start gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-(--shell-hover)",
            isProfileActive && "bg-(--shell-accent-soft)",
            collapsed && "justify-center px-0 py-1",
          )}
        >
          {collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="flex rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {avatar}
                </span>
              </TooltipTrigger>
              <TooltipContent side="right">{displayName}</TooltipContent>
            </Tooltip>
          ) : (
            avatar
          )}
          {!collapsed && (
            <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5 leading-tight">
              <span className="max-w-full truncate text-sm font-medium leading-tight text-(--shell-foreground)">
                {displayName}
              </span>
              <span className="max-w-full truncate text-xs text-(--shell-text-muted)">{roleLabel}</span>
            </span>
          )}
          {!collapsed && (
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-4 shrink-0 text-(--shell-text-muted) transition-transform duration-150",
                open && "rotate-180",
              )}
            />
          )}
        </Button>
      </MenuTrigger>
      <MenuContent side={collapsed ? "right" : "top"} align="start" className="w-72 p-2">
        <div className="flex items-center gap-3 px-2 py-2">
          <Avatar className="size-10 shrink-0">
            {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
            <AvatarFallback className="bg-primary-soft text-sm font-semibold text-primary-hover">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-tight">{displayName}</p>
            <p className="truncate text-xs text-(--shell-text-muted)">{userEmail ?? "Signed in"}</p>
          </div>
          <Badge variant="secondary" className="shrink-0">
            {roleLabel}
          </Badge>
        </div>
        <MenuSeparator />
        <MenuLabel>Account</MenuLabel>
        <MenuItem className="min-h-10 text-sm" onSelect={() => onNavigate("/profile?tab=overview")}>
          <UserRound aria-hidden="true" /> My profile
        </MenuItem>
        <MenuItem className="min-h-10 text-sm" onSelect={() => onNavigate("/profile?tab=appearance")}>
          <Palette aria-hidden="true" /> Appearance
        </MenuItem>
        <MenuItem className="min-h-10 text-sm" onSelect={() => onNavigate("/profile?tab=workspace")}>
          <SlidersHorizontal aria-hidden="true" /> Workspace preferences
        </MenuItem>
        <MenuItem className="min-h-10 text-sm" onSelect={() => onNavigate("/profile?tab=security")}>
          <ShieldCheck aria-hidden="true" /> Security &amp; sign-in
        </MenuItem>
        {canAdmin && (
          <>
            <MenuLabel>Administration</MenuLabel>
            <MenuItem className="min-h-10 text-sm" onSelect={() => onNavigate("/profile?tab=administration")}>
              <Building2 aria-hidden="true" /> Clinic administration
            </MenuItem>
          </>
        )}
        <MenuSeparator />
        <div className="px-2 pt-1 pb-2">
          <p className="pb-1.5 text-[11px] font-semibold tracking-wide text-(--shell-text-subtle) uppercase">
            Theme
          </p>
          <div className="flex gap-1 rounded-lg border border-border bg-surface-low p-1" role="group" aria-label="Theme">
            {themeOptions.map((option) => {
              const Icon = option.icon
              const active = prefs.theme === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${option.label} theme`}
                  onClick={() => setWorkspacePreference("theme", option.id)}
                  className={cn(
                    "flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-surface text-foreground shadow-elev-1"
                      : "text-text-muted hover:text-foreground",
                  )}
                >
                  <Icon aria-hidden="true" className="size-3.5" />
                  {option.label}
                </button>
              )
            })}
          </div>
        </div>
        <MenuSeparator />
        <MenuItem
          onSelect={onSignOut}
          className="min-h-10 text-sm text-(--shell-danger) data-[highlighted]:bg-danger-soft data-[highlighted]:text-(--shell-danger)"
        >
          <LogOut aria-hidden="true" /> Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}

export function ShellLayout({
  userId,
  userEmail,
  userName,
  userRole = "staff",
  avatarUrl,
  onSignOut,
}: ShellLayoutProps) {
  const canViewTeam = hasCapability(userRole, "team.view")
  const canManageSettings = hasCapability(userRole, "settings.manage")
  const teamIdentity = React.useMemo(
    () => (userId ? { userId, role: userRole } : ANONYMOUS_IDENTITY),
    [userId, userRole],
  )
  const teamQuery = useQuery({
    queryKey: teamKeys.directory(teamIdentity),
    queryFn: () => {
      if (!isSupabaseConfigured) throw new Error("Supabase is not configured.")
      return loadTeamDirectory()
    },
    enabled: canViewTeam && Boolean(userId),
    ...teamPolicy,
  })
  const teamPendingCount = teamQuery.data
    ? teamQuery.data.requests.filter((r) => r.status === "pending").length
    : undefined
  const navigation = React.useMemo<ShellNavSection[]>(
    () => buildNavigation(canViewTeam, teamPendingCount),
    [canViewTeam, teamPendingCount],
  )
  const location = useLocation()
  const navigate = useNavigate()
  const navigationType = useNavigationType()

  const shellWrapperRef = React.useRef<HTMLDivElement>(null)
  const scrollPositionsRef = React.useRef<Record<string, number>>({})

  const [defaultSidebarWidth] = React.useState<number>(readStoredSidebarWidth)
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(() => {
    const mode = getWorkspacePreferences().sidebarMode
    if (mode === "expanded") return false
    if (mode === "collapsed" || mode === "hover") return true
    return readStoredSidebarCollapsed()
  })
  const [hoverExpand, setHoverExpand] = React.useState(
    () => getWorkspacePreferences().sidebarMode === "hover",
  )
  const workspacePrefs = useWorkspacePreferences()
  React.useEffect(() => {
    if (workspacePrefs.sidebarMode === "expanded") {
      setSidebarCollapsed(false)
      writeStoredSidebarCollapsed(false)
    } else if (workspacePrefs.sidebarMode === "collapsed") {
      setSidebarCollapsed(true)
      writeStoredSidebarCollapsed(true)
    } else if (workspacePrefs.sidebarMode === "hover") {
      setSidebarCollapsed(true)
      writeStoredSidebarCollapsed(true)
    }
    setHoverExpand(workspacePrefs.sidebarMode === "hover")
  }, [workspacePrefs.sidebarMode])
  const accountInitials = React.useMemo(() => {
    const parts = (userName ?? "").trim().split(/\s+/).filter(Boolean)
    if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
    const letters = (userEmail ?? "").replace(/[^a-zA-Z]/g, "")
    return (letters.slice(0, 2) || "DL").toUpperCase()
  }, [userName, userEmail])
  const [headerConfig, setHeaderConfig] = React.useState<ShellHeaderConfig>({
    title: "DentalLife",
  })

  const [commandOpen, setCommandOpen] = React.useState(false)
  const [moreOpen, setMoreOpen] = React.useState(false)

  const activeItemId =
    location.pathname === "/today" || location.pathname === "/overview"
      ? "today"
      : location.pathname.startsWith("/calendar")
        ? "calendar"
        : location.pathname.startsWith("/team")
          ? "team"
          : location.pathname.startsWith("/profile") || location.pathname.startsWith("/settings")
            ? undefined
            : "patients"

  const isMac = React.useMemo(
    () =>
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent),
    [],
  )
  const shortcutLabel = isMac ? "⌘K" : "Ctrl+K"

  const sidebarCollapsedRef = React.useRef(sidebarCollapsed)
  sidebarCollapsedRef.current = sidebarCollapsed

  // Global shortcuts: Cmd/Ctrl+K palette, Cmd/Ctrl+\ sidebar toggle.
  // Modifier combos never interfere with text entry or composition.
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || !(e.metaKey || e.ctrlKey)) return
      if (e.key.toLowerCase() === "k") {
        e.preventDefault()
        setCommandOpen((prev) => !prev)
      } else if (e.key === "\\") {
        e.preventDefault()
        const next = !sidebarCollapsedRef.current
        setSidebarCollapsed(next)
        writeStoredSidebarCollapsed(next)
      }
    }
    const onToggleEvent = () => {
      const next = !sidebarCollapsedRef.current
      setSidebarCollapsed(next)
      writeStoredSidebarCollapsed(next)
    }
    const onOpenPaletteEvent = () => setCommandOpen(true)
    window.addEventListener("keydown", onKeyDown)
    window.addEventListener("dentallife:toggle-sidebar", onToggleEvent)
    window.addEventListener("dentallife:open-command-palette", onOpenPaletteEvent)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("dentallife:toggle-sidebar", onToggleEvent)
      window.removeEventListener("dentallife:open-command-palette", onOpenPaletteEvent)
    }
  }, [])

  // Scroll ownership (13.4): remember the content scroller's position per
  // pathname in memory only; restore it on Back/Forward (POP) navigation.
  React.useEffect(() => {
    const wrapper = shellWrapperRef.current
    if (!wrapper) return
    const scroller = wrapper.querySelector<HTMLElement>(
      "section .app-shell-scroll",
    )
    if (!scroller) return

    const onScroll = () => {
      scrollPositionsRef.current[location.pathname] = scroller.scrollTop
    }

    scroller.addEventListener("scroll", onScroll, { passive: true })
    return () => scroller.removeEventListener("scroll", onScroll)
  }, [location.pathname])

  React.useLayoutEffect(() => {
    const wrapper = shellWrapperRef.current
    if (!wrapper) return
    const scroller = wrapper.querySelector<HTMLElement>(
      "section .app-shell-scroll",
    )
    if (!scroller) return

    if (navigationType === "POP") {
      const saved = scrollPositionsRef.current[location.pathname]
      scroller.scrollTop = saved ?? 0
    } else {
      scroller.scrollTop = 0
    }
  }, [location.pathname, navigationType])

  const openPatientSearch = React.useCallback(() => setCommandOpen(true), [])
  const contextValue = React.useMemo(
    () => ({ setConfig: setHeaderConfig, openPatientSearch }),
    [openPatientSearch],
  )

  const prefetchedRef = React.useRef(new Set<string>())
  const handleNavIntent = (e: React.PointerEvent | React.FocusEvent) => {
    const navId = (e.target as HTMLElement).closest<HTMLElement>("[data-nav-id]")?.dataset.navId
    if (!navId || prefetchedRef.current.has(navId)) return
    prefetchedRef.current.add(navId)
    prefetchRouteChunk(navId)
  }
  const roleLabel = userRole === "super_admin" ? "Super Admin" : userRole === "admin" ? "Admin" : "Staff"

  return (
    <ShellHeaderProvider value={contextValue}>
      <div
        ref={shellWrapperRef}
        onPointerOver={handleNavIntent}
        onFocusCapture={handleNavIntent}
        className="h-dvh @container/app-shell"
      >
        <AppShell
          contentKey={location.pathname}
          brand={{
            name: "DentalLife",
            description: "Hospital Management",
            logo: (
              <img
                src="/brand-assets/logo-no-bg.webp"
                alt="DentalLife"
                width={32}
                height={32}
                className="size-8 shrink-0 rounded-md object-contain"
              />
            ),
          }}
          navigation={navigation}
          activeItemId={activeItemId}
          linkComponent={ShellRouterLink}
          defaultSidebarWidth={defaultSidebarWidth}
          sidebarCollapsed={sidebarCollapsed}
          sidebarHoverExpand={hoverExpand}
          sidebarSearch={({ collapsed: searchCollapsed }) => (
            <QuickActionsMenu
              collapsed={searchCollapsed}
              canRegister={hasCapability(userRole, "patients.manage")}
              canBook={hasCapability(userRole, "appointments.view")}
              shortcutLabel={shortcutLabel}
              onNavigate={(path) => navigate(path)}
              onOpenPalette={() => {
                window.dispatchEvent(new CustomEvent("dentallife:open-command-palette"))
              }}
            />
          )}
          onSidebarCollapsedChange={(collapsed) => {
            setSidebarCollapsed(collapsed)
            writeStoredSidebarCollapsed(collapsed)
          }}
          onSidebarWidthChange={writeStoredSidebarWidth}
          title={headerConfig.title}
          breadcrumbs={headerConfig.breadcrumbs}
          headingLevel={1}
          headerActions={headerConfig.headerActions}
          filters={headerConfig.filters}
          toolbarActions={headerConfig.toolbarActions}
          headerSearch={headerConfig.headerSearch ?? (
            <button
              type="button"
              onClick={openPatientSearch}
              aria-label="Search patients by name, OP number or phone"
              className="flex h-9 w-full max-w-[620px] items-center gap-2.5 rounded-lg border border-border bg-surface-low/60 px-3.5 text-left text-sm text-text-muted transition-colors hover:border-border-strong hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Search className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">
                Search patients by name, OP number or phone...
              </span>
              <kbd className="hidden shrink-0 rounded border border-border bg-surface px-1.5 py-0.5 font-sans text-[10px] font-medium text-text-muted sm:inline-block">
                {shortcutLabel}
              </kbd>
            </button>
          )}
          onHeaderSearch={headerConfig.headerSearch ? undefined : openPatientSearch}
          sidebarFooter={({ collapsed, setHoverSuspended }) => (
            <SidebarAccountFooter
              collapsed={collapsed}
              setHoverSuspended={setHoverSuspended}
              userName={userName}
              userEmail={userEmail}
              roleLabel={roleLabel}
              avatarUrl={avatarUrl}
              initials={accountInitials}
              canAdmin={canManageSettings}
              isProfileActive={location.pathname.startsWith("/profile")}
              onSignOut={onSignOut}
              onNavigate={(path) => navigate(path)}
            />
          )}
        >
          <ConnectivityBanner />
          <Outlet />
        </AppShell>
        <MobileBottomNav
          pathname={location.pathname}
          canViewTeam={canViewTeam}
          canManageSettings={canManageSettings}
          onMore={() => setMoreOpen(true)}
        />
      </div>

      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        <DialogContent mobileSheet aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>More</DialogTitle>
          </DialogHeader>
          <nav aria-label="More destinations" className="flex flex-col">
            {[
              { label: "Profile", href: "/profile", icon: User },
              ...(canViewTeam
                ? [{ label: "Team & Access", href: "/team", icon: ShieldCheck }]
                : []),
              ...(canManageSettings
                ? [{ label: "Clinic administration", href: "/profile?tab=administration", icon: Building2 }]
                : []),
            ].map((item) => (
              <Link
                key={item.href}
                to={item.href}
                onClick={() => {
                  haptic("selection")
                  setMoreOpen(false)
                }}
                className="flex min-h-12 items-center gap-3 rounded-md px-2 text-base font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <item.icon aria-hidden="true" className="size-5" />
                <span>{item.label}</span>
              </Link>
            ))}
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false)
                onSignOut()
              }}
              className="flex min-h-12 items-center gap-3 rounded-md px-2 text-left text-base font-medium text-(--shell-danger) hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <LogOut aria-hidden="true" className="size-5" />
              <span>Sign out</span>
            </button>
          </nav>
        </DialogContent>
      </Dialog>

      <PatientCommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
    </ShellHeaderProvider>
  )
}

/**
 * Touch-first bottom navigation (Phase 11.5): Today / Patients /
 * Calendar / More, visible only when the sidebar is not docked. Hidden on
 * patient-record form routes so it never competes with the sticky save bar.
 * Secondary destinations live in the More sheet, capability-gated by the
 * caller. Safe-area padded; content scroll padding lives in shell.css.
 */
function MobileBottomNav({
  pathname,
  onMore,
}: {
  pathname: string
  canViewTeam: boolean
  canManageSettings: boolean
  onMore: () => void
}) {
  if (/^\/patients\/(?:new|[^/]+)\/?$/.test(pathname)) return null
  // Derived from the same registry as the docked sidebar (no second list).
  const items = buildNavigation(false)[0].items.map((item) => ({
    label: item.label,
    href: item.href ?? "/today",
    icon: item.icon ?? LayoutDashboard,
    active:
      item.id === "today"
        ? pathname === "/today" || pathname === "/overview"
        : item.id === "patients"
          ? pathname === "/patients"
          : pathname.startsWith("/calendar"),
  }))
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-[var(--z-bottomnav)] border-t border-(--shell-border) bg-(--shell-sidebar) shadow-(--shadow-elev-3-up) @2xl/app-shell:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto grid max-w-lg grid-cols-4">
        {items.map((item) => (
          <Link
            key={item.href}
            to={item.href}
            aria-current={item.active ? "page" : undefined}
            onClick={() => haptic("selection")}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-kicker font-medium outline-none transition-[color,transform] duration-[var(--motion-press)] ease-[var(--ease-out)] active:scale-[0.97] active:duration-[var(--motion-ack)] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--shell-ring)",
              item.active
                ? "text-(--shell-accent)"
                : "text-(--shell-text-muted) hover:text-(--shell-foreground)",
            )}
          >
            <span className="relative flex items-center justify-center rounded-full px-3.5 py-0.5">
              {item.active && (
                <motion.span
                  layoutId="mobile-nav-pill"
                  transition={springs.responsive}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-(--shell-accent-soft)"
                />
              )}
              <item.icon aria-hidden="true" className="relative size-5" />
            </span>
            {item.label}
          </Link>
        ))}
        <button
          type="button"
          onClick={() => {
            haptic("selection")
            onMore()
          }}
          aria-haspopup="dialog"
          aria-current={
            pathname.startsWith("/profile") ||
            pathname.startsWith("/team") ||
            pathname.startsWith("/settings")
              ? "page"
              : undefined
          }
          className={cn(
            "flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-kicker font-medium outline-none transition-[color,transform] duration-[var(--motion-press)] ease-[var(--ease-out)] active:scale-[0.97] active:duration-[var(--motion-ack)] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--shell-ring)",
            pathname.startsWith("/profile") ||
              pathname.startsWith("/team") ||
              pathname.startsWith("/settings")
              ? "text-(--shell-accent)"
              : "text-(--shell-text-muted) hover:text-(--shell-foreground)",
          )}
        >
          <span className="relative flex items-center justify-center rounded-full px-3.5 py-0.5">
            {(pathname.startsWith("/profile") ||
              pathname.startsWith("/team") ||
              pathname.startsWith("/settings")) && (
              <motion.span
                layoutId="mobile-nav-pill"
                transition={springs.responsive}
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-(--shell-accent-soft)"
              />
            )}
            <Ellipsis aria-hidden="true" className="relative size-5" />
          </span>
          More
        </button>
      </div>
    </nav>
  )
}
