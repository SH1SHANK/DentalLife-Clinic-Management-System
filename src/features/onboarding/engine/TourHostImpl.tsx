import * as React from "react"
import { Music, Volume2, VolumeX } from "lucide-react"
import {
  isOnboardingMusicEnabled,
  isOnboardingSoundEnabled,
  setOnboardingMusicEnabled,
  setOnboardingSoundEnabled,
  subscribeOnboardingMusic,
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
 * - chapter flow → Spotlight (or centered scrim) + anchored ArrowGuide + Coachmark
 *                  (stepped aside cleanly while command palette is open)
 * - `completed`  → the ready chapter's body in a centered completion stage
 */

const SPOTLIGHT_PAD = 4
const ARROW_SPOT_CLEARANCE = 4
const MIN_ARROW_GAP = 14

export function AudioControls() {
  const [sfxOn, setSfxOn] = React.useState<boolean>(isOnboardingSoundEnabled)
  const [musicOn, setMusicOn] = React.useState<boolean>(isOnboardingMusicEnabled)
  React.useEffect(() => {
    const unsubSfx = subscribeOnboardingSound(() =>
      setSfxOn(isOnboardingSoundEnabled()),
    )
    const unsubMusic = subscribeOnboardingMusic(() =>
      setMusicOn(isOnboardingMusicEnabled()),
    )
    return () => {
      unsubSfx()
      unsubMusic()
    }
  }, [])
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={() => setOnboardingSoundEnabled(!isOnboardingSoundEnabled())}
        aria-pressed={sfxOn}
        aria-label="Tour sound effects"
        title={sfxOn ? "Sound effects on" : "Sound effects off"}
        className="shrink-0 text-text-muted hover:text-foreground"
      >
        {sfxOn ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={() => setOnboardingMusicEnabled(!isOnboardingMusicEnabled())}
        aria-pressed={musicOn}
        aria-label="Background music"
        title={musicOn ? "Background music on" : "Background music off"}
        className={
          musicOn
            ? "shrink-0 text-primary hover:text-primary-hover"
            : "shrink-0 text-text-muted opacity-70 hover:opacity-100"
        }
      >
        <Music aria-hidden="true" />
      </Button>
    </div>
  )
}

function clamp(value: number, min: number, max: number): number {
  return min > max ? (min + max) / 2 : Math.min(Math.max(value, min), max)
}

/**
 * Anchor an arrow cleanly from the Coachmark's facing outer edge TO
 * the Spotlight's outer boundary (+4px clearance). Suppresses arrows
 * when the spotlighted region is broad (obvious spatial relationship)
 * or when the edge-to-edge gap is too tight (<18px).
 */
function computeArrowEndpoints(
  coachmarkRect: TargetRect,
  anchorRect: TargetRect,
): { from: ArrowGuidePoint; to: ArrowGuidePoint } | null {
  const spot = {
    x: anchorRect.x - SPOTLIGHT_PAD,
    y: anchorRect.y - SPOTLIGHT_PAD,
    width: anchorRect.width + SPOTLIGHT_PAD * 2,
    height: anchorRect.height + SPOTLIGHT_PAD * 2,
    right: anchorRect.right + SPOTLIGHT_PAD,
    bottom: anchorRect.bottom + SPOTLIGHT_PAD,
  }
  // Large multi-panel sections (like Settings Theme+Accent) are obvious
  // without an arrow; drawing one risks visual clutter.
  if (spot.width > 360 && spot.height > 260) return null

  const spotCx = spot.x + spot.width / 2
  const spotCy = spot.y + spot.height / 2

  // Determine outer-edge clearance on each side
  const cardAbove = spot.y - coachmarkRect.bottom
  const cardBelow = coachmarkRect.y - spot.bottom
  const cardLeft = spot.x - coachmarkRect.right
  const cardRight = coachmarkRect.x - spot.right

  const verticalGap = Math.max(cardAbove, cardBelow)
  const horizontalGap = Math.max(cardLeft, cardRight)

  let from: ArrowGuidePoint
  let to: ArrowGuidePoint

  if (verticalGap >= horizontalGap) {
    if (verticalGap < MIN_ARROW_GAP) return null
    const overlapLeft = Math.max(coachmarkRect.x + 18, spot.x + 8)
    const overlapRight = Math.min(coachmarkRect.right - 18, spot.right - 8)
    const fromX =
      overlapLeft <= overlapRight
        ? clamp(spotCx, overlapLeft, overlapRight)
        : clamp(spotCx, coachmarkRect.x + 18, coachmarkRect.right - 18)
    const toX = clamp(fromX, spot.x + 8, spot.right - 8)

    if (cardBelow >= cardAbove) {
      from = { x: fromX, y: coachmarkRect.y - 2 }
      to = { x: toX, y: spot.bottom + ARROW_SPOT_CLEARANCE }
    } else {
      from = { x: fromX, y: coachmarkRect.bottom + 2 }
      to = { x: toX, y: spot.y - ARROW_SPOT_CLEARANCE }
    }
  } else {
    if (horizontalGap < MIN_ARROW_GAP) return null
    const overlapTop = Math.max(coachmarkRect.y + 18, spot.y + 8)
    const overlapBottom = Math.min(coachmarkRect.bottom - 18, spot.bottom - 8)
    const fromY =
      overlapTop <= overlapBottom
        ? clamp(spotCy, overlapTop, overlapBottom)
        : clamp(spotCy, coachmarkRect.y + 18, coachmarkRect.bottom - 18)
    const toY = clamp(fromY, spot.y + 8, spot.bottom - 8)

    if (cardRight >= cardLeft) {
      from = { x: coachmarkRect.x - 2, y: fromY }
      to = { x: spot.right + ARROW_SPOT_CLEARANCE, y: toY }
    } else {
      from = { x: coachmarkRect.right + 2, y: fromY }
      to = { x: spot.x - ARROW_SPOT_CLEARANCE, y: toY }
    }
  }

  const dist = Math.hypot(to.x - from.x, to.y - from.y)
  return dist >= MIN_ARROW_GAP ? { from, to } : null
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
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            const target = event.currentTarget as HTMLElement | null
            target?.focus({ preventScroll: true })
          }}
          className="max-w-md border-0 bg-transparent p-0 shadow-none outline-none"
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
  } else if (chapter.actionKind === "info" || chapter.showContinue) {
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
  const arrow =
    showSpotlight && anchorRect && coachmarkRect
      ? computeArrowEndpoints(coachmarkRect, anchorRect)
      : null

  return (
    <>
      {showSpotlight ? (
        <Spotlight target={targetEl} visible reduced={reduced} />
      ) : (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[43] bg-black/52 backdrop-blur-[2px]"
        />
      )}
      {arrow ? (
        <ArrowGuide
          key={`${chapter.id}-${index}-arrow`}
          from={arrow.from}
          to={arrow.to}
          visible
          reduced={reduced}
        />
      ) : null}
      <Coachmark
        key={`${chapter.id}-${index}`}
        title={chapter.coachmarkTitle ?? chapter.title}
        body={chapter.coachmarkBody ?? chapter.body}
        badge={chapter.badge}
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
        audioControls={<AudioControls />}
        autoFocusCard={chapter.actionKind !== "navigate" || !targetEl}
        size={chapter.size ?? (isCompletedPhase ? "rich" : "standard")}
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
