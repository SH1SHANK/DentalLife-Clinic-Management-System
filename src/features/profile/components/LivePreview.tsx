import { isReducedMotion } from "@/shared/lib/preferences"
import * as React from "react"
import { BrandLogo } from "@/shared/ui/brand"
import {
  CalendarDays,
  ChevronDown,
  Ellipsis,
  LayoutDashboard,
  Play,
  Search,
  UserRound,
  Users,
} from "lucide-react"
import { notifySuccess } from "@/shared/lib/toast"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { Input } from "@/shared/ui/primitives/input"
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
} from "@/shared/ui/composites"
import {
  isDarkTheme,
  useWorkspacePreferences,
  type AccentId,
} from "@/shared/lib/preferences"
import { cn } from "@/shared/lib/utils"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import { SettingsSwitch } from "./SettingsRow"

const NAV_ITEMS = [
  { id: "today", label: "Today", icon: LayoutDashboard },
  { id: "patients", label: "Patients", icon: Users },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "profile", label: "Profile", icon: UserRound },
] as const

const SAMPLE_ROWS = [
  { initials: "PA", name: "Patient A", op: "2026-0501", status: "Scheduled", variant: "scheduled" as const, seed: "dl-avatar-01" },
  { initials: "PB", name: "Patient B", op: "2026-0502", status: "Completed", variant: "completed" as const, seed: "dl-avatar-09" },
  { initials: "PC", name: "Patient C", op: "2026-0503", status: "Past due", variant: "warning" as const, seed: "dl-avatar-17" },
]

const ACCENT_LABELS: Record<AccentId, string> = {
  blue: "Blue",
  ocean: "Ocean",
  indigo: "Indigo",
  teal: "Teal",
  emerald: "Emerald",
  violet: "Violet",
  rose: "Rose",
  slate: "Graphite",
}

/**
 * Interactive miniature DentalLife workspace (Profile V3): rendered entirely
 * with real design tokens and primitives, so theme, accent, text size,
 * density and motion preferences apply exactly as they do in the app.
 * All data is synthetic and every interaction stays local to the preview.
 */
