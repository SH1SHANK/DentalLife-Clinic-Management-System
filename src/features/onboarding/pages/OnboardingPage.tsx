import * as React from "react"
import { useNavigate } from "react-router"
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

// Lazy chapters owned by parallel agents (B2 demo, B3 personalize).
// Agreed contracts: `ConnectedDayDemo` / `AppointmentDragDemo` from
// ../demo/*, `PersonalizeChapter` from ../personalize/*, each
// accepting an optional `onReady` callback.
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

const DEMO_STEPS: ReadonlySet<number> = new Set([1, 4])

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

export function OnboardingPage() {
  const navigate = useNavigate()
  const { userId, can } = useAuth()

  // Restore-on-mount: arm an explicit in-progress marker at step 0 only
  // when this device has none yet (resume never resets progress).
  const [restoredStep] = React.useState(() =>
    userId ? (getOnboardingState(userId)?.step ?? 0) : 0,
  )
  React.useEffect(() => {
    if (!userId) return
    if (!getOnboardingState(userId)) {
      setOnboardingState(userId, { status: "in_progress", step: 0 })
    }
    // Mount-once restore; userId is stable for this route's mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [step, setStep] = React.useState(restoredStep)

  // Persist every step change (status preserved by the state API).
  React.useEffect(() => {
    if (!userId) return
    setOnboardingState(userId, { step })
  }, [userId, step])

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

  const handleSkip = () => finishTour(landingPath())
  const handleFinish = () => finishTour("/today")
  const handleOpenTeam = () => finishTour("/team")
  const goNext = () => setStep((current) => Math.min(5, current + 1))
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
          <CompletionChapter onFinish={handleFinish} onOpenTeam={handleOpenTeam} />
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
      skipOnEscape={!DEMO_STEPS.has(step)}
    >
      {chapter}
    </OnboardingLayout>
  )
}
