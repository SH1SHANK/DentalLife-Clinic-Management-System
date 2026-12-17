import * as React from "react"
import { cn } from "@/shared/lib/utils"
import { getTargetRect } from "./targets.ts"
import { useTourReducedMotion } from "./useTour.tsx"

/**
 * Spotlight hole over the current tour target:
 * - Visual backdrop: full-viewport SVG `<mask>` with a crisp
 *   rounded-rectangle (`rx=12`) cutout (no sharp corner artifacts).
 * - Pointer isolation: four transparent hit-blocker slabs outside the
 *   hole block accidental clinical clicks while letting clicks inside
 *   the hole pass through to the target.
 * - Z-index layering: Spotlight (`z-[43]`) < ArrowGuide (`z-[44]`) <
 *   Coachmark (`z-[45]`), so the directional arrow draws cleanly over
 *   the dimmed backdrop.
 *
 * Rect travel between targets uses a bounded 350ms ease-out rAF tween
 * that updates the SVG cutout, hit slabs, and ring in lockstep and is
 * retargetable mid-flight.
 */

const PAD = 6
const CUTOUT_RADIUS = 12
const TRAVEL_MS = 350
const PULSE_MS = 480
const EASE_OUT_CSS = "cubic-bezier(0.16, 1, 0.3, 1)"

interface HoleRect {
  x: number
  y: number
  width: number
  height: number
}

function inflate(el: HTMLElement): HoleRect {
  const rect = getTargetRect(el)
  return {
    x: rect.x - PAD,
    y: rect.y - PAD,
    width: rect.width + PAD * 2,
    height: rect.height + PAD * 2,
  }
}

function sameRect(a: HoleRect, b: HoleRect): boolean {
  return (
    Math.abs(a.x - b.x) < 0.5 &&
    Math.abs(a.y - b.y) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 &&
    Math.abs(a.height - b.height) < 0.5
  )
}

function easeOutQuint(t: number): number {
  const inv = 1 - t
  return 1 - inv * inv * inv * inv * inv
}

function lerpRect(a: HoleRect, b: HoleRect, t: number): HoleRect {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    width: a.width + (b.width - a.width) * t,
    height: a.height + (b.height - a.height) * t,
  }
}

function frameRects(hole: HoleRect): Record<"top" | "bottom" | "left" | "right", HoleRect> {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const x0 = Math.max(0, hole.x)
  const y0 = Math.max(0, hole.y)
  const x1 = Math.min(vw, hole.x + hole.width)
  const y1 = Math.min(vh, hole.y + hole.height)
  return {
    top: { x: 0, y: 0, width: vw, height: Math.max(0, y0) },
    bottom: { x: 0, y: y1, width: vw, height: Math.max(0, vh - y1) },
    left: { x: 0, y: y0, width: Math.max(0, x0), height: Math.max(0, y1 - y0) },
    right: { x: x1, y: y0, width: Math.max(0, vw - x1), height: Math.max(0, y1 - y0) },
  }
}

function rectStyle(rect: HoleRect): React.CSSProperties {
  return { left: rect.x, top: rect.y, width: rect.width, height: rect.height }
}

export interface SpotlightProps {
  target: HTMLElement | null
  visible: boolean
  /** Overrides the internally resolved reduced-motion preference. */
  reduced?: boolean
}

type FrameKey = "top" | "bottom" | "left" | "right"
const FRAME_KEYS: readonly FrameKey[] = ["top", "bottom", "left", "right"]

