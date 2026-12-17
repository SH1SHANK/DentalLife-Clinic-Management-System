import * as React from "react"
import { ChevronLeft, X } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { cn } from "@/shared/lib/utils"
import type { CoachmarkPlacement, CoachmarkSize, TargetRect } from "./types.ts"
import { toTargetRect } from "./types.ts"

/**
 * Non-modal coachmark card anchored to the spotlight target (or
 * centered on a dimmed backdrop for practice / rich / completion stages).
 *
 * Content-aware widths:
 *   - `compact`  : 312px (focused nav nudges)
 *   - `standard` : 368px (prevents awkward 3-line single-word wraps)
 *   - `rich`     : 540px (clinical demo, passkey, completion)
 *   - `practice` : 640px (side-by-side desktop calendar drag)
 *
 * Entrance: 190ms origin-aware scale+fade (0.96 -> 1) from the anchor
 * side; instant under reduced motion.
 */

const GAP = 28
const VIEWPORT_MARGIN = 12
const ENTRANCE_MS = 190
const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)"

const SIZE_CLASSES: Record<CoachmarkSize, string> = {
  compact: "w-[min(312px,calc(100vw-1.5rem))]",
  standard: "w-[min(368px,calc(100vw-1.5rem))]",
  rich: "w-[min(540px,calc(100vw-1.5rem))]",
  practice: "w-[min(640px,calc(100vw-1.5rem))]",
}

interface PlacedPos {
  x: number
  y: number
  placement: CoachmarkPlacement
  origin: string
}

function flipPlacement(p: CoachmarkPlacement): CoachmarkPlacement {
  switch (p) {
    case "top":
      return "bottom"
    case "bottom":
      return "top"
    case "left":
      return "right"
    case "right":
      return "left"
  }
}

function originFor(placement: CoachmarkPlacement): string {
  switch (placement) {
    case "bottom":
      return "center top"
    case "top":
      return "center bottom"
    case "left":
      return "right center"
    case "right":
      return "left center"
  }
}

function idealPos(
  placement: CoachmarkPlacement,
  anchor: TargetRect,
  cardW: number,
  cardH: number,
): { x: number; y: number } {
  const centerX = anchor.x + anchor.width / 2
  const centerY = anchor.y + anchor.height / 2
  switch (placement) {
    case "bottom":
      return { x: centerX - cardW / 2, y: anchor.y + anchor.height + GAP }
    case "top":
      return { x: centerX - cardW / 2, y: anchor.y - GAP - cardH }
    case "left":
      return { x: anchor.x - GAP - cardW, y: centerY - cardH / 2 }
    case "right":
      return { x: anchor.x + anchor.width + GAP, y: centerY - cardH / 2 }
  }
}

function overflowsMainAxis(
  placement: CoachmarkPlacement,
  pos: { x: number; y: number },
  cardW: number,
  cardH: number,
): boolean {
  const vw = window.innerWidth
  const vh = window.innerHeight
  if (placement === "bottom") return pos.y + cardH > vh - VIEWPORT_MARGIN
  if (placement === "top") return pos.y < VIEWPORT_MARGIN
  if (placement === "left") return pos.x < VIEWPORT_MARGIN
  return pos.x + cardW > vw - VIEWPORT_MARGIN
}

