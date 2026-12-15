import * as React from "react"
import { useNavigate } from "react-router"
import { reportRouteView, reportTelemetryEvent } from "@/shared/lib/telemetry-emit"
import { maybeDisplayOnboardingSurvey } from "../api/survey.ts"
import { isPasskeySupported, listPasskeys, useAuth } from "@/features/auth"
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
import type { PasskeyChapterOutcome } from "../components/chapters/PasskeyChapter.tsx"

/**
 * First-run onboarding page (`/welcome`, lazy-loaded by the router,
 * zero props). Six chapters in production DialogContent grammar:
 *
 *   1 Welcome · 2 Connected day (interactive demo) · 3 Role workspace
 *   4 Personalize · 5 Drag to reschedule (interactive demo) · 6 Done
 *
 * Plus, in the passkey-eligible snapshot variant only, a passkey
 * scene between Drag and Done (7 scenes — see below).
 *
 * Demo/personalize/passkey chapters are lazy so the welcome chunk
 * stays light. Progress persists on every step change; Skip and
 * Finish both complete the marker before navigating away.
 */

// Lazy chapters: `ConnectedDayDemo` / `AppointmentDragDemo` from
// ../demo/*, `PersonalizeChapter` from ../personalize/* and
// `PasskeyChapter` from ../components/chapters/*. The demos and
// personalize take zero props (their former advisory onReady wiring
// was dead — the page never passed it) and each renders its own
// chapter heading, from which the layout derives the step
// announcement. PasskeyChapter renders its own heading too and
// receives only userId + advance/settle callbacks.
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
const PasskeyChapter = React.lazy(() =>
  import("../components/chapters/PasskeyChapter.tsx").then((module) => ({
    default: module.PasskeyChapter,
  })),
)

type SceneId =
  | "welcome"
  | "connected_day"
  | "role"
  | "personalize"
  | "drag"
  | "passkey"
  | "completion"

const BASE_SCENES: readonly SceneId[] = [
  "welcome",
  "connected_day",
  "role",
  "personalize",
  "drag",
  "completion",
]

const PASSKEY_SCENES: readonly SceneId[] = [
  "welcome",
  "connected_day",
  "role",
  "personalize",
  "drag",
  "passkey",
  "completion",
]

/**
 * Headlines known to this page, keyed by scene id so the completion
 * title follows whichever index completion lands at in the frozen
 * variant (5 of 6, or 6 of 7). Lazy demo/personalize chapters are
 * omitted: the layout reads their mounted heading instead.
 */
