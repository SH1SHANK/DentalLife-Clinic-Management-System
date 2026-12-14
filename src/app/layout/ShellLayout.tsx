import * as React from "react"
import {
  CalendarDays,
  ChevronsUpDown,
  Ellipsis,
  LayoutDashboard,
  LogOut,
  Search,
  Settings,
  ShieldCheck,
  User,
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
  useWorkspacePreferences,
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
  userEmail?: string
  userName?: string
  userRole?: "super_admin" | "admin" | "staff"
  onSignOut: () => void
}

export function ShellLayout({
  userEmail,
  userName,
  userRole = "staff",
  onSignOut,
}: ShellLayoutProps) {
  const canViewTeam = hasCapability(userRole, "team.view")
  const canManageSettings = hasCapability(userRole, "settings.manage")
  const isAdminOrAbove = canViewTeam || canManageSettings
  const navigation = React.useMemo<ShellNavSection[]>(() => {
    const sections: ShellNavSection[] = [
      {
        id: "clinic",
        title: "Practice",
        items: [
          {
            id: "today",
            label: "Today",
            href: "/today",
            icon: LayoutDashboard,
          },
          { id: "patients", label: "Patients", href: "/patients", icon: Users },
          {
            id: "calendar",
            label: "Calendar",
            href: "/calendar",
            icon: CalendarDays,
          },
          {
            id: "profile",
            label: "Profile",
            href: "/profile",
            icon: User,
          },
        ],
      },
    ]
    if (isAdminOrAbove) {
      const items: ShellNavSection["items"] = []
      if (canViewTeam) {
        items.push({
          id: "team",
          label: "Team & Access",
          href: "/team",
          icon: ShieldCheck,
        })
      }
      if (canManageSettings) {
        items.push({
          id: "settings",
          label: "Settings",
          href: "/settings",
          icon: Settings,
        })
      }
      sections.push({ id: "admin", title: "Administration", items })
    }
    return sections
  }, [isAdminOrAbove, canViewTeam, canManageSettings])
  const location = useLocation()
  const navigate = useNavigate()
  const navigationType = useNavigationType()

  const shellWrapperRef = React.useRef<HTMLDivElement>(null)
  const scrollPositionsRef = React.useRef<Record<string, number>>({})

  const [defaultSidebarWidth] = React.useState<number>(readStoredSidebarWidth)
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(() => {
    const mode = getWorkspacePreferences().sidebarMode
    if (mode === "expanded") return false
    if (mode === "collapsed") return true
    return readStoredSidebarCollapsed()
  })
  const workspacePrefs = useWorkspacePreferences()
  React.useEffect(() => {
    if (workspacePrefs.sidebarMode === "expanded") {
      setSidebarCollapsed(false)
      writeStoredSidebarCollapsed(false)
    } else if (workspacePrefs.sidebarMode === "collapsed") {
      setSidebarCollapsed(true)
      writeStoredSidebarCollapsed(true)
    }
  }, [workspacePrefs.sidebarMode])
  const accountInitials = React.useMemo(() => {
    const localPart = (userEmail ?? "").split("@")[0] ?? ""
    const letters = localPart.replace(/[^a-zA-Z]/g, "")
    return (letters.slice(0, 2) || "DL").toUpperCase()
  }, [userEmail])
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
        : location.pathname.startsWith("/profile")
          ? "profile"
          : location.pathname.startsWith("/team")
            ? "team"
            : location.pathname.startsWith("/settings")
              ? "settings"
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
                width={28}
                height={28}
                className="size-7 shrink-0 rounded-md object-contain"
              />
            ),
          }}
          navigation={navigation}
          activeItemId={activeItemId}
          linkComponent={ShellRouterLink}
          defaultSidebarWidth={defaultSidebarWidth}
          sidebarCollapsed={sidebarCollapsed}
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
          sidebarFooter={({ collapsed }) => (
            <Menu>
              <MenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="md"
                  className={cn(
                    "h-auto w-full justify-start gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-(--shell-muted)",
                    collapsed && "justify-center px-0 py-1",
                  )}
                  aria-label="Account menu"
                  title={collapsed ? (userName ?? userEmail ?? "Account") : undefined}
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-(--shell-border-strong) bg-surface text-xs font-medium text-(--shell-foreground)">
                    {accountInitials}
                  </span>
                  {!collapsed && (
                    <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5 leading-tight">
                      <span className="max-w-full truncate text-sm font-medium text-(--shell-foreground) leading-tight">
                        {userName ?? "Doctor"}
                      </span>
                      <span className="max-w-full truncate text-xs text-(--shell-text-muted)">
                        {roleLabel}
                      </span>
                    </span>
                  )}
                  {!collapsed && (
                    <ChevronsUpDown
                      aria-hidden="true"
                      className="size-4 shrink-0 text-(--shell-text-muted)"
                    />
                  )}
                </Button>
              </MenuTrigger>
              <MenuContent align="start" side="top" className="w-56">
                <MenuLabel>
                  {userEmail ?? "Signed in"}
                </MenuLabel>
                <MenuItem
                  onSelect={() => navigate("/profile")}
                  className="min-h-10 text-section"
                >
                  <User aria-hidden="true" />
                  <span>Profile</span>
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  onSelect={onSignOut}
                  className="min-h-10 text-section text-(--shell-danger) data-[highlighted]:text-(--shell-danger)"
                >
                  <LogOut aria-hidden="true" />
                  <span>Sign out</span>
                </MenuItem>
              </MenuContent>
            </Menu>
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
                ? [{ label: "Settings", href: "/settings", icon: Settings }]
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
  const items = [
    { label: "Today", href: "/today", icon: LayoutDashboard, active: pathname === "/today" || pathname === "/overview" },
    {
      label: "Patients",
      href: "/patients",
      icon: Users,
      active: pathname === "/patients",
    },
    {
      label: "Calendar",
      href: "/calendar",
      icon: CalendarDays,
      active: pathname.startsWith("/calendar"),
    },
  ]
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
