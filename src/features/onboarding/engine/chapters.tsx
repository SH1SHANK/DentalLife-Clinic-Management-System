import * as React from "react"
import { Check, Volume2, VolumeX } from "lucide-react"
import { PasskeyAdoptionPanel } from "@/features/auth"
import {
  useWorkspacePreferences,
  type LandingPage,
  type ThemeMode,
} from "@/shared/lib/preferences"
import { useSpringValue } from "@/shared/lib/spring"
import {
  isOnboardingSoundEnabled,
  playOnboardingCue,
  setOnboardingSoundEnabled,
} from "@/shared/lib/ui-sounds"
import { Button } from "@/shared/ui/primitives/button"
import { AppointmentDragDemo } from "../demo/AppointmentDragDemo.tsx"
import { ConnectedDayDemo } from "../demo/ConnectedDayDemo.tsx"
import type { ChapterDef } from "./types.ts"

/**
 * Tour narrative (Agent E2): chapter copy, order, capability gating and
 * the bodies the engine renders inside its coachmark. The engine owns
 * spotlighting, routing, sounds on reveal and advance/finish wiring;
 * `renderBody` receives `{ advance, userId }` (userId feeds the passkey
 * panel). "arrival" is handled by WelcomeStep, not a ChapterDef.
 */

const ENTER_CLASS =
  "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)] motion-safe:[animation-fill-mode:backwards]"

function enterDelay(ms: number): React.CSSProperties {
  return { animationDelay: `${ms}ms` }
}

/** Practice body: the drag demo is local-only (zero props, no callbacks), so the panel owns its Continue. */
function PracticeBody({ advance }: { advance: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="inline-flex self-start items-center rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary-hover ring-1 ring-primary/25 ring-inset">
        Practice — nothing here is saved
      </p>
      {/* The demo's own slide-era heading duplicates the coachmark title. */}
      <div className="[&_[data-onboarding-heading]]:sr-only">
        <AppointmentDragDemo />
      </div>
      <div className="flex justify-end">
        <Button
          type="button"
          variant="primary"
          className="h-11 min-h-11 px-5"
          onClick={advance}
        >
          Continue
        </Button>
      </div>
    </div>
  )
}

