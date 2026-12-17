import * as React from "react"
import {
  CalendarPlus,
  Check,
  ChevronRight,
  Stethoscope,
  Sun,
  UserPlus,
} from "lucide-react"
import { getStatusMeta } from "@/features/appointments"
import {
  formatDateIN,
  formatMinutes12h,
  parseTimeToMinutes,
} from "@/shared/lib/date"
import { cn } from "@/shared/lib/utils"
import { playOnboardingCue } from "@/shared/lib/ui-sounds"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import {
  DEMO_APPOINTMENTS,
  DEMO_EXAMPLE_DAY_LABEL,
  DEMO_LABEL,
  DEMO_NOW_MINUTES,
  DEMO_TODAY_KEY,
  type DemoAppointment,
} from "./demo-data"

/**
 * Chapter 2 — "A connected day" interactive demo.
 *
 * Renders the Today production order (greeting mini, quick actions,
 * Next up, Today's overview) as a single mobile-first column with real
 * DentalLife classes/tokens, driven only by fictional DEMO_APPOINTMENTS
 * and local state. Three user-triggered steps (no autoplay):
 *   A. "New appointment" tile tap  → calendar pill highlights
 *   B. patient row tap             → mini patient card
 *   C. "See the day fill" tap      → segmented overview bar animates
 * all three steps have been tapped at least once. (No onReady prop:
 * the page never wired one — Continue is never gated on the demo.)
 *
 * Safety: imports no appointments api functions, hooks, supabase or
 * query client; visual grammar is copied from DashboardGreeting /
 * ClinicalQuickActions / NextUpTimeline / TodayOverview, not imported.
 */

function greetingWord(nowMinutes: number): string {
  if (nowMinutes < 12 * 60) return "Good morning"
  if (nowMinutes < 17 * 60) return "Good afternoon"
  return "Good evening"
}

function durationLabel(appointment: DemoAppointment): string {
  const start = parseTimeToMinutes(
    appointment.timeLabel.replace(/\s+/g, " "),
  )
  const end = parseTimeToMinutes(appointment.endLabel.replace(/\s+/g, " "))
  const minutes = Math.max(0, end - start)
  return `${minutes} min`
}

interface StageStep {
  key: "appointment" | "patient" | "overview"
  label: string
  done: boolean
}

export interface ConnectedDayDemoProps {
  /** Compact focused layout for the interactive onboarding coachmark. */
  compact?: boolean
}

