import * as React from "react"
import { Volume2, VolumeX } from "lucide-react"
import {
  isOnboardingSoundEnabled,
  setOnboardingSoundEnabled,
  subscribeOnboardingSound,
} from "@/shared/lib/ui-sounds"
import { Button } from "@/shared/ui/primitives/button"
import { TOUR_CHAPTERS, WelcomeStep } from "./chapters.tsx"
import { TourProvider, useTour } from "./useTour.tsx"
import { Spotlight } from "./Spotlight.tsx"
import { Coachmark } from "./Coachmark.tsx"
import { ArrowGuide, type ArrowGuidePoint } from "./ArrowGuide.tsx"
import type { TargetRect, TourRenderBodyApi } from "./types.ts"

/**
 * TourHost: the single mounted instance of the interactive tour.
 * Owns no session state itself — `TourProvider` (useTour.tsx) is the
 * machine; this file renders its phases:
 *
 * - `welcome`    → the chapters agent's WelcomeStep (+ sound toggle)
 * - chapter flow → Spotlight + ArrowGuide + Coachmark per chapter
 * - `completed`  → the ready chapter's body in a centered coachmark
 *
 * Exit semantics: coachmark X = exit-resume (persists in_progress at
 * the current chapter); footer "Skip tour" = complete-suppress
 * (persists `skipped`); Welcome "Not now" = `skipped` at step 0.
 */

export function SoundToggle() {
  const [enabled, setEnabled] = React.useState<boolean>(isOnboardingSoundEnabled)
  // Stay in sync with the WelcomeStep toggle and any other surface.
  React.useEffect(
    () =>
      subscribeOnboardingSound(() => {
        setEnabled(isOnboardingSoundEnabled())
      }),
    [],
  )
  const toggle = () => {
    setOnboardingSoundEnabled(!isOnboardingSoundEnabled())
  }
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      onClick={toggle}
      aria-pressed={enabled}
      aria-label={enabled ? "Mute tour sounds" : "Unmute tour sounds"}
      className="shrink-0 text-text-muted"
    >
      {enabled ? (
        <Volume2 aria-hidden="true" />
      ) : (
        <VolumeX aria-hidden="true" />
      )}
    </Button>
  )
}

function nearestPointOnRect(
  rect: TargetRect,
  point: ArrowGuidePoint,
): ArrowGuidePoint {
  return {
    x: Math.min(Math.max(point.x, rect.x), rect.x + rect.width),
    y: Math.min(Math.max(point.y, rect.y), rect.y + rect.height),
  }
}