function computePlaced(
  preferred: CoachmarkPlacement,
  anchor: TargetRect | null,
  cardW: number,
  cardH: number,
): PlacedPos {
  const vw = window.innerWidth
  const vh = window.innerHeight
  if (!anchor) {
    return {
      x: Math.max(VIEWPORT_MARGIN, (vw - cardW) / 2),
      y: Math.max(VIEWPORT_MARGIN, (vh - cardH) / 2),
      placement: preferred,
      origin: "center center",
    }
  }
  let placement = preferred
  let pos = idealPos(placement, anchor, cardW, cardH)
  if (overflowsMainAxis(placement, pos, cardW, cardH)) {
    const flipped = flipPlacement(placement)
    const flippedPos = idealPos(flipped, anchor, cardW, cardH)
    if (!overflowsMainAxis(flipped, flippedPos, cardW, cardH)) {
      placement = flipped
      pos = flippedPos
    }
  }
  return {
    x: Math.min(Math.max(pos.x, VIEWPORT_MARGIN), Math.max(VIEWPORT_MARGIN, vw - cardW - VIEWPORT_MARGIN)),
    y: Math.min(Math.max(pos.y, VIEWPORT_MARGIN), Math.max(VIEWPORT_MARGIN, vh - cardH - VIEWPORT_MARGIN)),
    placement,
    origin: originFor(placement),
  }
}

export interface CoachmarkProps {
  title: string
  body: string
  badge?: string
  hint?: string
  placement: CoachmarkPlacement
  anchorRect: TargetRect | null
  chapterIndex: number
  chapterCount: number
  completedCount: number
  onBack?: () => void
  onContinue?: () => void
  continueLabel?: string
  continueVariant?: "primary" | "ghost"
  onSkip?: () => void
  onExit: () => void
  audioControls?: React.ReactNode
  autoFocusCard?: boolean
  reduced?: boolean
  /** Reports the placed card rect (for the arrow guide endpoint). */
  onPlace?: (rect: TargetRect | null) => void
  /** Content-aware width variant. */
  size?: CoachmarkSize
  children?: React.ReactNode
}

