import * as React from "react"
import { CalendarDays, ChevronUp, LogOut, Settings, ShieldCheck, User, Users } from "lucide-react"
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
  DashboardMenuTrigger,
  DashboardShell,
  type DashboardShellNavSection,
} from "@/components/block/dashboard-shell"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { supabase } from "@/lib/supabase"

const SIDEBAR_WIDTH_KEY = "dentallife:sidebar-width"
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
  null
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
  userRole?: "super_admin" | "admin" | "staff"
  onSignOut: () => void
}

export function ShellLayout({ userEmail, userRole = "staff", onSignOut }: ShellLayoutProps) {
  const isAdminOrAbove = userRole === "super_admin" || userRole === "admin"
  const navigation = React.useMemo<DashboardShellNavSection[]>(() => {
    const sections: DashboardShellNavSection[] = [
      {
        id: "clinic",
        title: "Practice",
        items: [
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
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false)
  const [headerConfig, setHeaderConfig] = React.useState<ShellHeaderConfig>({
    title: "DentalLife",
  })

  const [commandOpen, setCommandOpen] = React.useState(false)
  const [cmdQuery, setCmdQuery] = React.useState("")
  const [cmdResults, setCmdResults] = React.useState<QuickPatientResult[]>([])

  const activeItemId = location.pathname.startsWith("/calendar")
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
    if (!commandOpen || !supabase) return
    let active = true
    const timer = window.setTimeout(async () => {
      const q = cmdQuery.trim()
      let req = supabase!
        .from("patients")
        .select("id, op_number, full_name, phone")
        .is("archived_at", null)
        .order("updated_at", { ascending: false })
        .limit(12)

      if (q) {
        const stripped = q.replace(/[\s\-]/g, "")
        req = req.or(
          `full_name.ilike.%${q}%,op_number.ilike.%${stripped}%,phone.ilike.%${stripped}%,phone_secondary.ilike.%${stripped}%`
        )
      }
      const { data } = await req
      if (active && data) {
        setCmdResults(data as QuickPatientResult[])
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
      "section .obsidian-dashboard-shell-scroll"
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
      "section .obsidian-dashboard-shell-scroll"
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
    [openPatientSearch]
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
          onSidebarCollapsedChange={setSidebarCollapsed}
          onSidebarWidthChange={writeStoredSidebarWidth}
          title={headerConfig.title}
          headingLevel={1}
          headerActions={headerConfig.headerActions}
          filters={headerConfig.filters}
          toolbarActions={headerConfig.toolbarActions}
          sidebarFooter={
            <DashboardMenu>
              <DashboardMenuTrigger asChild>
                <DashboardButton
                  variant="ghost"
                  size="md"
                  className={sidebarCollapsed ? "size-11 justify-center p-0 text-(--obsidian-dashboard-shell-foreground)" : "h-14 min-h-14 w-full justify-between px-2 text-(--obsidian-dashboard-shell-foreground)"}
                  aria-label="Account menu"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-[var(--obsidian-dashboard-shell-muted)] text-(--obsidian-dashboard-shell-icon)">
                      <User className="size-4" aria-hidden="true" />
                    </span>
                    {!sidebarCollapsed && <span className="flex min-w-0 flex-col items-start leading-tight">
                      <span className="text-xs text-(--obsidian-dashboard-shell-text-muted)">Signed in</span>
                      <span className="max-w-full truncate text-sm font-medium">{userEmail ?? "Doctor"}</span>
                    </span>}
                  </span>
                  {!sidebarCollapsed && <ChevronUp
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-(--obsidian-dashboard-shell-text-muted)"
                  />}
                </DashboardButton>
              </DashboardMenuTrigger>
              <DashboardMenuContent align="start" side="top" className="w-48">
                <DashboardMenuItem
                  onSelect={onSignOut}
                  className="text-(--obsidian-dashboard-shell-danger) data-[highlighted]:text-(--obsidian-dashboard-shell-danger)"
                >
                  <LogOut aria-hidden="true" />
                  <span>Sign out</span>
                </DashboardMenuItem>
              </DashboardMenuContent>
            </DashboardMenu>
          }
        >
          <Outlet />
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
          <CommandGroup heading="Patients">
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