function TourHostView() {
  const tour = useTour()
  const {
    phase,
    index,
    snapshot,
    currentChapter,
    completedIds,
    targetEl,
    anchorRect,
    coachmarkRect,
    reduced,
    finishPath,
  } = tour

  // Escape: welcome → Not now (skipped); mid-chapter → exit-resume.
  // Never while editing a field.
  React.useEffect(() => {
    if (phase !== "awaiting-action" && phase !== "welcome") return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return
      const el = event.target as HTMLElement | null
      const field =
        el && typeof el.closest === "function"
          ? el.closest("input, textarea, select, [contenteditable='true']")
          : null
      if (field) {
        const isRadio =
          field instanceof HTMLInputElement && field.type === "radio"
        if (!isRadio) return
      }
      if (phase === "welcome") tour.notNow()
      else tour.exitResume()
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  if (phase === "welcome") {
    return (
      <div className="pointer-events-none fixed inset-0 z-[45] flex items-center justify-center p-4">
        <div className="pointer-events-auto max-h-full min-h-0 overflow-y-auto">
          <WelcomeStep
            onStart={() => {
              tour.begin()
            }}
            onNotNow={() => {
              tour.notNow()
            }}
          />
        </div>
      </div>
    )
  }

  const showCoachmark =
    phase === "revealing" ||
    phase === "awaiting-action" ||
    phase === "transitioning" ||
    phase === "completed"
  // Keep the spotlight mounted across preparing/navigating/waiting
  // phases so the hole travels (continuity) instead of remounting.
  const overlayActive =
    Boolean(targetEl) &&
    !["inactive", "exited", "welcome", "completed"].includes(phase)
  if (!showCoachmark || !currentChapter) {
    return overlayActive ? (
      <Spotlight target={targetEl} visible reduced={reduced} />
    ) : null
  }

  const chapter = currentChapter
  const isCompletedPhase = phase === "completed"
  const alreadyCompleted =
    !isCompletedPhase && completedIds.includes(chapter.id)

  const renderApi: TourRenderBodyApi = {
    advance: () => tour.advance(true),
    onAdvance: () => tour.advance(true),
    finish: (path?: string) => tour.finish(path),
    onFinish: (path?: string) => tour.finish(path),
    userId: tour.userId,
  }
  const richBody = chapter.renderBody ? chapter.renderBody(renderApi) : null

  const finishLabel =
    finishPath === "/patients"
      ? "Go to Patients"
      : finishPath === "/calendar"
        ? "Go to Calendar"
        : "Go to Today"

  let onContinue: (() => void) | undefined
  let continueLabel = "Continue"
  let continueVariant: "primary" | "ghost" = "primary"
  if (isCompletedPhase) {
    // The ready body is buttonless by design (chapters.tsx): the
    // coachmark primary finishes the tour.
    continueLabel = finishLabel
    onContinue = () => tour.finish()
  } else if (alreadyCompleted) {
    onContinue = () => tour.advance(false)
  } else if (chapter.actionKind === "info") {
    onContinue = () => tour.advance(false)
  } else if (
    chapter.actionKind === "navigate" ||
    chapter.actionKind === "palette"
  ) {
    onContinue = () => tour.advance(false)
    continueVariant = "ghost"
  } else if (!richBody) {
    // practice/personalize/passkey without a body: never strand.
    onContinue = () => tour.advance(false)
  }

  const showSpotlight = !isCompletedPhase && Boolean(targetEl)
  const arrowFrom: ArrowGuidePoint | null =
    showSpotlight && anchorRect
      ? { x: anchorRect.x + anchorRect.width / 2, y: anchorRect.y + anchorRect.height / 2 }
      : null
  const arrowTo: ArrowGuidePoint | null =
    arrowFrom && coachmarkRect
      ? nearestPointOnRect(coachmarkRect, arrowFrom)
      : null

  return (
    <>
      <Spotlight target={targetEl} visible={showSpotlight} reduced={reduced} />
      {arrowFrom && arrowTo ? (
        <ArrowGuide
          key={`${chapter.id}-${index}-arrow`}
          from={arrowFrom}
          to={arrowTo}
          visible
          reduced={reduced}
        />
      ) : null}
      <Coachmark
        key={`${chapter.id}-${index}`}
        title={chapter.coachmarkTitle ?? chapter.title}
        body={chapter.coachmarkBody ?? chapter.body}
        hint={chapter.actionHint}
        placement={chapter.placement ?? "bottom"}
        anchorRect={isCompletedPhase ? null : anchorRect}
        chapterIndex={index}
        chapterCount={snapshot.length}
        completedCount={completedIds.length}
        onBack={index > 0 ? () => tour.back() : undefined}
        onContinue={onContinue}
        continueLabel={continueLabel}
        continueVariant={continueVariant}
        onSkip={isCompletedPhase ? undefined : () => tour.skipTour()}
        onExit={() => tour.exitResume()}
        soundToggle={<SoundToggle />}
        autoFocusCard={chapter.actionKind !== "navigate"}
        wide={chapter.wide}
        reduced={reduced}
        onPlace={tour.setCoachmarkRect}
      >
        {richBody}
      </Coachmark>
    </>
  )
}

export function TourHost() {
  return (
    <TourProvider chapters={TOUR_CHAPTERS}>
      <TourHostView />
    </TourProvider>
  )
}
