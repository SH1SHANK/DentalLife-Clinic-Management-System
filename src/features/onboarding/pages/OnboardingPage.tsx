import * as React from "react"
import { useNavigate } from "react-router"
import { reportRouteView, reportTelemetryEvent } from "@/shared/lib/telemetry-emit"
import { maybeDisplayOnboardingSurvey } from "../api/survey.ts"
import { useAuth } from "@/features/auth"
import { getWorkspacePreferences } from "@/shared/lib/preferences"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import {
  completeOnboarding,
  getOnboardingState,
  setOnboardingState,
} from "../api/onboarding-state.ts"
import { OnboardingLayout } from "../components/OnboardingLayout.tsx"
import { WelcomeChapter } from "../components/chapters/WelcomeChapter.tsx"
import { RoleWorkspaceChapter } from "../components/chapters/RoleWorkspaceChapter.tsx"
import { CompletionChapter } from "../components/chapters/CompletionChapter.tsx"

/**
 * First-run onboarding page (`/welcome`, lazy-loaded by the router,
 * zero props). Six chapters in production DialogContent grammar:
 *
 *   1 Welcome · 2 Connected day (interactive demo) · 3 Role workspace
 *   4 Personalize · 5 Drag to reschedule (interactive demo) · 6 Done
 *
 * Demo/personalize chapters are lazy so the welcome chunk stays
 * light. Progress persists on every step change; Skip and Finish
 * both complete the marker before navigating away.
 */

// Lazy chapters: `ConnectedDayDemo` / `AppointmentDragDemo` from
// ../demo/*, `PersonalizeChapter` from ../personalize/*. All three
// take zero props (their former advisory onReady wiring was dead —
// the page never passed it) and each renders its own chapter
// heading, from which the layout derives the step announcement.
const ConnectedDayDemo = React.lazy(() =>
  import("../demo/ConnectedDayDemo").then((module) => ({
    default: module.ConnectedDayDemo,
  })),
)
const PersonalizeChapter = React.lazy(() =>
  import("../personalize/PersonalizeChapter").then((module) => ({
    default: module.PersonalizeChapter,
  })),
)
const AppointmentDragDemo = React.lazy(() =>
  import("../demo/AppointmentDragDemo").then((module) => ({
    default: module.AppointmentDragDemo,
  })),
)

/** Headlines known to this page; lazy chapters announce their own. */
const ANNOUNCEMENT_TITLES: Readonly<Record<number, string>> = {
  0: "Less administration. More time for care.",
  2: "Your workspace, by role",
  5: "Great care starts here.",
}

function ChapterFallback() {
  return (
    <div aria-hidden="true" className="space-y-3 py-8">
      <Skeleton className="h-9 w-64 max-w-full" />
      <Skeleton className="h-4 w-96 max-w-full" />
      <Skeleton className="mt-6 h-40 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
    </div>
  )
}

const ONBOARDING_REPLAY_FLAG = "dentallife:onboarding-replay"

export function OnboardingPage() {
  const navigate = useNavigate()
  const { userId, can } = useAuth()

  // Restore-on-mount (resume never resets progress). Arming a missing
  // marker is left to the persist effect below — setOnboardingState
  // defaults a missing marker to in_progress/step 0 and merges the
  // step — so the marker is written exactly once per step (the former
  // separate mount-arm effect duplicated that write on mount).
  const [step, setStep] = React.useState(() =>
    userId ? (getOnboardingState(userId)?.step ?? 0) : 0,
  )

  // Persist every step change (status preserved by the state API).
  React.useEffect(() => {
    if (!userId) return
    setOnboardingState(userId, { step })
  }, [userId, step])

  // Analytics: tour started once per mount (replay is flagged by the
  // Profile replay entry via session storage; see onboarding-state).
  const startedRef = React.useRef(false)
  React.useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    let source: "first_run" | "replay" = "first_run"
    try {
      if (window.sessionStorage.getItem(ONBOARDING_REPLAY_FLAG) === "1") {
        source = "replay"
        window.sessionStorage.removeItem(ONBOARDING_REPLAY_FLAG)
      }
    } catch {
      // Storage unavailable: first_run attribution still applies.
    }
    reportTelemetryEvent("onboarding_started", { source })
    // /welcome sits outside the app shell's route-view reporting;
    // fire once here so onboarding traffic appears in pageviews.
    reportRouteView()
  }, [])

  const landingPath = () => {
    const prefs = getWorkspacePreferences()
    if (prefs.landingPage === "patients" && can("patients.view")) return "/patients"
    if (prefs.landingPage === "calendar" && can("appointments.view")) return "/calendar"
    return "/today"
  }

  const finishTour = (path: string) => {
    if (userId) completeOnboarding(userId)
    navigate(path, { replace: true })
  }

  const handleSkip = () => {
    reportTelemetryEvent("onboarding_skipped", { at_step: step })
    finishTour(landingPath())
  }
  const handleFinish = () => {
    reportTelemetryEvent("onboarding_completed", {
      landing:
        finishPath === "/patients"
          ? "patients"
          : finishPath === "/calendar"
            ? "calendar"
            : "today",
    })
    finishTour(landingPath())
  }
  const finishPath = landingPath()
  const finishLabel =
    finishPath === "/patients"
      ? "Go to Patients"
      : finishPath === "/calendar"
        ? "Go to Calendar"
        : "Go to Today"
  const handleOpenTeam = () => finishTour("/team")

  // One-time rating-only satisfaction survey at completion (manual
  // display; never during clinical work). See api/survey.ts.
  React.useEffect(() => {
    if (step === 5) maybeDisplayOnboardingSurvey(userId)
  }, [step, userId])
  const CHAPTER_NAMES = ["welcome", "connected_day", "role", "personalize", "drag"] as const
  const goNext = () => {
    const chapter = CHAPTER_NAMES[step]
    if (chapter) {
      reportTelemetryEvent("onboarding_step_completed", { step, chapter })
    }
    setStep((current) => Math.min(5, current + 1))
  }
  const goBack = () => setStep((current) => Math.max(0, current - 1))

  const chapter = (() => {
    switch (step) {
      case 0:
        return <WelcomeChapter />
      case 1:
        return (
          <React.Suspense fallback={<ChapterFallback />}>
            <ConnectedDayDemo />
          </React.Suspense>
        )
      case 2:
        return <RoleWorkspaceChapter />
      case 3:
        return (
          <React.Suspense fallback={<ChapterFallback />}>
            <PersonalizeChapter />
          </React.Suspense>
        )
      case 4:
        return (
          <React.Suspense fallback={<ChapterFallback />}>
            <AppointmentDragDemo />
          </React.Suspense>
        )
      default:
        return (
          <CompletionChapter
            onFinish={handleFinish}
            onOpenTeam={handleOpenTeam}
            primaryLabel={finishLabel}
          />
        )
    }
  })()

  return (
    <OnboardingLayout
      step={step}
      announcementTitle={ANNOUNCEMENT_TITLES[step]}
      onBack={goBack}
      onContinue={step < 5 ? goNext : undefined}
      continueLabel={step === 0 ? "Let's get started" : "Continue"}
      onSkip={handleSkip}
    >
      {chapter}
    </OnboardingLayout>
  )
}
