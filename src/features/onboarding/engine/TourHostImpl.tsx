import * as React from "react"
import { Volume2, VolumeX } from "lucide-react"
import {
  isOnboardingSoundEnabled,
  setOnboardingSoundEnabled,
  subscribeOnboardingSound,
} from "@/shared/lib/ui-sounds"
import { Button } from "@/shared/ui/primitives/button"
import { Dialog, DialogContent } from "@/shared/ui/primitives/dialog"
import { TOUR_CHAPTERS, WelcomeStep } from "./chapters.tsx"
import { TourProvider, useTour } from "./useTour.tsx"
import { Spotlight } from "./Spotlight.tsx"
import { Coachmark } from "./Coachmark.tsx"
import { ArrowGuide, type ArrowGuidePoint } from "./ArrowGuide.tsx"
import type { TargetRect, TourRenderBodyApi } from "./types.ts"

/**
 * TourHostImpl: the lazy-loaded interactive tour host.
 * Owns no session state itself — `TourProvider` (useTour.tsx) is the
 * machine; this file renders its phases:
 *
 * - `welcome`    → Radix modal Dialog wrapping WelcomeStep (focus trap + Escape)
 * - chapter flow → Spotlight + ArrowGuide + Coachmark per chapter
 *                  (stepped aside cleanly while command palette is open)
 * - `completed`  → the ready chapter's body in a centered coachmark
 */

export function SoundToggle() {
  const [enabled, setEnabled] = React.useState<boolean>(isOnboardingSoundEnabled)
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
    paletteOpen,
    reduced,
    finishPath,
  } = tour

  const previousFocusRef = React.useRef<HTMLElement | null>(null)
  const wasActiveRef = React.useRef(false)

  const isActivePhase = phase !== "inactive" && phase !== "exited"

  // Capture focus before the tour starts and restore it when the tour exits.
  React.useEffect(() => {
    if (isActivePhase && !wasActiveRef.current) {
      wasActiveRef.current = true
      const active = document.activeElement
      previousFocusRef.current = active instanceof HTMLElement ? active : null
    } else if (!isActivePhase && wasActiveRef.current) {
      wasActiveRef.current = false
      const prev = previousFocusRef.current
      previousFocusRef.current = null
      const fallback =
        prev && prev.isConnected
          ? prev
          : document.querySelector<HTMLElement>("main h1, main [tabindex='-1'], main")
      if (fallback) {
        try {
          fallback.focus({ preventScroll: true })
        } catch {
          // Ignore focus restore errors if element is unfocusable.
        }
      }
    }
  }, [isActivePhase])

  // Escape during chapter flow → exit-resume. Never while editing a field,
  // while the command palette is open, or while dragging in Practice mode.
  React.useEffect(() => {
    if (phase !== "awaiting-action" || paletteOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return
      if (document.querySelector('[data-onboarding-drag-active="true"]')) return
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
      tour.exitResume()
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, paletteOpen])

  // On navigate steps, move keyboard focus straight to the spotlighted
  // target link so Enter navigates immediately without losing focus to body.
  React.useEffect(() => {
    if (phase !== "awaiting-action" || paletteOpen) return
    if (currentChapter?.actionKind === "navigate" && targetEl && targetEl.isConnected) {
      try {
        targetEl.focus({ preventScroll: true })
      } catch {
        // Ignore unfocusable targets.
      }
    }
  }, [phase, paletteOpen, currentChapter?.actionKind, targetEl])

  if (phase === "welcome") {
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) tour.notNow()
        }}
      >
        <DialogContent
          showCloseButton={false}
          aria-labelledby="onboarding-welcome-title"
          aria-describedby={undefined}
          className="max-w-md border-0 bg-transparent p-0 shadow-none"
        >
          <WelcomeStep
            onStart={() => {
              tour.begin()
            }}
            onNotNow={() => {
              tour.notNow()
            }}
          />
        </DialogContent>
      </Dialog>
    )
  }

  // Step aside cleanly while the user is exploring the Command Palette.
  if (paletteOpen) return null

  const showCoachmark =
    phase === "revealing" ||
    phase === "awaiting-action" ||
    phase === "transitioning" ||
    phase === "completed"
  if (!showCoachmark || !currentChapter) {
    return null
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
        autoFocusCard={chapter.actionKind !== "navigate" || !targetEl}
        wide={chapter.wide}
        reduced={reduced}
        onPlace={tour.setCoachmarkRect}
      >
        {richBody}
      </Coachmark>
    </>
  )
}

export function TourHostImpl() {
  return (
    <TourProvider chapters={TOUR_CHAPTERS}>
      <TourHostView />
    </TourProvider>
  )
}
