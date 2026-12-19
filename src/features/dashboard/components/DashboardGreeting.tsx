import {
  CalendarDays,
  MoonStar,
  RefreshCw,
  Sun,
  Sunrise,
  Sunset,
} from "lucide-react"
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
  { Icon: typeof Sun; badge: string }
> = {
  sunrise: {
    Icon: Sunrise,
    badge:
      "border-warning/25 bg-warning-soft/75 text-warning-text dark:border-warning/30 dark:bg-warning-soft",
  },
  sun: {
    Icon: Sun,
    badge:
      "border-primary/20 bg-primary-soft/80 text-primary-hover dark:border-primary/30 dark:bg-primary-soft",
  },
  sunset: {
    Icon: Sunset,
    badge:
      "border-warning/25 bg-warning-soft/75 text-warning-text dark:border-warning/30 dark:bg-warning-soft",
  },
  moon: {
    Icon: MoonStar,
    badge:
      "border-border bg-surface text-text-muted dark:border-border-standard dark:bg-surface",
  },
}

function briefingDotTone(category: string): string {
  if (category === "overdue" || category === "documentation-outstanding") {
    return "bg-warning ring-warning/20"
  }
  if (
    category === "scheduled-now" ||
    category === "approaching" ||
    category === "busy-day" ||
    category === "one-remaining" ||
    category === "multiple-remaining" ||
    category === "first-later"
  ) {
    return "bg-primary ring-primary/15"
  }
  if (category === "clear-schedule" || category === "all-completed") {
    return "bg-success ring-success/15"
  }
  return "bg-border-strong ring-border-subtle"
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

/** Meaningful relative freshness, e.g. "Updated now" / "Updated 3 min ago". */
function formatFreshness(dataUpdatedAt: number, now: Date): string {
  if (dataUpdatedAt <= 0) return "Not updated yet"
  const diffMinutes = Math.max(
    0,
    Math.floor((now.getTime() - dataUpdatedAt) / 60_000),
  )
  if (diffMinutes < 1) return "Updated now"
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

  const dateLong =
    greeting?.dateLabel ??
    new Intl.DateTimeFormat("en-IN", {
      timeZone: CLINIC_TIMEZONE,
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(now)
  const dateShort = new Intl.DateTimeFormat("en-IN", {
    timeZone: CLINIC_TIMEZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(now)
  const timeText =
    greeting?.timeLabel ??
    formatMinutes12h(parseTimeToMinutes(getCurrentTimeInKolkata(now)))
  const freshnessText =
    isFetching && dataUpdatedAt <= 0
      ? "Syncing…"
      : isFetching
        ? "Updating…"
        : refreshFailed
          ? "Retry sync"
          : formatFreshness(dataUpdatedAt, now)

  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-x-6 gap-y-3 @lg:items-center",
        className,
      )}
    >
      <div className="min-w-0 flex-1 basis-[20rem]">
        {greeting ? (
          <div
            key={greeting.category}
            className="flex items-start gap-3 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200"
          >
            <span
              aria-hidden="true"
              className={cn(
                "mt-0.5 hidden size-10 shrink-0 items-center justify-center rounded-xl border shadow-elev-1 sm:flex",
                GREETING_ICONS[greeting.iconKind].badge,
              )}
            >
              {(() => {
                const Icon = GREETING_ICONS[greeting.iconKind].Icon
                return <Icon className="size-[18px]" />
              })()}
            </span>
            <div className="min-w-0">
              <h1 className="font-heading text-[24px] leading-[1.12] font-medium tracking-[-0.025em] text-balance text-foreground sm:text-[27px] @lg:text-[29px]">
                {greeting.greeting}
                {greeting.displayName && (
                  <>
                    ,{" "}
                    <span className="font-semibold text-foreground">
                      {greeting.displayName}
                    </span>
                  </>
                )}
                .
              </h1>
              <p className="mt-1 flex items-start gap-2 text-sm leading-5 text-foreground/80">
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-[7px] size-1.5 shrink-0 rounded-full ring-[3px]",
                    briefingDotTone(greeting.category),
                  )}
                />
                <span className="line-clamp-2 max-w-xl [text-wrap:pretty]">{greeting.briefing}</span>
              </p>
            </div>
          </div>
        ) : loading ? (
          <div aria-hidden="true" className="flex items-start gap-3">
            <Skeleton className="mt-0.5 hidden size-10 shrink-0 rounded-xl sm:block" />
            <div className="space-y-2">
              <Skeleton className="h-7 w-56 max-w-full" />
              <Skeleton className="h-4 w-80 max-w-full" />
            </div>
          </div>
        ) : (
          <div>
            <h1 className="font-heading text-[24px] leading-[1.12] font-medium tracking-[-0.025em] text-foreground sm:text-[27px] @lg:text-[29px]">
              Today
            </h1>
            <p className="mt-1 text-sm leading-5 text-foreground/80">
              Your day at a glance.
            </p>
          </div>
        )}
      </div>

      <div className="w-full max-w-full shrink-0 sm:w-auto">
        <div className="flex w-full max-w-full flex-wrap items-center justify-between gap-1.5 rounded-xl border border-border bg-gradient-to-b from-surface to-surface-low/50 p-1 shadow-elev-1 sm:inline-flex sm:w-auto">
          <div
            className="flex items-center gap-1.5 px-2.5 py-1.5 sm:gap-2 sm:px-3"
            title={`Clinic time (${CLINIC_TIMEZONE})`}
          >
            <CalendarDays
              aria-hidden="true"
              className="size-4 shrink-0 text-primary-hover"
            />
            <span className="hidden text-[13px] leading-4 font-medium whitespace-nowrap text-foreground min-[460px]:inline">
              {dateLong}
            </span>
            <span className="text-[13px] leading-4 font-medium whitespace-nowrap text-foreground min-[460px]:hidden">
              {dateShort}
            </span>
            <span aria-hidden="true" className="h-4 w-px bg-border" />
            <span className="font-heading text-sm leading-4 font-semibold tracking-[-0.015em] whitespace-nowrap text-foreground tabular-nums">
              {timeText}
            </span>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isFetching}
            aria-label={
              refreshFailed
                ? "Couldn't refresh today's appointments. Activate to retry."
                : "Refresh today's appointments"
            }
            aria-busy={isFetching || undefined}
            title={
              refreshFailed
                ? "Couldn't refresh — showing older data. Click to retry."
                : dataUpdatedAt > 0
                  ? `Refresh schedule · Last updated ${formatUpdatedTooltip(dataUpdatedAt)}`
                  : "Refresh today's appointments"
            }
            className={cn(
              "group inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap tabular-nums transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98] disabled:cursor-default disabled:opacity-75 motion-reduce:active:scale-100 pointer-coarse:min-h-9",
              refreshFailed
                ? "border-warning/35 bg-warning-soft text-warning-text hover:bg-warning-soft/80"
                : "border-border-subtle bg-surface-low/80 text-foreground/75 hover:border-border-standard hover:bg-hover-subtle hover:text-foreground",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "size-1.5 shrink-0 rounded-full",
                isFetching
                  ? "bg-primary motion-safe:animate-pulse"
                  : refreshFailed
                    ? "bg-warning"
                    : dataUpdatedAt > 0
                      ? "bg-success"
                      : "bg-border-strong",
              )}
            />
            <span>{freshnessText}</span>
            <RefreshCw
              aria-hidden="true"
              className={cn(
                "size-3.5 shrink-0 transition-transform duration-200 ease-[var(--ease-out)]",
                isFetching
                  ? "text-primary motion-safe:animate-spin"
                  : refreshFailed
                    ? "text-warning-text"
                    : "text-text-muted group-hover:text-foreground motion-safe:group-hover:rotate-45",
              )}
            />
          </button>
        </div>
        <span className="sr-only" role="status">
          {loading
            ? "Loading today’s schedule"
            : refreshFailed
              ? "Couldn’t refresh — showing older data."
              : ""}
        </span>
      </div>
    </div>
  )
}
