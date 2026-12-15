import {
  CalendarDays,
  LayoutDashboard,
  Users,
  type LucideIcon,
} from "lucide-react"
import type {
  AccentId,
  CalendarDefaultView,
  Density,
  LandingPage,
  ThemeMode,
} from "@/shared/lib/preferences"
import { cn } from "@/shared/lib/utils"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"

/**
 * Scope-limited miniature Today preview for onboarding Chapter 04.
 *
 * Scoping notes (verified against src/shared/styles/index.css):
 * - Accent: `data-accent` on this root scopes the `--color-primary*`
 *   ramp to the preview via the plain `[data-accent="…"]` rules.
 * - Theme: the workspace setter themes the whole document (intended —
 *   the onboarding surface re-themes live). This root additionally
 *   carries a scoped `dark` class when the effective theme is dark so
 *   the `.dark[data-accent="…"]` ramp also applies inside the preview.
 * - Density: `data-density` here + `data-slot="shell-nav-item"` rows
 *   reuse the app's exact CSS heights (compact/balanced/spacious;
 *   comfortable leaves the attribute off, matching the app default).
 *   Appointment-row padding mirrors the density via local classes —
 *   the preview does not gain density-scoped form-control heights.
 * - Text size: deliberately no attribute here. The app rule is
 *   `html[data-text-size]`, so a scoped attribute would be inert;
 *   rem-based preview type honestly inherits the root font scaling.
 *
 * Static and illustrative: no focusable elements, exposed to AT as a
 * single labelled image whose label carries the current choices.
 */

const ACCENT_LABELS: Record<AccentId, string> = {
  blue: "DentalLife Blue",
  ocean: "Ocean",
  indigo: "Indigo",
  teal: "Teal",
  emerald: "Emerald",
  violet: "Violet",
  rose: "Rose",
  slate: "Graphite",
}

const NAV_ITEMS: { id: LandingPage; label: string; icon: LucideIcon }[] = [
  { id: "today", label: "Today", icon: LayoutDashboard },
  { id: "patients", label: "Patients", icon: Users },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
]

const SAMPLE_ROWS = [
  { name: "Patient A", op: "2026-0501", reason: "Check-up", time: "10:30", seed: "dl-avatar-01" },
  { name: "Patient B", op: "2026-0502", reason: "Cleaning", time: "11:15", seed: "dl-avatar-09" },
] as const

const CALENDAR_LABELS: Record<CalendarDefaultView, string> = {
  day: "Day view",
  week: "Week view",
  month: "Month view",
  agenda: "Agenda view",
}

export interface PersonalizePreviewProps {
  accent: AccentId
  density: Density
  landingPage: LandingPage
  calendarView: CalendarDefaultView | null
  theme: ThemeMode
  /** Effective darkness (theme resolved against the OS), from isDarkTheme(). */
  dark: boolean
}

export function PersonalizePreview({
  accent,
  density,
  landingPage,
  calendarView,
  theme,
  dark,
}: PersonalizePreviewProps) {
  const densityPad =
    density === "compact"
      ? "py-1.5"
      : density === "balanced"
        ? "py-2"
        : density === "spacious"
          ? "py-3.5"
          : "py-2.5"

  const calendarText = calendarView ? CALENDAR_LABELS[calendarView] : "Automatic view"
  const accentLabel = ACCENT_LABELS[accent]
  const densityLabel = density[0].toUpperCase() + density.slice(1)
  const themeText =
    theme === "system" ? `System (${dark ? "Dark" : "Light"} now)` : dark ? "Dark" : "Light"
  const summary = `${themeText} appearance, ${accentLabel} accent, ${densityLabel} density, ${calendarText}`

  return (
    <div
      role="img"
      aria-label={`Preview of Today with ${summary} applied`}
      data-accent={accent}
      data-density={density === "comfortable" ? undefined : density}
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-surface shadow-elev-1",
        dark && "dark",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-3 py-2">
        <p className="text-sm font-semibold">Today</p>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-primary-hover tabular-nums transition-colors duration-[var(--motion-press)] ease-[var(--ease-out)]">
          <CalendarDays aria-hidden="true" className="size-3" />
          {calendarText}
        </span>
      </div>

      <div className="space-y-0.5 px-2 py-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const active = item.id === landingPage
          return (
            <div
              key={item.id}
              data-slot="shell-nav-item"
              className={cn(
                "flex h-10 items-center gap-2 rounded-md px-2 text-[13px] font-medium transition-colors duration-[var(--motion-press)] ease-[var(--ease-out)]",
                active ? "bg-primary-soft text-primary-hover" : "text-text-muted",
              )}
            >
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              {item.label}
              {active && <span className="ml-auto text-[11px] font-medium">Start</span>}
            </div>
          )
        })}
      </div>

      <div className="border-t border-border-subtle px-3 py-1.5">
        <div className="flex items-center gap-2 py-1">
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-primary transition-colors duration-[var(--motion-press)] ease-[var(--ease-out)]"
          />
          <span
            aria-hidden="true"
            className="h-px flex-1 bg-primary/50 transition-colors duration-[var(--motion-press)] ease-[var(--ease-out)]"
          />
          <span className="text-[11px] font-semibold text-primary-hover tabular-nums transition-colors duration-[var(--motion-press)] ease-[var(--ease-out)]">
            Now
          </span>
        </div>
        {SAMPLE_ROWS.map((row) => (
          <div key={row.op} className={cn("flex items-center gap-2.5", densityPad)}>
            <DicebearAvatar seed={row.seed} name={row.name} className="size-8 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{row.name}</span>
              <span className="block truncate text-[11px] text-text-muted tabular-nums">
                OP {row.op} · {row.reason}
              </span>
            </span>
            <span className="shrink-0 text-[13px] font-semibold tabular-nums">{row.time}</span>
          </div>
        ))}
      </div>

      <p className="border-t border-border-subtle bg-surface-low/50 px-3 py-2 text-center text-[11px] text-text-muted tabular-nums">
        {summary}
      </p>
    </div>
  )
}