export function Coachmark({
  title,
  body,
  badge,
  hint,
  placement,
  anchorRect,
  chapterIndex,
  chapterCount,
  completedCount,
  onBack,
  onContinue,
  continueLabel = "Continue",
  continueVariant = "primary",
  onSkip,
  onExit,
  audioControls,
  autoFocusCard = false,
  reduced = false,
  onPlace,
  size = "standard",
  children,
}: CoachmarkProps) {
  const cardRef = React.useRef<HTMLDivElement | null>(null)
  const animRef = React.useRef<Animation | null>(null)
  const placedRef = React.useRef<PlacedPos | null>(null)
  const [placed, setPlaced] = React.useState<PlacedPos | null>(null)
  const enteredRef = React.useRef(false)
  const onPlaceRef = React.useRef(onPlace)
  onPlaceRef.current = onPlace

  const measureAndPlace = React.useCallback(() => {
    const card = cardRef.current
    if (!card) return
    const cardW = card.offsetWidth
    const cardH = card.offsetHeight
    if (cardW === 0 || cardH === 0) return
    const next = computePlaced(placement, anchorRect, cardW, cardH)
    const prev = placedRef.current
    if (
      !prev ||
      Math.abs(prev.x - next.x) > 0.5 ||
      Math.abs(prev.y - next.y) > 0.5 ||
      prev.placement !== next.placement
    ) {
      placedRef.current = next
      setPlaced(next)
    }
  }, [placement, anchorRect])

  // Measure pre-paint and compute placement.
  React.useLayoutEffect(() => {
    measureAndPlace()
  }, [measureAndPlace])

  // Once placed (visible on screen), report rect, run entrance once,
  // and focus the card if requested.
  React.useLayoutEffect(() => {
    const card = cardRef.current
    if (!card || !placed) return
    onPlaceRef.current?.(toTargetRect(card.getBoundingClientRect()))
    if (!enteredRef.current) {
      enteredRef.current = true
      if (!reduced) {
        card.style.transformOrigin = placed.origin
        animRef.current?.cancel()
        animRef.current = card.animate(
          [
            { opacity: "0", transform: "scale(0.96)" },
            { opacity: "1", transform: "scale(1)" },
          ],
          { duration: ENTRANCE_MS, easing: EASE_OUT, fill: "backwards" },
        )
      }
      if (autoFocusCard) {
        card.focus({ preventScroll: true })
      }
    }
  }, [placed, reduced, autoFocusCard])

  // Re-place on anchor movement / viewport changes / card resize.
  React.useEffect(() => {
    measureAndPlace()
    const card = cardRef.current
    const observer =
      card && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => measureAndPlace())
        : null
    observer?.observe(card as HTMLElement)
    const onViewport = () => measureAndPlace()
    window.addEventListener("resize", onViewport)
    window.addEventListener("scroll", onViewport, true)
    return () => {
      observer?.disconnect()
      window.removeEventListener("resize", onViewport)
      window.removeEventListener("scroll", onViewport, true)
    }
  }, [measureAndPlace])

  React.useEffect(
    () => () => {
      animRef.current?.cancel()
      onPlaceRef.current?.(null)
    },
    [],
  )

  const headingId = React.useId()

  return (
    <div
      ref={cardRef}
      role="group"
      aria-labelledby={headingId}
      tabIndex={-1}
      className={cn(
        "fixed z-[45] max-h-[calc(100dvh-1.5rem)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-4.5 shadow-elev-5 outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:p-5",
        SIZE_CLASSES[size],
      )}
      style={
        placed
          ? { left: placed.x, top: placed.y, transformOrigin: placed.origin }
          : { left: -9999, top: -9999, visibility: "hidden" }
      }
    >
      <div className="flex items-start gap-2.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <h2
            id={headingId}
            className="font-heading text-base leading-6 font-semibold tracking-[-0.015em] text-foreground"
          >
            {title}
          </h2>
          {badge ? (
            <span className="inline-flex items-center rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary-hover ring-1 ring-primary/25 ring-inset">
              {badge}
            </span>
          ) : null}
        </div>
        {audioControls}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onExit}
          aria-label="Exit tour"
          className="-mt-1 -mr-1 shrink-0 text-text-muted hover:text-foreground"
        >
          <X aria-hidden="true" />
        </Button>
      </div>

      {body ? (
        <p className="mt-1.5 text-sm leading-6 text-text">{body}</p>
      ) : null}
      {hint ? (
        <p className="mt-1.5 text-xs leading-5 font-medium text-primary">{hint}</p>
      ) : null}

      {chapterCount > 0 ? (
        <p className="sr-only" aria-live="polite">
          {`Step ${chapterIndex + 1} of ${chapterCount}: ${title}.${hint ? ` ${hint}` : ""}`}
        </p>
      ) : null}

      {children ? <div className="mt-3.5">{children}</div> : null}

      {chapterCount > 0 ? (
        <div className="mt-3.5 flex gap-1" aria-hidden="true">
          {Array.from({ length: chapterCount }, (_, i) => {
            const isCurrent = i === chapterIndex
            const isCompleted = !isCurrent && i < completedCount
            return (
              <span
                key={i}
                className={cn(
                  "h-[3px] flex-1 rounded-full bg-border-standard/70",
                  isCompleted && "bg-primary/65",
                  isCurrent && "bg-primary",
                  !reduced &&
                    "transition-[background-color] duration-[var(--motion-select)] ease-[var(--ease-out)]",
                )}
              />
            )
          })}
        </div>
      ) : null}

      <div className="mt-3 flex items-center gap-1.5">
        {onBack && chapterIndex > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="text-text hover:text-foreground"
          >
            <ChevronLeft aria-hidden="true" />
            Back
          </Button>
        ) : null}
        {onSkip ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onSkip}
            className="text-text-muted hover:text-foreground"
          >
            Skip tour
          </Button>
        ) : null}
        {onContinue ? (
          <Button
            type="button"
            variant={continueVariant === "ghost" ? "ghost" : "primary"}
            size={continueVariant === "ghost" ? "sm" : "md"}
            onClick={onContinue}
            className={
              continueVariant === "ghost"
                ? "ml-auto text-text-muted hover:text-foreground"
                : "ml-auto"
            }
          >
            {continueLabel}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
