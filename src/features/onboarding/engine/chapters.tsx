import * as React from "react"
import { Check, Music, Volume2, VolumeX } from "lucide-react"
import { PasskeyAdoptionPanel } from "@/features/auth"
import {
  useWorkspacePreferences,
  type LandingPage,
  type ThemeMode,
} from "@/shared/lib/preferences"
import { useSpringValue } from "@/shared/lib/spring"
import {
  isOnboardingMusicEnabled,
  isOnboardingSoundEnabled,
  playOnboardingCue,
  setOnboardingMusicEnabled,
  setOnboardingSoundEnabled,
} from "@/shared/lib/ui-sounds"
import { cn } from "@/shared/lib/utils"
import { Button } from "@/shared/ui/primitives/button"
import {
  startOnboardingScore,
  stopOnboardingScore,
  triggerScoreAccent,
} from "../audio/onboarding-score.ts"
import { AppointmentDragDemo } from "../demo/AppointmentDragDemo.tsx"
import { ConnectedDayDemo } from "../demo/ConnectedDayDemo.tsx"
import type { ChapterDef } from "./types.ts"

/**
 * Tour narrative: chapter copy, content-aware sizing, capability gating,
 * and rich/practice bodies. The Coachmark owns the single unified footer
 * (`Back` · `Skip tour` · `Continue`) so practice/clinical cards never
 * stack duplicate Continue rows.
 */

const ENTER_CLASS =
  "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)] motion-safe:[animation-fill-mode:backwards]"

function enterDelay(ms: number): React.CSSProperties {
  return { animationDelay: `${ms}ms` }
}

function PracticeBody() {
  return (
    <AppointmentDragDemo
      compact
      onMoveSuccess={() => triggerScoreAccent("drop")}
    />
  )
}

function ClinicalJourneyBody() {
  return <ConnectedDayDemo compact />
}

/** Passkey body: completed, dismissed and manage all advance the tour exactly once. */
function PasskeyBody({
  advance,
  userId,
}: {
  advance: () => void
  userId: string
}) {
  const advanceCalledRef = React.useRef(false)
  const advanceOnce = React.useCallback(() => {
    if (advanceCalledRef.current) return
    advanceCalledRef.current = true
    advance()
  }, [advance])

  if (!userId) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm leading-6 text-text-muted">
          Passkeys can be set up anytime in Profile → Security.
        </p>
        <div className="flex justify-end">
          <Button
            type="button"
            variant="primary"
            className="h-11 min-h-11 px-5"
            onClick={advanceOnce}
          >
            Continue
          </Button>
        </div>
      </div>
    )
  }

  return (
    <PasskeyAdoptionPanel
      surface="onboarding"
      variant="scene"
      userId={userId}
      onCompleted={advanceOnce}
      onDismissed={advanceOnce}
      onManage={advanceOnce}
    />
  )
}

const THEME_LABELS: Record<ThemeMode, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
}

const LANDING_LABELS: Record<LandingPage, string> = {
  today: "Today",
  patients: "Patients",
  calendar: "Calendar",
}

/**
 * Completion moment: animated SVG progress ring resolving around a
 * spring-popped check emblem, crisp readiness copy, and a structured
 * 3-column preference summary.
 */