export function Spotlight({ target, visible, reduced: reducedProp }: SpotlightProps) {
  const systemReduced = useTourReducedMotion()
  const reduced = reducedProp ?? systemReduced
  const maskId = React.useId().replace(/:/g, "")

  const [hole, setHole] = React.useState<HoleRect | null>(null)
  const holeRef = React.useRef<HoleRect | null>(null)
  const currentRenderedRef = React.useRef<HoleRect | null>(null)
  const frameRefs = React.useRef<Record<FrameKey, HTMLDivElement | null>>({
    top: null,
    bottom: null,
    left: null,
    right: null,
  })
  const cutoutRef = React.useRef<SVGRectElement | null>(null)
  const ringRef = React.useRef<HTMLDivElement | null>(null)
  const pulseAnimRef = React.useRef<Animation | null>(null)
  const pulseRafRef = React.useRef<number>(0)
  const travelRafRef = React.useRef<number>(0)

  const applyVisualRect = React.useCallback((r: HoleRect) => {
    currentRenderedRef.current = r
    const cutout = cutoutRef.current
    if (cutout) {
      cutout.setAttribute("x", String(r.x))
      cutout.setAttribute("y", String(r.y))
      cutout.setAttribute("width", String(Math.max(0, r.width)))
      cutout.setAttribute("height", String(Math.max(0, r.height)))
    }
    const ring = ringRef.current
    if (ring) {
      ring.style.left = `${r.x}px`
      ring.style.top = `${r.y}px`
      ring.style.width = `${r.width}px`
      ring.style.height = `${r.height}px`
    }
    const frames = frameRects(r)
    for (const key of FRAME_KEYS) {
      const el = frameRefs.current[key]
      if (el) {
        el.style.left = `${frames[key].x}px`
        el.style.top = `${frames[key].y}px`
        el.style.width = `${frames[key].width}px`
        el.style.height = `${frames[key].height}px`
      }
    }
  }, [])

  const cancelAnimations = React.useCallback(() => {
    if (pulseRafRef.current) {
      cancelAnimationFrame(pulseRafRef.current)
      pulseRafRef.current = 0
    }
    if (travelRafRef.current) {
      cancelAnimationFrame(travelRafRef.current)
      travelRafRef.current = 0
    }
    if (pulseAnimRef.current) {
      try {
        pulseAnimRef.current.cancel()
      } catch {
        // Already cancelled/finished.
      }
      pulseAnimRef.current = null
    }
  }, [])

  const commitHole = React.useCallback((next: HoleRect | null) => {
    holeRef.current = next
    currentRenderedRef.current = next
    setHole(next)
  }, [])

  // Retarget / reveal / hide whenever target or visibility changes.
  React.useEffect(() => {
    if (!visible || !target) {
      cancelAnimations()
      if (holeRef.current !== null) commitHole(null)
      return
    }
    const next = inflate(target)
    const prev = holeRef.current
    if (prev && sameRect(prev, next)) return

    if (reduced || !prev) {
      cancelAnimations()
      commitHole(next)
      if (!prev && !reduced) {
        pulseRafRef.current = requestAnimationFrame(() => {
          pulseRafRef.current = 0
          const el = ringRef.current
          if (!el || reduced) return
          pulseAnimRef.current = el.animate(
            [
              { transform: "scale(1)" },
              { transform: "scale(1.025)" },
              { transform: "scale(1)" },
            ],
            { duration: PULSE_MS, easing: EASE_OUT_CSS },
          )
        })
      }
      return
    }

    const from = currentRenderedRef.current ?? prev
    cancelAnimations()
    const start = performance.now()
    const step = (now: number) => {
      const elapsed = now - start
      const rawT = Math.min(1, elapsed / TRAVEL_MS)
      const eased = easeOutQuint(rawT)
      const current = lerpRect(from, next, eased)
      applyVisualRect(current)
      if (rawT < 1) {
        travelRafRef.current = requestAnimationFrame(step)
      } else {
        travelRafRef.current = 0
        commitHole(next)
      }
    }
    travelRafRef.current = requestAnimationFrame(step)

    return () => {
      if (travelRafRef.current) {
        cancelAnimationFrame(travelRafRef.current)
        travelRafRef.current = 0
      }
    }
  }, [target, visible, reduced, cancelAnimations, commitHole, applyVisualRect])

  // Instant tracking on target resize, viewport resize, or scroll.
  React.useEffect(() => {
    if (!visible || !target) return
    let raf = 0
    let scheduled = false
    const update = () => {
      if (scheduled) return
      scheduled = true
      raf = requestAnimationFrame(() => {
        scheduled = false
        const next = inflate(target)
        const prev = holeRef.current
        if (prev && sameRect(prev, next)) return
        cancelAnimations()
        commitHole(next)
      })
    }
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null
    observer?.observe(target)
    window.addEventListener("resize", update)
    window.addEventListener("scroll", update, true)
    return () => {
      observer?.disconnect()
      cancelAnimationFrame(raf)
      window.removeEventListener("resize", update)
      window.removeEventListener("scroll", update, true)
    }
  }, [target, visible, cancelAnimations, commitHole])

  React.useEffect(() => cancelAnimations, [cancelAnimations])

  if (!hole) return null
  const frames = frameRects(hole)

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[43]">
      <svg
        className="pointer-events-none fixed inset-0 h-full w-full"
        width="100%"
        height="100%"
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            <rect
              ref={cutoutRef}
              x={hole.x}
              y={hole.y}
              width={Math.max(0, hole.width)}
              height={Math.max(0, hole.height)}
              rx={CUTOUT_RADIUS}
              ry={CUTOUT_RADIUS}
              fill="black"
            />
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="black"
          fillOpacity="0.48"
          mask={`url(#${maskId})`}
        />
      </svg>
      {FRAME_KEYS.map((key) => (
        <div
          key={key}
          ref={(el) => {
            frameRefs.current[key] = el
          }}
          className="pointer-events-auto absolute bg-transparent"
          style={rectStyle(frames[key])}
        />
      ))}
      <div
        ref={ringRef}
        className={cn(
          "pointer-events-none absolute rounded-xl border-2 border-primary shadow-elev-3 ring-4 ring-primary/25",
        )}
        style={rectStyle(hole)}
      />
    </div>
  )
}