export function LivePreview() {
  const prefs = useWorkspacePreferences()
  const [navSel, setNavSel] = React.useState<string>("patients")
  const [rowSel, setRowSel] = React.useState(0)
  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [switchOn, setSwitchOn] = React.useState(true)
  const timers = React.useRef<number[]>([])

  React.useEffect(() => {
    const pending = timers.current
    return () => pending.forEach((id) => window.clearTimeout(id))
  }, [])

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms))
  }

  const replay = () => {
    const reduced = isReducedMotion(prefs.motion)
    setDialogOpen(true)
    later(() => setDialogOpen(false), reduced ? 450 : 1300)
    later(() => notifySuccess("Preview: appointment booked."), reduced ? 700 : 1700)
  }

  const densityPad =
    prefs.density === "compact"
      ? "py-1.5"
      : prefs.density === "balanced"
        ? "py-2"
        : prefs.density === "spacious"
          ? "py-3.5"
          : "py-2.5"
  const navPad = prefs.density === "spacious" ? "py-2" : prefs.density === "compact" ? "py-1" : "py-1.5"

  const themeLabel =
    prefs.theme === "system" ? `System (${isDarkTheme("system") ? "Dark" : "Light"} now)` : prefs.theme === "dark" ? "Dark" : "Light"
  const textLabel =
    prefs.textSize === "small"
      ? "Small text"
      : prefs.textSize === "large"
        ? "Large text"
        : prefs.textSize === "xlarge"
          ? "Extra large text"
          : "Standard text"
  const densityLabel = prefs.density[0].toUpperCase() + prefs.density.slice(1)
  const motionLabel = prefs.motion === "full" ? "Full motion" : prefs.motion === "reduced" ? "Reduced motion" : "System motion"

  return (
    <section aria-label="Live appearance preview" className="overflow-hidden rounded-xl border border-border bg-surface shadow-elev-1">
      {/* Mobile preview: the actual phone interface (app bar, search,
          stats, rows, command bar + bottom navigation) — no sidebar. */}
      <div className="sm:hidden">
        <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
          <BrandLogo variant="emblem" decorative className="size-5 shrink-0" />
          <p className="min-w-0 flex-1 truncate text-sm font-semibold capitalize">{navSel}</p>
          <Button type="button" size="sm" className="h-7 shrink-0 px-2 text-xs" tabIndex={-1} aria-hidden="true">
            New patient
          </Button>
        </div>
        <div className="p-3">
          <div className="flex h-9 items-center gap-1.5 rounded-full border border-border bg-input-bg px-3 text-xs text-text-muted">
            <Search aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">Search patients or actions…</span>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-border bg-surface-low/60 px-2.5 py-2">
              <p className="flex items-center gap-1 text-[11px] font-medium text-text-muted">
                <Users aria-hidden="true" className="size-3" /> Total patients
              </p>
              <p className="font-heading text-base leading-5 font-semibold tabular-nums">128</p>
            </div>
            <div className="rounded-lg border border-border bg-surface-low/60 px-2.5 py-2">
              <p className="flex items-center gap-1 text-[11px] font-medium text-text-muted">
                <CalendarDays aria-hidden="true" className="size-3" /> Today
              </p>
              <p className="font-heading text-base leading-5 font-semibold tabular-nums">6</p>
            </div>
          </div>
          <ul className="mt-2.5 divide-y divide-border-subtle rounded-lg border border-border" aria-label="Sample patient rows">
            {SAMPLE_ROWS.map((row, index) => (
              <li key={row.op}>
                <button
                  type="button"
                  aria-pressed={rowSel === index}
                  onClick={() => setRowSel(index)}
                  className={cn(
                    "flex w-full items-center gap-2 px-2.5 text-left transition-colors duration-[var(--motion-press)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    densityPad,
                    rowSel === index ? "bg-primary-soft/70" : "hover:bg-hover-subtle",
                  )}
                >
                  <DicebearAvatar seed={row.seed} name={row.name} className="size-7 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">{row.name}</span>
                    <span className="block text-[11px] text-text-muted tabular-nums">{row.op}</span>
                  </span>
                  <Badge variant={row.variant} className="shrink-0 text-[10px]">
                    {row.status}
                  </Badge>
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2.5">
            <label htmlFor="live-preview-name-mobile" className="text-[11px] font-medium text-text-muted">
              Patient name
            </label>
            <Input id="live-preview-name-mobile" defaultValue="Aarav Sharma" className="mt-1 h-8 text-xs" />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border-subtle pt-2.5">
            <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => setDialogOpen(true)}>
              Dialog
            </Button>
            <Button type="button" variant="secondary" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={replay}>
              <Play aria-hidden="true" className="size-3" /> Replay animation
            </Button>
            <span className="ml-auto flex items-center gap-2">
              <span className="text-[11px] text-text-muted">Vibration</span>
              <SettingsSwitch label="Sample vibration toggle" checked={switchOn} onCheckedChange={setSwitchOn} />
            </span>
          </div>
        </div>
        <div className="border-t border-border bg-surface-nav px-3 pt-2 pb-2.5">
          <div className="flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-[11px] text-text-muted">
            <Search aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">Search patients or actions…</span>
          </div>
          <nav aria-label="Preview mobile navigation" className="mt-1.5 grid grid-cols-4">
            {NAV_ITEMS.slice(0, 3).map((item) => {
              const Icon = item.icon
              const active = navSel === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setNavSel(item.id)}
                  className={cn(
                    "flex flex-col items-center gap-0.5 py-1 text-[11px] font-medium outline-none transition-colors duration-[var(--motion-press)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    active ? "text-primary-hover" : "text-text-muted hover:text-text",
                  )}
                >
                  <span
                    className={cn(
                      "flex items-center justify-center rounded-full px-3 py-0.5",
                      active && "bg-primary-soft",
                    )}
                  >
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  {item.label}
                </button>
              )
            })}
            <span
              aria-hidden="true"
              className="flex flex-col items-center gap-0.5 py-1 text-[11px] font-medium text-text-muted"
            >
              <span className="flex items-center justify-center rounded-full px-3 py-0.5">
                <Ellipsis className="size-4" />
              </span>
              More
            </span>
          </nav>
        </div>
      </div>

      <div className="hidden sm:flex">
        {/* Miniature sidebar */}
        <aside className="w-[31%] min-w-[104px] shrink-0 border-r border-border bg-surface-nav p-2">
          <div className="flex items-center gap-1.5 px-1 py-1">
            <BrandLogo variant="compact" className="w-24 max-w-full" />
          </div>
          <nav aria-label="Preview navigation" className="mt-2 flex flex-col gap-0.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon
              const active = navSel === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setNavSel(item.id)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-2 text-left text-xs transition-colors duration-[var(--motion-press)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    navPad,
                    active
                      ? "bg-primary-soft font-semibold text-primary-hover"
                      : "text-text-muted hover:bg-hover-subtle hover:text-text",
                  )}
                >
                  <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                  {item.label}
                </button>
              )
            })}
          </nav>
        </aside>

        {/* Miniature workspace */}
        <div className="min-w-0 flex-1 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm font-semibold capitalize">{navSel}</p>
            <Button type="button" size="sm" className="h-7 shrink-0 px-2 text-xs" tabIndex={-1} aria-hidden="true">
              New patient
            </Button>
          </div>
          <div className="mt-2 flex h-8 items-center gap-1.5 rounded-md border border-border bg-input-bg px-2 text-xs text-text-muted">
            <Search aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">Search patients…</span>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-border bg-surface-low/60 px-2.5 py-2">
              <p className="flex items-center gap-1 text-[11px] font-medium text-text-muted">
                <Users aria-hidden="true" className="size-3" /> Total patients
              </p>
              <p className="font-heading text-base leading-5 font-semibold tabular-nums">128</p>
            </div>
            <div className="rounded-lg border border-border bg-surface-low/60 px-2.5 py-2">
              <p className="flex items-center gap-1 text-[11px] font-medium text-text-muted">
                <CalendarDays aria-hidden="true" className="size-3" /> Today
              </p>
              <p className="font-heading text-base leading-5 font-semibold tabular-nums">6</p>
            </div>
          </div>

          <ul className="mt-2.5 divide-y divide-border-subtle rounded-lg border border-border" aria-label="Sample patient rows">
            {SAMPLE_ROWS.map((row, index) => (
              <li key={row.op}>
                <button
                  type="button"
                  aria-pressed={rowSel === index}
                  onClick={() => setRowSel(index)}
                  className={cn(
                    "flex w-full items-center gap-2 px-2.5 text-left transition-colors duration-[var(--motion-press)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    densityPad,
                    rowSel === index ? "bg-primary-soft/70" : "hover:bg-hover-subtle",
                  )}
                >
                  <DicebearAvatar seed={row.seed} name={row.name} className="size-7 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">{row.name}</span>
                    <span className="block text-[11px] text-text-muted tabular-nums">{row.op}</span>
                  </span>
                  <Badge variant={row.variant} className="shrink-0 text-[10px]">
                    {row.status}
                  </Badge>
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-2.5">
            <label htmlFor="live-preview-name" className="text-[11px] font-medium text-text-muted">
              Patient name
            </label>
            <Input id="live-preview-name" defaultValue="Aarav Sharma" className="mt-1 h-8 text-xs" />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border-subtle pt-2.5">
            <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => setDialogOpen(true)}>
              Dialog
            </Button>
            <Menu>
              <MenuTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs">
                  Menu <ChevronDown aria-hidden="true" className="size-3" />
                </Button>
              </MenuTrigger>
              <MenuContent align="start" className="w-44 p-1.5">
                <MenuItem className="min-h-9 text-xs" onSelect={() => notifySuccess("Preview: view record.")}>
                  View record
                </MenuItem>
                <MenuItem className="min-h-9 text-xs" onSelect={() => notifySuccess("Preview: book appointment.")}>
                  Book appointment
                </MenuItem>
                <MenuItem className="min-h-9 text-xs" onSelect={() => notifySuccess("Preview: copied.")}>
                  Copy OP number
                </MenuItem>
              </MenuContent>
            </Menu>
            <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => notifySuccess("Preview notification.")}>
              Notify
            </Button>
            <Button type="button" variant="secondary" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={replay}>
              <Play aria-hidden="true" className="size-3" /> Replay animation
            </Button>
            <span className="ml-auto flex items-center gap-2">
              <span className="text-[11px] text-text-muted">Vibration</span>
              <SettingsSwitch label="Sample vibration toggle" checked={switchOn} onCheckedChange={setSwitchOn} />
            </span>
          </div>
        </div>
      </div>

      <p className="border-t border-border-subtle bg-surface-low/50 px-3 py-2 text-center text-xs text-text-muted tabular-nums">
        {themeLabel} · {ACCENT_LABELS[prefs.accent]} accent · {textLabel} · {densityLabel} density · {motionLabel}
      </p>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent mobileSheet className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Book appointment</DialogTitle>
            <DialogDescription>Sample dialog — interactions here never touch real records.</DialogDescription>
          </DialogHeader>
          <p className="text-sm text-text-muted">
            Selected: <span className="font-medium text-text">{SAMPLE_ROWS[rowSel].name}</span> ({SAMPLE_ROWS[rowSel].op})
          </p>
          <DialogFooter>
            <Button type="button" variant="ghost" size="sm" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setDialogOpen(false)
                notifySuccess("Preview: appointment booked.")
              }}
            >
              Book
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
