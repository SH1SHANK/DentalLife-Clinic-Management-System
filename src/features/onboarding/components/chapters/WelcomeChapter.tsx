import * as React from "react"
import { CalendarDays, LayoutDashboard, ShieldCheck, User, Users } from "lucide-react"
import { useAuth } from "@/features/auth"
import { getStatusMeta } from "@/features/appointments"
import { useWorkspacePreferences } from "@/shared/lib/preferences"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import { cn } from "@/shared/lib/utils"

/**
 * Chapter 1 — Welcome. "The day assembles itself": skeleton fragments
 * resolve, in sequence, into a static composition of real Today
 * primitives (sidebar sliver, Next-up row, overview figure, schedule
 * pills). Purely decorative and aria-hidden; skippable at any moment
 * because the layout controls are never disabled by the assembly.
 */
const STAGE_TIMES_MS = [220, 470, 720, 920] as const

function useAssemblyStage(): number {
  const prefs = useWorkspacePreferences()
  const [reducedMotion] = React.useState(
    () =>
      prefs.motion === "reduced" ||
      (typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches),
  )
  const [stage, setStage] = React.useState(reducedMotion ? 4 : 0)
  React.useEffect(() => {
    if (reducedMotion) return
    const timers = STAGE_TIMES_MS.map((delay, index) =>
      window.setTimeout(() => setStage(index + 1), delay),
    )
    return () => {
      for (const timer of timers) window.clearTimeout(timer)
    }
  }, [reducedMotion])
  return stage
}

const HEADLINE_CLASS =
  "font-heading text-4xl leading-[1.08] font-bold tracking-[-0.02em] focus:outline-none sm:text-5xl"

function NextUpRow({ resolved }: { resolved: boolean }) {
  if (!resolved) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-3">
        <Skeleton className="size-11 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Skeleton className="h-4 w-32 max-w-full" />
          <Skeleton className="h-3.5 w-24 max-w-full" />
        </div>
        <Skeleton className="h-4 w-10 shrink-0" />
      </div>
    )
  }
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-3 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-[var(--motion-dialog)]">
      <DicebearAvatar seed="dl-avatar-07" name="Aarav Sharma" className="size-11 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">Aarav Sharma</p>
        <p className="truncate text-xs text-text-muted tabular-nums">OP 1042 · Check-up</p>
      </div>
      <p className="shrink-0 text-sm font-semibold text-foreground tabular-nums">10:30</p>
    </div>
  )
}

