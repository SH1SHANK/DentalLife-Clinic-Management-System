import {
  CalendarDays,
  MoonStar,
  RefreshCw,
  Sun,
  Sunrise,
  Sunset,
} from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import {
  CLINIC_TIMEZONE,
  formatMinutes12h,
  getCurrentTimeInKolkata,
  parseTimeToMinutes,
} from "@/shared/lib/date"
import { cn } from "@/shared/lib/utils"
import {
  buildGreeting,
  type GreetingIconKind,
  type TodayDerivation,
} from "../model/today"

const GREETING_ICONS: Record<
  GreetingIconKind,
  { Icon: typeof Sun; tint: string }
> = {
  sunrise: {
    Icon: Sunrise,
    tint: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  },
  sun: {
    Icon: Sun,
    tint: "bg-primary-soft text-primary-hover",
  },
  sunset: {
    Icon: Sunset,
    tint: "bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300",
  },
  moon: {
    Icon: MoonStar,
    tint: "bg-surface-low text-text-muted",
  },
}

function formatUpdatedAt(dataUpdatedAt: number): string {
  const date = new Date(dataUpdatedAt)
  const minutes = parseTimeToMinutes(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: CLINIC_TIMEZONE,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date),
  )
  return formatMinutes12h(minutes)
}

/** Meaningful relative freshness, e.g. "Just updated" / "Updated 3 min ago". */
function formatFreshness(dataUpdatedAt: number, now: Date): string {
  if (dataUpdatedAt <= 0) return "Not updated yet"
  const diffMinutes = Math.max(
    0,
    Math.floor((now.getTime() - dataUpdatedAt) / 60_000),
  )
  if (diffMinutes < 1) return "Just updated"
  if (diffMinutes === 1) return "Updated 1 min ago"
  if (diffMinutes < 60) return `Updated ${diffMinutes} min ago`
  return `Updated ${formatUpdatedAt(dataUpdatedAt)}`
}

function formatUpdatedTooltip(dataUpdatedAt: number): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: CLINIC_TIMEZONE,
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(dataUpdatedAt))
}

export function DashboardGreeting({
  derived,
  now,
  userId,
  fullName,
  designation,
  loading,
  dataUpdatedAt,
  isFetching,
  refreshFailed,
  onRefresh,
  openingMinutes,
  closingMinutes,
  className,
}: {
  derived: TodayDerivation | null
  now: Date
  userId: string | null
  fullName: string | null | undefined
  designation: string | null | undefined
  openingMinutes?: number
  closingMinutes?: number
  loading: boolean
  /** Epoch ms of the last successful snapshot load (0 = none yet). */
  dataUpdatedAt: number
  isFetching: boolean
  refreshFailed: boolean
  onRefresh: () => void
  className?: string
}) {
  const greeting = derived
    ? buildGreeting({
        now,
        derived,
        userId,
        fullName,
        designation,
        openingMinutes,
        closingMinutes,
      })
    : null

  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-x-6 gap-y-2",
        className,
      )}
    >
      <div className="group min-w-0 flex-1 basis-72">
        {greeting ? (
          <div
            key={greeting.category}
            className="flex items-start gap-3.5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200"
          >
            <span
              aria-hidden="true"
              className={cn(
                "mt-0.5 hidden size-11 shrink-0 items-center justify-center rounded-full transition-transform duration-200 ease-[var(--ease-out)] motion-safe:group-hover:-translate-y-px sm:flex",
                GREETING_ICONS[greeting.iconKind].tint,
              )}
            >
              {(() => {
                const Icon = GREETING_ICONS[greeting.iconKind].Icon
                return <Icon className="size-5" />
              })()}
            </span>
            <div className="min-w-0">
              <h1 className="font-heading text-[28px] leading-[1.15] font-medium tracking-[-0.025em] text-foreground sm:text-[30px] @lg:text-[32px]">
                {greeting.greeting}
                {greeting.displayName && (
                  <>
                    ,{" "}
                    <span className="font-semibold">{greeting.displayName}</span>
                  </>
                )}
                .
              </h1>
              <p className="mt-1 line-clamp-2 max-w-2xl text-[15px] leading-6 text-text-muted">
                {greeting.briefing}
              </p>
            </div>
          </div>
        ) : loading ? (
          <div aria-hidden="true" className="flex items-start gap-3.5 pt-1">
            <Skeleton className="hidden size-11 shrink-0 rounded-full sm:block" />
            <div className="space-y-2.5">
              <Skeleton className="h-8 w-64 max-w-full" />
              <Skeleton className="h-4 w-96 max-w-full" />
            </div>
          </div>
        ) : (
          <div>
            <h1 className="font-heading text-[28px] leading-[1.15] font-medium tracking-[-0.025em] text-foreground sm:text-[30px]">
              Today
            </h1>
            <p className="mt-1.5 text-[15px] leading-6 text-text-muted">
              Your day at a glance.
            </p>
          </div>
        )}
      </div>

      <div className="shrink-0">
        <div
          className="flex flex-wrap items-center gap-x-2.5 gap-y-1 @sm:justify-end"
          title={`Clinic time (${CLINIC_TIMEZONE})`}
        >
          <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] leading-5 font-medium text-foreground tabular-nums min-[420px]:text-sm">
            <CalendarDays
              aria-hidden="true"
              className="size-4 shrink-0 text-text-muted"
            />
            <span className="hidden min-[420px]:inline">
              {greeting?.dateLabel ??
                new Intl.DateTimeFormat("en-IN", {
                  timeZone: CLINIC_TIMEZONE,
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                }).format(now)}
            </span>
            <span className="min-[420px]:hidden">
              {new Intl.DateTimeFormat("en-IN", {
                timeZone: CLINIC_TIMEZONE,
                weekday: "short",
                day: "numeric",
                month: "short",
              }).format(now)}
            </span>
          </span>
          <span aria-hidden="true" className="size-1 rounded-full bg-border-strong" />
          <span className="shrink-0 text-[13px] leading-5 font-medium text-foreground tabular-nums min-[420px]:text-sm">
            {greeting?.timeLabel ??
              formatMinutes12h(parseTimeToMinutes(getCurrentTimeInKolkata(now)))}
          </span>
          <span aria-hidden="true" className="hidden h-3.5 w-px bg-border @md:inline-block" />
          <span
            className={cn(
              "hidden text-xs tabular-nums @md:inline",
              refreshFailed ? "text-warning-text" : "text-text-muted",
            )}
          >
            {formatFreshness(dataUpdatedAt, now)}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onRefresh}
            disabled={isFetching}
            aria-label="Refresh today's appointments"
            aria-busy={isFetching || undefined}
            title={
              dataUpdatedAt > 0
                ? `Refresh · last updated ${formatUpdatedTooltip(dataUpdatedAt)}`
                : "Refresh today's appointments"
            }
            className="size-7 text-text-muted transition-colors duration-150 hover:text-foreground"
          >
            <RefreshCw
              aria-hidden="true"
              className={cn("size-3.5", isFetching && "motion-safe:animate-spin")}
            />
          </Button>
        </div>
        {refreshFailed && (
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-text-muted @sm:justify-end">
            <span>Couldn’t refresh — showing older data.</span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isFetching}
              className="rounded-sm font-semibold text-primary underline-offset-4 transition-colors duration-150 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              Retry
            </button>
          </p>
        )}
        <span className="sr-only" role="status">
          {loading ? "Loading today’s schedule" : ""}
        </span>
      </div>
    </div>
  )
}