function ReadyBody() {
  const prefs = useWorkspacePreferences()
  const [soundOn] = React.useState(() => isOnboardingSoundEnabled())
  const [musicOn] = React.useState(() => isOnboardingMusicEnabled())
  const [scale, setScale] = useSpringValue(0.72, "pop")
  const [ringDrawn, setRingDrawn] = React.useState(false)

  React.useEffect(() => {
    setScale(1)
    const raf = requestAnimationFrame(() => setRingDrawn(true))
    return () => cancelAnimationFrame(raf)
  }, [setScale])

  const audioLabel =
    soundOn && musicOn
      ? "SFX + Music"
      : soundOn
        ? "SFX on"
        : musicOn
          ? "Music on"
          : "Silent"

  const summary: ReadonlyArray<{ term: string; value: string }> = [
    { term: "Appearance", value: THEME_LABELS[prefs.theme] },
    { term: "Landing", value: LANDING_LABELS[prefs.landingPage] },
    { term: "Audio", value: audioLabel },
  ]

  const radius = 30
  const circumference = 2 * Math.PI * radius

  return (
    <div className="flex flex-col items-center gap-4 pt-1 text-center">
      <div className="relative flex size-[72px] items-center justify-center">
        <span
          aria-hidden="true"
          style={{ animationIterationCount: 1, animationFillMode: "forwards" }}
          className="absolute inset-0 rounded-full bg-success-soft/80 motion-safe:animate-ping"
        />
        <svg
          aria-hidden="true"
          viewBox="0 0 72 72"
          className="absolute inset-0 size-full -rotate-90 text-success-text"
        >
          <circle
            cx="36"
            cy="36"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.18}
            strokeWidth={2.5}
          />
          <circle
            cx="36"
            cy="36"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={ringDrawn ? 0 : circumference}
            className="transition-[stroke-dashoffset] duration-500 ease-[var(--ease-out)] motion-reduce:transition-none"
          />
        </svg>
        <span
          aria-hidden="true"
          style={{ transform: `scale(${scale})` }}
          className="relative flex size-12 items-center justify-center rounded-full bg-success-soft text-success-text"
        >
          <Check className="size-6" strokeWidth={2.5} />
        </span>
      </div>

      <div style={enterDelay(90)} className={`flex flex-col gap-1 ${ENTER_CLASS}`}>
        <p className="font-heading text-lg leading-snug font-semibold tracking-[-0.015em] text-foreground">
          Your workspace is ready.
        </p>
        <p className="text-sm leading-5 text-text-muted">
          You’re all set to manage your clinic’s day with DentalLife.
        </p>
      </div>

      <dl
        style={enterDelay(170)}
        className={`grid w-full grid-cols-3 divide-x divide-border rounded-lg border border-border bg-surface-low/65 py-2.5 text-center ${ENTER_CLASS}`}
      >
        {summary.map((row) => (
          <div key={row.term} className="min-w-0 px-2">
            <dt className="text-[11px] font-medium text-text-muted">{row.term}</dt>
            <dd className="mt-0.5 truncate text-xs font-semibold text-foreground">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export const TOUR_CHAPTERS: ChapterDef[] = [
  {
    id: "workspace",
    title: "Your workspace",
    body: "Start your day here — register a patient, book an appointment, or begin a walk-in visit in one tap.",
    route: "/today",
    targetId: "dashboard.overview",
    actionKind: "info",
    size: "standard",
  },
  {
    id: "patients",
    title: "Meet your patients",
    body: "Every patient has a story. Open Patients to see how DentalLife keeps records together.",
    targetId: "navigation.patients",
    actionKind: "navigate",
    actionHint: "Select Patients",
    size: "compact",
  },
  {
    id: "calendar",
    title: "Your day, organized",
    body: "Open the Calendar to view your clinic’s schedule as the day unfolds.",
    targetId: "navigation.calendar",
    actionKind: "navigate",
    actionHint: "Select Calendar",
    size: "compact",
  },
  {
    id: "practice",
    title: "Try an appointment",
    badge: "Practice",
    body: "Reschedule a sample morning slot — nothing here is saved.",
    route: "/calendar",
    actionKind: "practice",
    size: "practice",
    showContinue: true,
    renderBody: () => <PracticeBody />,
  },
  {
    id: "clinical",
    title: "The clinical journey",
    badge: "Practice",
    body: "See how a booking, patient card, and daily overview connect automatically.",
    route: "/patients",
    actionKind: "practice",
    size: "practice",
    showContinue: true,
    renderBody: () => <ClinicalJourneyBody />,
  },
  {
    id: "find",
    title: "Find anything",
    body: "Search patients, jump to views, or run commands from anywhere.",
    route: "/today",
    targetId: "workspace.command-palette",
    actionKind: "palette",
    actionHint: "Click Search (or press Ctrl/⌘ K)",
    size: "compact",
  },
  {
    id: "personalize",
    title: "Make it yours",
    body: "Theme and accent apply immediately across your device and can be changed anytime.",
    route: "/profile?tab=preferences",
    targetId: "settings.appearance",
    actionKind: "personalize",
    size: "standard",
  },
  {
    id: "passkey",
    title: "Next time, just use your device",
    body: "Create a passkey and sign in with your fingerprint, face or device PIN.",
    route: "/profile?tab=security",
    targetId: "settings.security",
    actionKind: "passkey",
    size: "rich",
    renderBody: ({ advance, userId }) => (
      <PasskeyBody advance={advance} userId={userId} />
    ),
  },
  {
    id: "ready",
    title: "All set",
    body: "",
    actionKind: "complete",
    size: "rich",
    renderBody: () => <ReadyBody />,
  },
]

export interface ResolveTourChaptersContext {
  can: (cap: string) => boolean
  passkeyEligible: boolean
}

/**
 * Capability gating: patients + clinical need `patients.view`;
 * calendar + practice need `appointments.view`; passkey only when
 * eligible. workspace, find, personalize and ready always show.
 */
export function resolveTourChapters(
  ctx: ResolveTourChaptersContext,
): ChapterDef[] {
  return TOUR_CHAPTERS.filter((chapter) => {
    switch (chapter.id) {
      case "patients":
      case "clinical":
        return ctx.can("patients.view")
      case "calendar":
      case "practice":
        return ctx.can("appointments.view")
      case "passkey":
        return ctx.passkeyEligible
      default:
        return true
    }
  })
}

export interface WelcomeStepProps {
  onStart: () => void
  onNotNow: () => void
}

/**
 * Arrival card content (wrapped in Radix Dialog by TourHostImpl).
 * Staggered entrance at 0/70/140/210ms; brand mark rises inside a subtle
 * geometric halo. SFX and adaptive background music remain independently
 * opt-in (clinic-silent default) with instant preview.
 */
export function WelcomeStep({ onStart, onNotNow }: WelcomeStepProps) {
  const [soundOn, setSoundOn] = React.useState<boolean>(() =>
    isOnboardingSoundEnabled(),
  )
  const [musicOn, setMusicOn] = React.useState<boolean>(() =>
    isOnboardingMusicEnabled(),
  )

  const handleToggleSound = () => {
    const next = !soundOn
    setOnboardingSoundEnabled(next)
    setSoundOn(next)
    if (next) playOnboardingCue("arrival")
  }

  const handleToggleMusic = () => {
    const next = !musicOn
    setOnboardingMusicEnabled(next)
    setMusicOn(next)
    if (next) startOnboardingScore("welcome")
    else stopOnboardingScore(300)
  }

  const handlePreview = () => {
    if (soundOn) playOnboardingCue("arrival")
    if (musicOn) startOnboardingScore("welcome")
  }

  const handleStart = () => {
    if (soundOn) playOnboardingCue("press")
    onStart()
  }

  return (
    <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface px-6 py-7 text-center shadow-elev-5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)] sm:px-8 sm:py-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent"
      />

      <div className="flex justify-center overflow-hidden py-1">
        <div
          style={enterDelay(0)}
          className="relative flex size-[76px] items-center justify-center rounded-2xl bg-primary-soft/60 ring-1 ring-primary/20 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-3 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)] motion-safe:[animation-fill-mode:backwards]"
        >
          <img
            src="/brand-assets/logo-no-bg.webp"
            alt=""
            width={52}
            height={52}
            className="size-[52px] object-contain"
          />
        </div>
      </div>

      <div style={enterDelay(70)} className={`mt-4 ${ENTER_CLASS}`}>
        <h1
          id="onboarding-welcome-title"
          className="font-heading text-2xl leading-tight font-bold tracking-[-0.02em] text-foreground sm:text-3xl"
        >
          Welcome to DentalLife.
        </h1>
        <p className="mt-1.5 text-base leading-relaxed text-text-muted">
          Your entire clinic, organized in one calm workspace.
        </p>
      </div>

      <p
        style={enterDelay(140)}
        className={`mt-2.5 text-xs font-medium tracking-wide text-text-muted ${ENTER_CLASS}`}
      >
        About 2 minutes · interactive walkthrough
      </p>

      <div
        style={enterDelay(210)}
        className={`mt-5 flex flex-col gap-4 ${ENTER_CLASS}`}
      >
        <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-low/65 px-2.5 py-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-pressed={soundOn}
            onClick={handleToggleSound}
            className={cn(
              "h-8 gap-1.5 px-2.5 text-xs",
              soundOn ? "text-foreground" : "text-text-muted",
            )}
          >
            {soundOn ? (
              <Volume2 aria-hidden="true" className="size-3.5 text-primary" />
            ) : (
              <VolumeX aria-hidden="true" className="size-3.5" />
            )}
            <span>Sounds {soundOn ? "on" : "off"}</span>
          </Button>
          <span aria-hidden="true" className="h-4 w-px bg-border" />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-pressed={musicOn}
            onClick={handleToggleMusic}
            className={cn(
              "h-8 gap-1.5 px-2.5 text-xs",
              musicOn ? "text-foreground" : "text-text-muted",
            )}
          >
            <Music
              aria-hidden="true"
              className={cn("size-3.5", musicOn && "text-primary")}
            />
            <span>Music {musicOn ? "on" : "off"}</span>
          </Button>
          {(soundOn || musicOn) && (
            <>
              <span aria-hidden="true" className="h-4 w-px bg-border" />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handlePreview}
                className="h-8 px-2 text-xs text-primary hover:text-primary-hover"
              >
                Preview
              </Button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button
            type="button"
            variant="primary"
            className="h-11 min-h-11 px-6"
            onClick={handleStart}
          >
            Start exploring
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="h-11 min-h-11 px-4"
            onClick={onNotNow}
          >
            Not now
          </Button>
        </div>
      </div>
    </div>
  )
}