function SidebarSliver({ resolved }: { resolved: boolean }) {
  const { can } = useAuth()
  const items = [
    { label: "Today", icon: LayoutDashboard, active: true },
    { label: "Patients", icon: Users, active: false },
    { label: "Calendar", icon: CalendarDays, active: false },
    { label: "Profile", icon: User, active: false },
    ...(can("team.view")
      ? [{ label: "Team & Access", icon: ShieldCheck, active: false }]
      : []),
  ]
  if (!resolved) {
    return (
      <div aria-hidden="true" className="hidden w-36 shrink-0 space-y-2 rounded-xl border border-border bg-surface p-2.5 md:block">
        <Skeleton className="h-8 w-full rounded-md" />
        <Skeleton className="h-8 w-full rounded-md" />
        <Skeleton className="h-8 w-full rounded-md" />
        <Skeleton className="h-8 w-full rounded-md" />
      </div>
    )
  }
  return (
    <div className="hidden w-36 shrink-0 rounded-xl border border-border bg-surface p-2.5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-[var(--motion-dialog)] md:block">
      <ul className="space-y-1">
        {items.map((item) => (
          <li
            key={item.label}
            className={cn(
              "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium",
              item.active
                ? "bg-primary-soft text-primary-hover"
                : "text-text-muted",
            )}
          >
            <item.icon aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function OverviewFragment({ resolved }: { resolved: boolean }) {
  if (!resolved) {
    return (
      <div className="rounded-xl border border-border bg-surface p-4">
        <Skeleton className="h-3.5 w-28" />
        <Skeleton className="mt-3 h-8 w-24" />
        <Skeleton className="mt-2.5 h-1.5 w-full rounded-full" />
        <div className="mt-3 flex gap-3">
          <Skeleton className="h-6 flex-1" />
          <Skeleton className="h-6 flex-1" />
          <Skeleton className="h-6 flex-1" />
        </div>
      </div>
    )
  }
  const segments = [
    { key: "completed", count: 3, style: { backgroundColor: "var(--status-completed-fg)" } },
    { key: "remaining", count: 4, style: { backgroundColor: "var(--color-primary)" } },
    { key: "cancelled", count: 1, style: { backgroundColor: "var(--status-cancelled-fg)" } },
  ]
  const metrics = [
    { label: "Completed", value: 3 },
    { label: "Remaining", value: 4 },
    { label: "Cancelled", value: 1 },
  ]
  return (
    <div className="rounded-xl border border-border bg-surface p-4 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-[var(--motion-dialog)]">
      <p className="text-[13px] leading-5 font-semibold text-foreground">Today’s overview</p>
      <div className="mt-2 flex items-baseline gap-2.5">
        <span className="font-heading text-[28px] leading-8 font-semibold tracking-[-0.02em] text-foreground tabular-nums">
          3<span className="text-text-muted"> / 8</span>
        </span>
        <span className="text-[13px] leading-5 text-text-muted">Appointments completed</span>
      </div>
      <div className="mt-2.5 flex h-1.5 w-full overflow-hidden rounded-full bg-surface-high">
        {segments.map((segment) => (
          <span
            key={segment.key}
            className="h-full"
            style={{ width: `${(segment.count / 8) * 100}%`, ...segment.style }}
          />
        ))}
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2">
        {metrics.map((metric) => (
          <div key={metric.label}>
            <dd className="font-heading text-lg leading-6 font-semibold text-foreground tabular-nums">
              {metric.value}
            </dd>
            <dt className="text-[11px] leading-4 font-medium tracking-[0.04em] text-text-muted">
              {metric.label}
            </dt>
          </div>
        ))}
      </dl>
    </div>
  )
}

function SchedulePills({ resolved }: { resolved: boolean }) {
  if (!resolved) {
    return (
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-7 w-40 rounded-full" />
        <Skeleton className="h-7 w-36 rounded-full" />
      </div>
    )
  }
  const pills = [
    { status: "scheduled" as const, time: "10:30", name: "Aarav Sharma" },
    { status: "completed" as const, time: "09:15", name: "Meera Nair" },
  ]
  return (
    <div className="flex flex-wrap gap-2 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-[var(--motion-dialog)]">
      {pills.map((pill) => {
        const meta = getStatusMeta(pill.status)
        return (
          <span
            key={pill.time}
            className="inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium tabular-nums"
            style={{ backgroundColor: meta.bg, color: meta.fg }}
          >
            <span aria-hidden="true" className={cn("size-1.5 rounded-full", meta.dot)} />
            {pill.time} · {pill.name}
          </span>
        )
      })}
    </div>
  )
}

export function WelcomeChapter() {
  const stage = useAssemblyStage()
  return (
    <div className="grid items-center gap-8 pt-6 md:grid-cols-[minmax(0,1fr)_minmax(320px,400px)] md:gap-10">
      <div className="min-w-0">
        <h1
          data-onboarding-heading
          tabIndex={-1}
          className={HEADLINE_CLASS}
        >
          <span className="block text-foreground">Welcome to a better-organized</span>
          <span className="block text-text-muted">clinic day.</span>
        </h1>
        <p className="mt-4 max-w-md text-base leading-relaxed text-text-muted">
          Your appointments, patients and visits — connected in one calm workspace.
        </p>
      </div>

      {/* Mobile: a single Next-up fragment. */}
      <div aria-hidden="true" className="min-w-0 md:hidden">
        <p className="mb-2 text-[13px] leading-5 font-semibold text-foreground">Next up</p>
        <NextUpRow resolved={stage >= 2} />
      </div>

      {/* Assembled Today fragment (desktop). */}
      <div aria-hidden="true" className="hidden min-w-0 md:block">
        <div className="rounded-xl border border-border bg-background p-3">
          <div className="flex gap-3">
            <SidebarSliver resolved={stage >= 1} />
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <p className="mb-2 text-[13px] leading-5 font-semibold text-foreground">Next up</p>
                <NextUpRow resolved={stage >= 2} />
              </div>
              <OverviewFragment resolved={stage >= 3} />
              <SchedulePills resolved={stage >= 4} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
