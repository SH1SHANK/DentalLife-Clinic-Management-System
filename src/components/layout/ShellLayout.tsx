import * as React from "react"
import {
  CalendarDays,
  ChevronUp,
  LayoutDashboard,
  LogOut,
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
  DashboardButton,
  DashboardMenu,
  DashboardMenuContent,
  DashboardMenuItem,
  DashboardMenuLabel,
  DashboardMenuSeparator,
  DashboardMenuTrigger,
  DashboardShell,
  type DashboardShellNavSection,
} from "@/components/block/dashboard-shell"
import { cn } from "@/lib/utils"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { searchPatients } from "@/lib/patient-search"
import { isSupabaseConfigured } from "@/lib/supabase"

const SIDEBAR_WIDTH_KEY = "dentallife:sidebar-width"
const SIDEBAR_COLLAPSED_KEY = "dentallife:sidebar-collapsed"
const DEFAULT_SIDEBAR_WIDTH = 240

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

export interface ShellHeaderConfig {
  title: React.ReactNode
  headerActions?: React.ReactNode
  filters?: React.ReactNode
  toolbarActions?: React.ReactNode
}

interface ShellHeaderContextValue {
  setConfig: React.Dispatch<React.SetStateAction<ShellHeaderConfig>>
  openPatientSearch: () => void
}

const ShellHeaderContext = React.createContext<ShellHeaderContextValue | null>(
  null,
)

export function useShellHeader(config: ShellHeaderConfig) {
  const ctx = React.useContext(ShellHeaderContext)
  const setConfig = ctx?.setConfig

  React.useLayoutEffect(() => {
    if (!setConfig) return
    setConfig(config)
  }, [config, setConfig])
}

export function usePatientSearch() {
  return React.useContext(ShellHeaderContext)?.openPatientSearch
}

interface QuickPatientResult {
  id: string
  op_number: string
  full_name: string
  phone: string | null
}

interface ShellLayoutProps {
  userEmail?: string
  userFullName?: string
  userRole?: "super_admin" | "admin" | "staff"
  onSignOut: () => void
}