export function ConnectedDayDemo({ compact = false }: ConnectedDayDemoProps = {}) {
  const uid = React.useId().replace(/:/g, "")
  const [stageAppointment, setStageAppointment] = React.useState(false)
  const [stagePatient, setStagePatient] = React.useState(false)
  const [stageOverview, setStageOverview] = React.useState(false)
  const [dayFilled, setDayFilled] = React.useState(false)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const [announcement, setAnnouncement] = React.useState("")
  const announcementAltRef = React.useRef(false)
  const completionAnnouncedRef = React.useRef(false)

  // Alternate an invisible suffix so repeating the same live-region text
  // re-announces (mirrors the production TimeGrid announceDrag pattern).
  const announce = React.useCallback((message: string) => {
    announcementAltRef.current = !announcementAltRef.current
    setAnnouncement(
      announcementAltRef.current ? `${message}\u00A0` : message,
    )
  }, [])

  const maybeReady = React.useCallback(
    (appointment: boolean, patient: boolean, overview: boolean) => {
      if (appointment && patient && overview && !completionAnnouncedRef.current) {
        completionAnnouncedRef.current = true
        announce(
          "Example day complete. That was a practice day — nothing was booked.",
        )
      }
    },
    [announce],
  )

  const handleNewAppointment = () => {
    playOnboardingCue("tick")
    if (!stageAppointment) {
      setStageAppointment(true)
      announce(
        "Practice appointment added. The calendar pill is highlighted in Next up.",
      )
    } else {
      announce("Practice appointment is already on the example day.")
    }
    maybeReady(true, stagePatient, stageOverview)
  }

  const handleSelectPatient = (appointment: DemoAppointment) => {
    playOnboardingCue("tick")
    const closing = selectedId === appointment.id
    setSelectedId(closing ? null : appointment.id)
    if (!stagePatient) setStagePatient(true)
    if (closing) {
      announce(`Practice patient card closed for ${appointment.patient_name}.`)
    } else {
      announce(
        `${appointment.patient_name} practice card. OP ${appointment.patient_op}, ${appointment.reason ?? "no reason"}.`,
      )
    }
    maybeReady(stageAppointment, true, stageOverview)
  }

  const handleToggleFill = () => {
    const next = !dayFilled
    setDayFilled(next)
    if (next) {
      playOnboardingCue("milestone")
      setStageOverview(true)
      announce("Today's overview filled in. That completes the example day.")
    } else {
      playOnboardingCue("press")
      announce("Overview bar emptied. Tap again to fill the day.")
    }
    maybeReady(stageAppointment, stagePatient, stageOverview || next)
  }

  const handleOtherTile = (label: string) => {
    announce(
      `Practice demo: only New appointment changes the example day. ${label} is not booked.`,
    )
  }

  const selectedAppointment =
    DEMO_APPOINTMENTS.find((a) => a.id === selectedId) ?? null
  const scheduledAppointments = DEMO_APPOINTMENTS.filter(
    (a) => a.status === "scheduled",
  )
  const pillAppointment = scheduledAppointments[0] ?? null
  const completedCount = DEMO_APPOINTMENTS.filter(
    (a) => a.status === "completed",
  ).length
  const remainingCount = scheduledAppointments.length
  const cancelledCount = DEMO_APPOINTMENTS.filter(
    (a) => a.status === "cancelled",
  ).length
  const totalCount = DEMO_APPOINTMENTS.length
  const pct = (count: number) =>
    totalCount === 0 ? 0 : (count / totalCount) * 100

  const segments = [
    {
      key: "completed",
      count: completedCount,
      label: "Completed",
      style: { backgroundColor: "var(--status-completed-fg)" },
    },
    {
      key: "remaining",
      count: remainingCount,
      label: "Remaining",
      style: { backgroundColor: "var(--color-primary)" },
    },
    {
      key: "cancelled",
      count: cancelledCount,
      label: "Cancelled",
      style: { backgroundColor: "var(--status-cancelled-fg)" },
    },
  ].filter((segment) => segment.count > 0)

  const steps: StageStep[] = [
    { key: "appointment", label: "New appointment", done: stageAppointment },
    { key: "patient", label: "Patient card", done: stagePatient },
    { key: "overview", label: "Day overview", done: stageOverview },
  ]
  const firstIncompleteStep = steps.findIndex((s) => !s.done)

  const visibleHint = !stageAppointment
    ? "Tap “New appointment” to add the practice appointment."
    : !stagePatient
      ? "Tap a patient row to open the practice patient card."
      : !stageOverview
        ? "Tap “See the day fill” to complete the example day."
        : "Example day complete — in the real app, this is your Today and Calendar."

  const tileClass = compact
    ? "group flex min-h-[60px] w-full flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-center transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 active:scale-[0.97] motion-reduce:active:scale-100 @md:flex-row @md:justify-start @md:gap-2.5 @md:px-3 @md:py-2 @md:text-left"
    : "group flex min-h-[80px] w-full flex-col items-center justify-center gap-1.5 rounded-xl px-2 py-3 text-center transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 active:scale-[0.97] motion-reduce:active:scale-100 @lg:min-h-[72px] @lg:flex-row @lg:justify-start @lg:gap-3.5 @lg:px-4 @lg:py-3.5 @lg:text-left"
  const iconBox = compact
    ? "flex size-8 shrink-0 items-center justify-center rounded-lg transition-transform duration-150 ease-[var(--ease-out)] motion-safe:group-hover:-translate-y-px"
    : "flex size-10 shrink-0 items-center justify-center rounded-lg transition-transform duration-150 ease-[var(--ease-out)] motion-safe:group-hover:-translate-y-px"

  const renderPatientRow = (appointment: DemoAppointment, index: number) => {
    const meta = getStatusMeta(appointment.status)
    const expanded = selectedId === appointment.id
    const featured =
      stageAppointment && appointment.id === pillAppointment?.id
    const rowInner = (
      <>
        <span className="flex w-[52px] shrink-0 flex-col items-end @lg:w-[68px]">
          <span
            className={cn(
              "font-heading leading-5 font-semibold tracking-[-0.01em] tabular-nums",
              featured ? "text-[17px]" : "text-[15px]",
            )}
            aria-label={`Starts ${appointment.timeLabel}`}
          >
            {appointment.timeLabel.replace(/\s*[AP]M$/i, "")}
          </span>
          <span className="text-[11px] leading-4 text-text-muted tabular-nums">
            {appointment.endLabel} · {durationLabel(appointment)}
          </span>
        </span>
        <span
          aria-hidden="true"
          className="relative flex w-5 shrink-0 items-start justify-center self-stretch"
        >
          <span className="absolute inset-y-[-12px] w-px bg-border" />
          <span
            className={cn(
              "relative mt-1.5 shrink-0 rounded-full ring-2 ring-surface transition-transform duration-150 motion-safe:group-hover:scale-125",
              featured ? "size-3 bg-primary" : "size-2.5 bg-primary",
            )}
          />
        </span>
        <DicebearAvatar
          id={appointment.patient_id}
          name={appointment.patient_name}
          className={cn(
            "shrink-0",
            compact && "hidden @sm:block",
            featured ? "size-11" : "size-9",
          )}
        />
        <span className={cn("flex-1", compact ? "min-w-[105px]" : "min-w-0")}>
          <span className="block truncate text-sm leading-5 font-medium text-foreground">
            {appointment.patient_name}
          </span>
          <span className="block truncate text-[13px] leading-5 text-text-muted">
            <span className="tabular-nums">OP {appointment.patient_op}</span>
            {appointment.reason ? ` · ${appointment.reason}` : ""}
            {!compact ? ` · ${appointment.timeLabel}–${appointment.endLabel}` : ""}
          </span>
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          <Badge className={cn("ring-1 ring-inset", meta.tone)} dot>
            {meta.label}
          </Badge>
          {appointment.status === "scheduled" && (
            <ChevronRight
              aria-hidden="true"
              className={cn(
                "size-4 shrink-0 text-text-muted transition-transform duration-150 motion-safe:group-hover:translate-x-0.5",
                expanded && "rotate-90",
              )}
            />
          )}
        </span>
      </>
    )
    const rowClass = cn(
      "flex w-full flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl px-2 text-left transition-colors duration-150 @lg:flex-nowrap @lg:gap-3.5 @lg:px-3",
      compact ? "py-2" : "py-3",
      featured
        ? "bg-primary-soft/70 ring-1 ring-primary/25"
        : "hover:bg-hover-subtle",
      index > 0 && "border-t border-border-subtle",
    )
    if (appointment.status !== "scheduled") {
      return (
        <li key={appointment.id} className={cn(index > 0 && "border-t border-border-subtle")}>
          <div className="flex w-full flex-wrap items-center gap-x-2.5 gap-y-2 rounded-xl px-2.5 py-3 @lg:flex-nowrap @lg:gap-3.5 @lg:px-3">
            {rowInner}
          </div>
        </li>
      )
    }
    return (
      <li key={appointment.id} className={cn(index > 0 && "border-t border-border-subtle")}>
        <button
          type="button"
          onClick={() => handleSelectPatient(appointment)}
          aria-expanded={expanded}
          aria-label={`${appointment.patient_name}, OP ${appointment.patient_op}, ${appointment.timeLabel} to ${appointment.endLabel}, ${meta.label}. Show practice patient card.`}
          className={cn(
            rowClass,
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          )}
        >
          {rowInner}
        </button>
      </li>
    )
  }

  const nextUpMeta =
    scheduledAppointments.length > 0
      ? `${scheduledAppointments.length} remaining today`
      : undefined

  return (
    <div className={cn("@container flex flex-col", compact ? "gap-3" : "gap-4")}>
      {!compact && (
        <>
          <h1
            data-onboarding-heading
            tabIndex={-1}
            className="font-heading text-xl leading-tight font-semibold tracking-[-0.01em] text-foreground focus:outline-none sm:text-2xl"
          >
            A connected day
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary-hover ring-1 ring-primary/25 ring-inset">
              {DEMO_EXAMPLE_DAY_LABEL}
            </span>
            <Badge variant="secondary" dot>
              {DEMO_LABEL}
            </Badge>
          </div>

          {/* Greeting mini (DashboardGreeting grammar) */}
          <div className="flex items-start gap-3.5">
            <span
              aria-hidden="true"
              className="mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-hover"
            >
              <Sun aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="font-heading text-xl leading-6 font-semibold tracking-[-0.02em] text-foreground">
                {greetingWord(DEMO_NOW_MINUTES)},{" "}
                <span className="font-semibold">Sample Clinician</span>.
              </p>
              <p className="mt-1 text-sm leading-5 text-text-muted">
                <span className="tabular-nums">{formatDateIN(DEMO_TODAY_KEY)}</span>
                {" · "}
                <span className="tabular-nums">
                  {formatMinutes12h(DEMO_NOW_MINUTES)}
                </span>{" "}
                — your example day at a glance.
              </p>
            </div>
          </div>
        </>
      )}

      {/* Step tracker (display only; the real controls live in the sections) */}
      <ol
        aria-label="Example day steps"
        className="flex flex-wrap items-center gap-2"
      >
        {steps.map((step, index) => {
          const isCurrent = index === firstIncompleteStep
          return (
            <li
              key={step.key}
              aria-current={isCurrent ? "step" : undefined}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
                step.done
                  ? "bg-primary-soft text-primary-hover ring-primary/30"
                  : isCurrent
                    ? "bg-surface text-foreground ring-primary/50"
                    : "bg-surface-low text-text-muted ring-border-standard/70",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-4 items-center justify-center rounded-full text-[10px] font-bold tabular-nums",
                  step.done
                    ? "bg-primary text-on-primary"
                    : "bg-surface-high text-text-muted",
                )}
              >
                {step.done ? <Check className="size-3" /> : index + 1}
              </span>
              {step.label}
            </li>
          )
        })}
      </ol>

      {/* Quick actions (ClinicalQuickActions grammar, local buttons only) */}
      <section aria-label="Quick actions (practice)">
        <div className="grid grid-cols-3 gap-2.5 @lg:gap-3">
          <button
            type="button"
            onClick={() => handleOtherTile("New patient")}
            aria-label="New patient (practice — does not register anyone)"
            className={cn(
              tileClass,
              compact
                ? "border border-border bg-surface text-foreground hover:border-primary/40 hover:bg-hover-subtle"
                : "border border-primary/30 bg-primary-soft/60 text-foreground hover:border-primary/50 hover:bg-primary-soft dark:border-primary/25 dark:bg-primary-soft/40",
            )}
          >
            <span
              className={cn(
                iconBox,
                compact ? "bg-primary-soft text-primary-hover" : "bg-primary text-on-primary",
              )}
            >
              <UserPlus aria-hidden="true" className="size-5" />
            </span>
            <span className="w-full min-w-0 text-center @md:w-auto @md:text-left">
              <span className="block max-w-full text-[13px] leading-tight font-semibold text-primary-hover @lg:text-sm">
                New patient
              </span>
              {!compact && (
                <span className="hidden truncate text-xs leading-4 text-text-muted @lg:block">
                  Register a patient.
                </span>
              )}
            </span>
          </button>
          <button
            type="button"
            onClick={handleNewAppointment}
            aria-pressed={stageAppointment}
            aria-label="New appointment (practice)"
            className={cn(
              tileClass,
              "border border-border bg-surface text-foreground hover:border-cat-violet/60 hover:bg-hover-subtle dark:hover:border-cat-violet/40",
              compact && !stageAppointment && "border-primary/40 bg-primary-soft/45 ring-1 ring-primary/30",
              stageAppointment &&
                "border-primary/50 bg-primary-soft/60 ring-2 ring-primary/40",
            )}
          >
            <span className={cn(iconBox, "bg-cat-violet-soft text-cat-violet")}>
              <CalendarPlus aria-hidden="true" className="size-5" />
            </span>
            <span className="w-full min-w-0 text-center @md:w-auto @md:text-left">
              <span className="block max-w-full text-[13px] leading-tight font-medium">
                New appointment
              </span>
              {!compact && (
                <span className="hidden truncate text-xs leading-4 text-text-muted @lg:block">
                  Schedule a consultation.
                </span>
              )}
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleOtherTile("New visit")}
            aria-label="New visit (practice — does not record a visit)"
            className={cn(
              tileClass,
              "border border-border bg-surface text-foreground hover:border-cat-teal/50 hover:bg-hover-subtle",
            )}
          >
            <span className={cn(iconBox, "bg-cat-teal-soft text-cat-teal")}>
              <Stethoscope aria-hidden="true" className="size-5" />
            </span>
            <span className="w-full min-w-0 text-center @md:w-auto @md:text-left">
              <span className="block max-w-full text-[13px] leading-tight font-medium">
                New visit
              </span>
              {!compact && (
                <span className="hidden truncate text-xs leading-4 text-text-muted @lg:block">
                  Record a walk-in or consultation.
                </span>
              )}
            </span>
          </button>
        </div>
      </section>

      {/* Next up (NextUpTimeline grammar) */}
      <section
        aria-labelledby={`${uid}-next-up-title`}
        className={cn(
          "min-w-0 rounded-xl border border-border bg-surface",
          compact ? "p-3" : "p-4 sm:p-5",
        )}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <div className="flex items-baseline gap-3">
            <h2
              id={`${uid}-next-up-title`}
              className="font-heading text-[17px] leading-6 font-semibold tracking-[-0.01em] text-foreground"
            >
              Next up
            </h2>
            {nextUpMeta && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {nextUpMeta}
              </span>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              announce(
                "Practice demo: the calendar pill above is already highlighted here — nothing opens.",
              )
            }
            className="text-xs font-semibold text-primary"
          >
            View calendar
          </Button>
        </div>

        {pillAppointment && (
          <div className="mt-3">
            <p className="text-[11px] leading-4 font-semibold tracking-[0.08em] text-text-muted uppercase">
              Calendar — example day
            </p>
            <button
              type="button"
              onClick={() => handleSelectPatient(pillAppointment)}
              aria-expanded={selectedId === pillAppointment.id}
              aria-label={`${pillAppointment.timeLabel}, ${pillAppointment.patient_name}, ${getStatusMeta(pillAppointment.status).label}. Practice appointment — not a real booking. Show practice patient card.`}
              className={cn(
                "mt-1.5 flex w-full max-w-[340px] min-w-0 flex-col items-start gap-0.5 rounded-md border-l-[3px] px-2 py-1.5 text-left shadow-elev-1 transition-[background-color,box-shadow,transform] duration-150 ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 motion-reduce:hover:translate-y-0 pointer-coarse:min-h-11",
                getStatusMeta(pillAppointment.status).tone,
                // No opacity-75 here: compounded with the sub-line's
                // opacity-80 it dropped text below 4.5:1 in the
                // pill's default (pre-tap) state.
                stageAppointment &&
                  "bg-primary/15 ring-2 ring-primary ring-offset-1",
              )}
              style={{
                borderLeftColor: getStatusMeta(pillAppointment.status).fg,
                boxShadow: `0 1px 1px rgb(39 45 53 / 0.08), inset 0 0 0 1px color-mix(in srgb, ${getStatusMeta(pillAppointment.status).fg} 32%, transparent)`,
              }}
            >
              <span className="flex w-full items-center gap-1.5 text-xs leading-tight font-semibold">
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full"
                  style={{
                    backgroundColor: getStatusMeta(pillAppointment.status).fg,
                  }}
                />
                <span className="truncate">{pillAppointment.patient_name}</span>
              </span>
              <span className="w-full truncate text-[10px] leading-tight tabular-nums opacity-80">
                {pillAppointment.timeLabel.replace(/^0/, "")}
                {pillAppointment.reason
                  ? ` · ${pillAppointment.reason}`
                  : ""}
              </span>
            </button>
          </div>
        )}

        <ol className="mt-2">
          {(compact
            ? DEMO_APPOINTMENTS.filter((a) => a.status === "scheduled")
            : DEMO_APPOINTMENTS
          ).map((appointment, index) => renderPatientRow(appointment, index))}
        </ol>

        {selectedAppointment && (
          <div className="mt-3 border-t border-border pt-3.5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200 motion-safe:ease-[var(--ease-out)]">
            <div className="flex items-start gap-3">
              <DicebearAvatar
                id={selectedAppointment.patient_id}
                name={selectedAppointment.patient_name}
                className="size-11 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm leading-5 font-semibold text-foreground">
                  {selectedAppointment.patient_name}
                </p>
                <p className="truncate text-xs leading-4 text-text-muted tabular-nums">
                  OP {selectedAppointment.patient_op}
                  {selectedAppointment.reason
                    ? ` · ${selectedAppointment.reason}`
                    : ""}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <Badge
                    className={cn(
                      "ring-1 ring-inset",
                      getStatusMeta(selectedAppointment.status).tone,
                    )}
                    dot
                  >
                    {getStatusMeta(selectedAppointment.status).label}
                  </Badge>
                  <span className="text-xs leading-4 text-text-muted tabular-nums">
                    {selectedAppointment.timeLabel}–
                    {selectedAppointment.endLabel}
                  </span>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleSelectPatient(selectedAppointment)}
                aria-label={`Close practice patient card for ${selectedAppointment.patient_name}`}
                className="shrink-0 text-primary"
              >
                Close
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* Today's overview (TodayOverview grammar) */}
      <section
        aria-labelledby={`${uid}-overview-title`}
        className={cn(
          "min-w-0 rounded-xl border border-border bg-surface",
          compact ? "p-3" : "p-4 sm:p-5",
        )}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2
            id={`${uid}-overview-title`}
            className="font-heading text-[17px] leading-6 font-semibold tracking-[-0.01em] text-foreground"
          >
            Today’s overview
          </h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            {formatDateIN(DEMO_TODAY_KEY)}
          </span>
        </div>

        <div className="mt-3 flex items-baseline gap-2.5">
          <span className="font-heading text-[28px] leading-8 font-semibold tracking-[-0.02em] text-foreground tabular-nums">
            {completedCount}
            <span className="text-text-muted"> / {totalCount}</span>
          </span>
          <span className="text-[13px] leading-5 text-text-muted">
            {totalCount === 1
              ? "Appointment completed"
              : "Appointments completed"}
          </span>
        </div>

        <div
          role="img"
          aria-label={`${completedCount} completed, ${remainingCount} remaining, ${cancelledCount} cancelled of ${totalCount} practice appointments today.`}
          className="mt-2.5 flex h-1.5 w-full overflow-hidden rounded-full bg-surface-high"
        >
          {segments.map((segment) => (
            <span
              key={segment.key}
              title={`${segment.label}: ${segment.count}`}
              className="h-full transition-[width] duration-[400ms] ease-[var(--ease-out)] motion-reduce:transition-none"
              style={{
                width: `${dayFilled ? pct(segment.count) : 0}%`,
                ...segment.style,
              }}
            />
          ))}
        </div>

        <dl className="mt-3 grid grid-cols-3 gap-2">
          {[
            { label: "Completed", value: completedCount },
            { label: "Remaining", value: remainingCount },
            { label: "Cancelled", value: cancelledCount },
          ].map((metric) => (
            <div key={metric.label}>
              <dd
                className={cn(
                  "font-heading text-lg leading-6 tabular-nums",
                  metric.value > 0
                    ? "font-semibold text-foreground"
                    : "font-medium text-text-muted",
                )}
              >
                {metric.value}
              </dd>
              <dt className="text-[11px] leading-4 font-medium tracking-[0.04em] text-text-muted">
                {metric.label}
              </dt>
            </div>
          ))}
        </dl>

        <div className="mt-3.5 flex flex-wrap items-center gap-2.5 border-t border-border pt-3.5">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-pressed={dayFilled}
            onClick={handleToggleFill}
          >
            {dayFilled && <Check aria-hidden="true" className="size-4" />}
            {dayFilled ? "Day filled" : "See the day fill"}
          </Button>
          <p className="text-xs leading-4 text-text-muted">
            Practice only — no real day changes.
          </p>
        </div>
      </section>

      <p className="min-h-5 text-sm leading-5 text-text-muted">{visibleHint}</p>
      <span aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </div>
  )
}
