import * as React from "react"
import {
  CalendarDays,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Stethoscope,
  Users,
  X,
} from "lucide-react"
import { cn } from "@/lib/utils"

export type NavKey =
  | "dashboard"
  | "patients"
  | "appointments"
  | "treatments"
  | "doctors"
  | "settings"

interface NavItem {
  key: NavKey
  label: string
  icon: React.ComponentType<{ className?: string }>
}

const NAV_ITEMS: NavItem[] = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "patients", label: "Patients", icon: Users },
  { key: "appointments", label: "Appointments", icon: CalendarDays },
  { key: "treatments", label: "Treatments", icon: ClipboardList },
  { key: "doctors", label: "Doctors & Staff", icon: Stethoscope },
  { key: "settings", label: "Clinic Settings", icon: Settings },
]

interface AppShellProps {
  activeNav: NavKey
  onNavChange?: (key: NavKey) => void
  pageTitle: string
  pageDescription?: string
  headerActions?: React.ReactNode
  children: React.ReactNode
}

export function AppShell({
  activeNav,
  onNavChange,
  pageTitle,
  pageDescription,
  headerActions,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = React.useState(false)
  const [profileOpen, setProfileOpen] = React.useState(false)

  const handleNav = (key: NavKey) => {
    onNavChange?.(key)
    setMobileOpen(false)
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[var(--color-surface)] border-r border-[var(--color-outline-light)]">
      <div>
        {/* Brand Identity */}
        <div className="flex items-center gap-3 border-b border-[var(--color-outline-light)] px-5 py-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-soft)] border border-[var(--color-primary)]/20">
            <span className="font-[var(--font-heading)] text-lg font-bold text-[var(--color-primary)]">
              D
            </span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-[var(--font-heading)] text-base font-bold tracking-tight text-[var(--color-tertiary)]">
                DentalLife
              </span>
              <span
                className="h-1.5 w-1.5 rounded-full bg-[var(--color-accent)]"
                aria-hidden="true"
              />
            </div>
            <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
              Clinic Management
            </p>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex flex-col gap-1 p-3" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const isActive = item.key === activeNav
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleNav(item.key)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-sm font-bold transition-colors cursor-pointer text-left",
                  isActive
                    ? "bg-[var(--color-primary-soft)] text-[var(--color-primary)]"
                    : "text-[var(--color-text-muted)] hover:bg-[var(--color-surface-low)] hover:text-[var(--color-text)]"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>
      </div>

      {/* Sidebar Footer / Clinic Status */}
      <div className="border-t border-[var(--color-outline-light)] p-4">
        <div className="rounded-[var(--radius-md)] bg-[var(--color-surface-low)] px-3.5 py-2.5">
          <p className="text-xs font-bold text-[var(--color-tertiary)]">
            DentalLife Hospital
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--color-text-muted)]">
            OPD Hours: 9:00 AM – 8:00 PM
          </p>
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-[var(--color-background)] text-[var(--color-text)]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-[#34313a]/40 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw]">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-3.5 rounded-[var(--radius-md)] p-1.5 text-[var(--color-text-muted)] hover:bg-[var(--color-surface-low)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 border-b border-[var(--color-outline-light)] bg-[var(--color-surface)]/95 backdrop-blur-sm">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation"
                className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-outline-light)] text-[var(--color-text)] hover:bg-[var(--color-surface-low)] lg:hidden cursor-pointer"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate font-[var(--font-heading)] text-xl font-bold text-[var(--color-tertiary)] sm:text-2xl">
                  {pageTitle}
                </h1>
                {pageDescription && (
                  <p className="truncate text-xs text-[var(--color-text-muted)] sm:text-sm">
                    {pageDescription}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {headerActions}

              {/* User Profile Area */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((prev) => !prev)}
                  className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-transparent px-2.5 py-1.5 text-left transition-colors hover:border-[var(--color-outline-light)] hover:bg-[var(--color-surface-low)] cursor-pointer"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-tertiary-soft)] text-xs font-bold text-[var(--color-tertiary)] border border-[var(--color-outline-light)]">
                    DR
                  </div>
                  <div className="hidden sm:block">
                    <p className="text-xs font-bold leading-tight text-[var(--color-text)]">
                      Dr. Ananya Rao
                    </p>
                    <p className="text-[11px] text-[var(--color-text-muted)]">
                      Chief Dental Surgeon
                    </p>
                  </div>
                </button>

                {profileOpen && (
                  <div className="absolute right-0 mt-2 w-56 rounded-[var(--radius-lg)] border border-[var(--color-outline-light)] bg-[var(--color-surface)] p-1.5 shadow-[var(--shadow-md)] z-40">
                    <div className="border-b border-[var(--color-outline-light)] px-3 py-2">
                      <p className="text-xs font-bold text-[var(--color-text)]">
                        Dr. Ananya Rao
                      </p>
                      <p className="text-[11px] text-[var(--color-text-muted)]">
                        ananya@dentallife.in
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setProfileOpen(false)}
                      className="mt-1 flex w-full items-center gap-2 rounded-[var(--radius-md)] px-3 py-2 text-xs font-semibold text-[var(--color-text)] hover:bg-[var(--color-surface-low)] hover:text-[var(--color-primary)] cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Main Content Container */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  )
}