/** Clinical journey body: isolated fictional day showing appointment -> patient -> overview. */
function ClinicalJourneyBody({ advance }: { advance: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="[&_[data-onboarding-heading]]:sr-only">
        <ConnectedDayDemo />
      </div>
      <div className="flex justify-end">
        <Button
          type="button"
          variant="primary"
          className="h-11 min-h-11 px-5"
          onClick={advance}
        >
          Continue
        </Button>
      </div>
    </div>
  )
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

/** Completion visual: spring pop check (SatisfactionPrompt pattern) + staggered summary chips. No button — the coachmark Continue finishes. */
function ReadyBody() {
  const prefs = useWorkspacePreferences()
  const [soundOn] = React.useState(() => isOnboardingSoundEnabled())
  const [scale, setScale] = useSpringValue(0.6, "pop")

  React.useEffect(() => {
    setScale(1)
  }, [setScale])

  const summary: ReadonlyArray<{ term: string; value: string }> = [
    { term: "Appearance", value: THEME_LABELS[prefs.theme] },
    { term: "Landing", value: LANDING_LABELS[prefs.landingPage] },
    { term: "Sound", value: soundOn ? "On" : "Off" },
  ]

  return (
    <div className="flex flex-col items-center gap-4">
      <span
        aria-hidden="true"
        className="relative flex size-14 items-center justify-center"
      >
        <span
          style={{ animationIterationCount: 1 }}
          className="absolute inset-0 rounded-full bg-success-soft motion-safe:animate-ping"
        />
        <span
          style={{ transform: `scale(${scale})` }}
          className="relative flex size-14 items-center justify-center rounded-full bg-success-soft text-success-text"
        >
          <Check className="size-7" strokeWidth={2.5} />
        </span>
      </span>
      <div className="flex flex-wrap justify-center gap-2">
        {summary.map((row, index) => (
          <span
            key={row.term}
            style={enterDelay(80 + index * 80)}
            className={`inline-flex items-baseline gap-1.5 rounded-full border border-border bg-surface-low px-3 py-1.5 text-xs ${ENTER_CLASS}`}
          >
            <span className="text-text-muted">{row.term}:</span>
            <span className="font-medium text-foreground">{row.value}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

export const TOUR_CHAPTERS: ChapterDef[] = [
  {
    id: "workspace",
    title: "Your workspace",
    body: "This is your day, at a glance. Appointments and quick actions live here whenever you need them.",
    route: "/today",
    targetId: "dashboard.overview",
    actionKind: "info",
  },
  {
    id: "patients",
    title: "Meet your patients",
    body: "Every patient has a story. Open Patients to see how DentalLife keeps it together.",
    targetId: "navigation.patients",
    actionKind: "navigate",
    actionHint: "Select Patients",
  },
  {
    id: "calendar",
    title: "Your day, organized",
    body: "Let’s take a look at your day. Open the Calendar to see appointments as they unfold.",
    targetId: "navigation.calendar",
    actionKind: "navigate",
    actionHint: "Select Calendar",
  },
  {
    id: "practice",
    title: "Try an appointment",
    body: "This practice calendar can’t touch real appointments. Drag the sample appointment to feel how rescheduling works.",
    route: "/calendar",
    actionKind: "practice",
    wide: true,
    renderBody: ({ advance }) => <PracticeBody advance={advance} />,
  },
  {
    id: "clinical",
    title: "The clinical journey",
    body: "Appointments, patient records, and daily overview connect automatically. Try this sample day — nothing here is saved.",
    route: "/patients",
    actionKind: "practice",
    wide: true,
    renderBody: ({ advance }) => <ClinicalJourneyBody advance={advance} />,
  },
  {
    id: "find",
    title: "Find anything",
    body: "Search patients, jump to views, or run commands — everything is one shortcut away.",
    targetId: "workspace.command-palette",
    actionKind: "palette",
    actionHint: "Click Search (or press Ctrl/⌘ K) to try it",
  },
  {
    id: "personalize",
    title: "Make it yours",
    body: "Theme, accent, text size and density — applied instantly, changeable anytime in Profile.",
    route: "/profile?tab=preferences",
    targetId: "settings.appearance",
    actionKind: "personalize",
  },
  {
    id: "passkey",
    title: "Next time, just use your device",
    body: "Create a passkey and sign in with your fingerprint, face or device PIN.",
    route: "/profile?tab=security",
    targetId: "settings.security",
    actionKind: "passkey",
    renderBody: ({ advance, userId }) => (
      <PasskeyBody advance={advance} userId={userId} />
    ),
  },
  {
    id: "ready",
    title: "You’re ready",
    body: "Your workspace is ready. You’re all set to manage your clinic’s day with DentalLife.",
    actionKind: "complete",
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
 * Arrival card content (host centers it and owns Escape). Staggered
 * fade/slide-up entrances at 0/80/160/240ms; the brand mark rises
 * inside an overflow-hidden mask. The sound row previews the arrival
 * cue — enabling sound plays it automatically.
 */
export function WelcomeStep({ onStart, onNotNow }: WelcomeStepProps) {
  const [soundOn, setSoundOn] = React.useState<boolean>(() =>
    isOnboardingSoundEnabled(),
  )

  const handleToggleSound = () => {
    const next = !soundOn
    setOnboardingSoundEnabled(next)
    setSoundOn(next)
    if (next) playOnboardingCue("arrival")
  }

  const handlePreview = () => {
    if (!soundOn) return
    playOnboardingCue("arrival")
  }

  const handleStart = () => {
    if (soundOn) playOnboardingCue("press")
    onStart()
  }

  return (
    <div className="w-full max-w-md rounded-xl border border-border bg-surface px-6 py-8 text-center shadow-elev-5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)] sm:px-8">
      <div className="flex justify-center overflow-hidden">
        <img
          src="/brand-assets/logo-no-bg.webp"
          alt=""
          width={64}
          height={64}
          style={enterDelay(0)}
          className="size-16 object-contain motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-4 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)] motion-safe:[animation-fill-mode:backwards]"
        />
      </div>

      <div style={enterDelay(80)} className={`mt-5 ${ENTER_CLASS}`}>
        <h1
          id="onboarding-welcome-title"
          className="font-heading text-3xl leading-tight font-bold tracking-[-0.02em] text-foreground sm:text-4xl"
        >
          Welcome to DentalLife.
        </h1>
        <p className="mt-2 text-base leading-relaxed text-text-muted">
          Your entire clinic, beautifully organized.
        </p>
      </div>

      <p
        style={enterDelay(160)}
        className={`mt-3 text-sm leading-6 text-text-muted ${ENTER_CLASS}`}
      >
        Let’s explore your workspace together. About 2 minutes.
      </p>

      <div
        style={enterDelay(240)}
        className={`mt-6 flex flex-col gap-4 ${ENTER_CLASS}`}
      >
        <div className="flex items-center justify-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-pressed={soundOn}
            aria-label={
              soundOn ? "Turn onboarding sounds off" : "Turn onboarding sounds on"
            }
            onClick={handleToggleSound}
          >
            {soundOn ? (
              <Volume2 aria-hidden="true" />
            ) : (
              <VolumeX aria-hidden="true" />
            )}
          </Button>
          <span className="text-sm text-text-muted">
            Sound {soundOn ? "on" : "off"}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!soundOn}
            onClick={handlePreview}
          >
            Preview
          </Button>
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