export function ShellLayout({
  userEmail,
  userFullName,
  userRole = "staff",
  onSignOut,
}: ShellLayoutProps) {
  const isAdminOrAbove = userRole === "super_admin" || userRole === "admin"
  const navigation = React.useMemo<DashboardShellNavSection[]>(() => {
    const sections: DashboardShellNavSection[] = [
      {
        id: "clinic",
        title: "Practice",
        items: [
          {
            id: "overview",
            label: "Overview",
            href: "/",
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
      sections.push({
        id: "admin",
        title: "Administration",
        items: [
          {
            id: "team",
            label: "Team & Access",
            href: "/team",
            icon: ShieldCheck,
          },
          {
            id: "settings",
            label: "Settings",
            href: "/settings",
            icon: Settings,
          },
        ],
      })
    }
    return sections
  }, [isAdminOrAbove])
  const location = useLocation()
  const navigate = useNavigate()
  const navigationType = useNavigationType()

  const shellWrapperRef = React.useRef<HTMLDivElement>(null)
  const scrollPositionsRef = React.useRef<Record<string, number>>({})

  const [defaultSidebarWidth] = React.useState<number>(readStoredSidebarWidth)
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(
    readStoredSidebarCollapsed,
  )
  const accountInitials = React.useMemo(() => {
    const localPart = (userEmail ?? "").split("@")[0] ?? ""
    const letters = localPart.replace(/[^a-zA-Z]/g, "")
    return (letters.slice(0, 2) || "DL").toUpperCase()
  }, [userEmail])
  const [headerConfig, setHeaderConfig] = React.useState<ShellHeaderConfig>({
    title: "DentalLife",
  })

  const [commandOpen, setCommandOpen] = React.useState(false)
  const [cmdQuery, setCmdQuery] = React.useState("")
  const [cmdResults, setCmdResults] = React.useState<QuickPatientResult[]>([])

  const activeItemId =
    location.pathname === "/"
      ? "overview"
      : location.pathname.startsWith("/calendar")
        ? "calendar"
        : location.pathname.startsWith("/profile")
          ? "profile"
          : location.pathname.startsWith("/team")
            ? "team"
            : location.pathname.startsWith("/settings")
              ? "settings"
              : "patients"

  // Global Cmd/Ctrl+K shortcut for quick patient search.
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setCommandOpen((prev) => !prev)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  // Query patients for CommandDialog.
  React.useEffect(() => {
    if (!commandOpen || !isSupabaseConfigured) return
    let active = true
    const timer = window.setTimeout(async () => {
      try {
        const { rows } = await searchPatients<QuickPatientResult>({
          query: cmdQuery,
          limit: 12,
          select: "id, op_number, full_name, phone",
        })
        if (active) {
          setCmdResults(rows)
        }
      } catch {
        // Ignore transient search errors in quick palette.
      }
    }, 150)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [commandOpen, cmdQuery])

  // Track scroll position on the shell content scroller for Patients list.
  React.useEffect(() => {
    const wrapper = shellWrapperRef.current
    if (!wrapper) return
    const scroller = wrapper.querySelector<HTMLElement>(
      "section .obsidian-dashboard-shell-scroll",
    )
    if (!scroller) return

    const onScroll = () => {
      if (location.pathname === "/patients") {
        scrollPositionsRef.current["/patients"] = scroller.scrollTop
      }
    }

    scroller.addEventListener("scroll", onScroll, { passive: true })
    return () => scroller.removeEventListener("scroll", onScroll)
  }, [location.pathname])

  // Scroll restoration on route change: restore on Back to /patients, reset to top otherwise.
  React.useLayoutEffect(() => {
    const wrapper = shellWrapperRef.current
    if (!wrapper) return
    const scroller = wrapper.querySelector<HTMLElement>(
      "section .obsidian-dashboard-shell-scroll",
    )
    if (!scroller) return

    if (
      navigationType === "POP" &&
      location.pathname === "/patients" &&
      scrollPositionsRef.current["/patients"] !== undefined
    ) {
      scroller.scrollTop = scrollPositionsRef.current["/patients"]
    } else {
      scroller.scrollTop = 0
    }
  }, [location.pathname, navigationType])

  const openPatientSearch = React.useCallback(() => setCommandOpen(true), [])
  const contextValue = React.useMemo(
    () => ({ setConfig: setHeaderConfig, openPatientSearch }),
    [openPatientSearch],
  )

  return (
    <ShellHeaderContext.Provider value={contextValue}>
      <div ref={shellWrapperRef} className="h-dvh">
        <DashboardShell
          brand={{
            name: "DentalLife",
            description: "Clinic workspace",
            logo: (
              <img
                src="/brand%20assets/logo-no-bg.webp"
                alt="DentalLife"
                width={24}
                height={24}
                className="size-6 shrink-0 rounded-md object-contain"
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
          headingLevel={1}
          headerActions={headerConfig.headerActions}
          filters={headerConfig.filters}
          toolbarActions={headerConfig.toolbarActions}
          sidebarFooter={({ collapsed }) => (
            <DashboardMenu>
              <DashboardMenuTrigger asChild>
                <DashboardButton
                  variant="ghost"
                  size="md"
                  className={cn(
                    "h-auto w-full justify-start gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-(--obsidian-dashboard-shell-muted)",
                    collapsed && "justify-center px-0 py-1",
                  )}
                  aria-label="Account menu"
                  title={collapsed ? (userEmail ?? "Account") : undefined}
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-(--obsidian-dashboard-shell-border) bg-(--obsidian-dashboard-shell-accent-soft) text-[12px] font-semibold uppercase tracking-[0.06em] text-(--obsidian-dashboard-shell-accent)">
                    {accountInitials}
                  </span>
                  {!collapsed && (
                    <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5 leading-tight">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-(--obsidian-dashboard-shell-text-subtle)">
                        Signed in
                      </span>
                      <span className="max-w-full truncate text-[13px] font-medium">
                        {userEmail ?? "Doctor"}
                      </span>
                    </span>
                  )}
                  {!collapsed && (
                    <ChevronUp
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-(--obsidian-dashboard-shell-text-subtle)"
                    />
                  )}
                </DashboardButton>
              </DashboardMenuTrigger>
              <DashboardMenuContent align="start" side="top" className="w-56">
                <DashboardMenuLabel>
                  {userEmail ?? "Signed in"}
                </DashboardMenuLabel>
                <DashboardMenuItem
                  onSelect={() => navigate("/profile")}
                  className="min-h-10 text-[15px]"
                >
                  <User aria-hidden="true" />
                  <span>Profile</span>
                </DashboardMenuItem>
                <DashboardMenuSeparator />
                <DashboardMenuItem
                  onSelect={onSignOut}
                  className="min-h-10 text-[15px] text-(--obsidian-dashboard-shell-danger) data-[highlighted]:text-(--obsidian-dashboard-shell-danger)"
                >
                  <LogOut aria-hidden="true" />
                  <span>Sign out</span>
                </DashboardMenuItem>
              </DashboardMenuContent>
            </DashboardMenu>
          )}
        >
          <Outlet context={{ userRole, userEmail, userName: userFullName }} />
        </DashboardShell>
      </div>

      <CommandDialog
        open={commandOpen}
        onOpenChange={setCommandOpen}
        title="Search patients"
        description="Search patients by name, phone number, or OP number"
      >
        <CommandInput
          placeholder="Search patients by name, phone, or OP No..."
          value={cmdQuery}
          onValueChange={setCmdQuery}
        />
        <CommandList>
          <CommandEmpty>No patient found.</CommandEmpty>
          <CommandGroup
            heading={cmdResults.length > 0 ? "Patients" : undefined}
          >
            {cmdResults.map((p) => (
              <CommandItem
                key={p.id}
                value={`${p.full_name} ${p.op_number} ${p.phone ?? ""}`}
                onSelect={() => {
                  setCommandOpen(false)
                  navigate(`/patients/${p.id}`)
                }}
              >
                <User
                  className="mr-2 size-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="truncate font-medium">{p.full_name}</span>
                <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                  {p.op_number}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </ShellHeaderContext.Provider>
  )
}