const ANNOUNCEMENT_TITLES: Partial<Record<SceneId, string>> = {
  welcome: "Welcome to a better-organized clinic day.",
  role: "Your workspace, by role",
  passkey: "Use your device to sign in",
  completion: "Everything you need, in one place.",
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

  // Frozen identity for this mount: the passkey snapshot and the
  // passkey panel both use the user present at first render, never a
  // later identity change mid-tour.
  const [mountUserId] = React.useState<string | null>(() => userId)

  // Snapshot-variant scene list, resolved ONCE per mount and frozen
  // for the whole mount (never recomputed): passkey-eligible only
  // when WebAuthn is supported synchronously, a user id is present,
  // and the awaited passkey list is empty. The useState initializer
  // resolves the synchronous failures immediately; the supported
  // case stays `null` until the async list resolves, during which
  // the page renders the layout skeleton with no step denominator.
  // A list failure fails quietly to the base variant.
  const [scenes, setScenes] = React.useState<readonly SceneId[] | null>(() => {
    if (!userId || !isPasskeySupported()) return BASE_SCENES
    return null
  })
  const sceneResolutionRef = React.useRef(false)
  React.useEffect(() => {
    if (scenes !== null || sceneResolutionRef.current) return
    // Unresolved means the initializer already found a present user
    // and synchronous WebAuthn support; only the list is outstanding.
    sceneResolutionRef.current = true
    let cancelled = false
    void (async () => {
      let eligible = false
      try {
        eligible = (await listPasskeys()).length === 0
      } catch {
        eligible = false
      }
      if (cancelled) return
      setScenes(eligible ? PASSKEY_SCENES : BASE_SCENES)
    })()
    return () => {
      cancelled = true
      // A StrictMode remount-effect may retry the resolution; a real
      // unmount simply discards the pending result above.
      sceneResolutionRef.current = false
    }
  }, [scenes])

  // Restore-on-mount (resume never resets progress). Arming a missing
  // marker is left to the persist effect below — setOnboardingState
  // defaults a missing marker to in_progress/step 0 and merges the
  // step — so the marker is written exactly once per step (the former
  // separate mount-arm effect duplicated that write on mount).
  //
  // The persisted step index maps into the CURRENT variant list on
  // resume. Known edge (accepted): if enrollment changes externally
  // between mounts (e.g. a passkey added mid-tour in another tab),
  // indices >= 5 can remap on the next mount — in the base variant
  // index 5 is completion, in the passkey variant it is the passkey
  // scene. Steps 0-4 (welcome…drag) are stable in both variants
  // because passkey is only ever inserted at index 5. The clamp
  // effect below keeps a resumed index inside the frozen variant.
  const [step, setStep] = React.useState(() =>
    userId ? (getOnboardingState(userId)?.step ?? 0) : 0,
  )
  const [direction, setDirection] = React.useState<"forward" | "backward">("forward")
  const [passkeyOutcome, setPasskeyOutcome] =
    React.useState<PasskeyChapterOutcome | null>(null)
  const handlePasskeySettled = React.useCallback((outcome: PasskeyChapterOutcome) => {
    setPasskeyOutcome(outcome)
  }, [])

  // Clamp the restored index into the frozen variant once resolved.
  React.useEffect(() => {
    if (!scenes) return
    const maxStep = scenes.length - 1
    setStep((current) => Math.min(maxStep, Math.max(0, current)))
  }, [scenes])

  // Persist every step change (status preserved by the state API).
  // Deferred while the snapshot is unresolved, and bounded to the
  // frozen variant so an out-of-variant restored index is never
  // written back before the clamp effect settles it.
  React.useEffect(() => {
    if (!userId || !scenes) return
    setOnboardingState(userId, { step: Math.min(step, scenes.length - 1) })
  }, [userId, step, scenes])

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
  // display; never during clinical work). See api/survey.ts. Fires
  // at the frozen variant's completion index, not a fixed step.
  React.useEffect(() => {
    if (!scenes) return
    if (step === scenes.length - 1) maybeDisplayOnboardingSurvey(userId)
  }, [step, userId, scenes])

  const goNext = () => {
    if (!scenes) return
    setDirection("forward")
    const chapter = scenes[step]
    if (chapter && chapter !== "completion") {
      reportTelemetryEvent("onboarding_step_completed", { step, chapter })
    }
    setStep((current) => Math.min(scenes.length - 1, current + 1))
  }
  const goBack = () => {
    if (!scenes) return
    setDirection("backward")
    setStep((current) => Math.max(0, current - 1))
  }

  const totalScenes = scenes?.length ?? 0
  const currentScene = scenes?.[step]
  const isCompletionScene = currentScene === "completion"
  const isPasskeyScene = currentScene === "passkey"

  const chapter = (() => {
    if (!scenes || !currentScene) return <ChapterFallback />
    switch (currentScene) {
      case "welcome":
        return <WelcomeChapter />
      case "connected_day":
        return (
          <React.Suspense fallback={<ChapterFallback />}>
            <ConnectedDayDemo />
          </React.Suspense>
        )
      case "role":
        return <RoleWorkspaceChapter />
      case "personalize":
        return (
          <React.Suspense fallback={<ChapterFallback />}>
            <PersonalizeChapter />
          </React.Suspense>
        )
      case "drag":
        return (
          <React.Suspense fallback={<ChapterFallback />}>
            <AppointmentDragDemo />
          </React.Suspense>
        )
      case "passkey": {
        const passkeyUserId = mountUserId
        if (!passkeyUserId) return <ChapterFallback />
        return (
          <React.Suspense fallback={<ChapterFallback />}>
            <PasskeyChapter
              userId={passkeyUserId}
              onAdvance={goNext}
              settledOutcome={passkeyOutcome}
              onSettled={handlePasskeySettled}
            />
          </React.Suspense>
        )
      }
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
      totalScenes={totalScenes}
      direction={direction}
      announcementTitle={currentScene ? ANNOUNCEMENT_TITLES[currentScene] : undefined}
      onBack={scenes ? goBack : undefined}
      // The passkey panel owns its actions, so the footer Continue
      // is withheld on the passkey scene; Back (and Skip/Escape)
      // keep their usual tour semantics there.
      onContinue={scenes && !isCompletionScene && !isPasskeyScene ? goNext : undefined}
      continueLabel={currentScene === "welcome" ? "Let's get started" : "Continue"}
      onSkip={scenes ? handleSkip : undefined}
    >
      {chapter}
    </OnboardingLayout>
  )
}
