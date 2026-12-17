import * as React from "react"
import { cn } from "@/shared/lib/utils"
import { getTargetRect } from "./targets.ts"
import { useTourReducedMotion } from "./useTour.tsx"

/**
 * Spotlight hole over the current tour target:
 * - Visual backdrop + border: single full-viewport `<svg>` with a
 *   `<mask>` rounded-rectangle (`rx=10`) cutout and matching `<rect>`
 *   accent border (`z-[43]`), so there is zero layout/paint churn on
 *   HTML frames and zero sharp corner artifacts.
 * - Pointer isolation: four transparent hit-blocker slabs outside the
 *   hole block accidental clinical clicks while letting clicks inside
 *   the hole pass through to the target.
 *
 * Rect travel between targets uses a bounded 280ms ease-out rAF tween
 * tracking `goalRectRef` separately from `holeRef` so Effect 2's
 * initial `ResizeObserver` observation never cancels the travel tween
 * on frame 1.
 */

const PAD = 4
const CUTOUT_RADIUS = 10
const TRAVEL_MS = 280
const PULSE_MS = 420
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
  const goalRectRef = React.useRef<HoleRect | null>(null)
  const currentRenderedRef = React.useRef<HoleRect | null>(null)
  const cutoutRef = React.useRef<SVGRectElement | null>(null)
  const borderRectRef = React.useRef<SVGRectElement | null>(null)
  const pulseAnimRef = React.useRef<Animation | null>(null)
  const pulseRafRef = React.useRef<number>(0)
  const travelRafRef = React.useRef<number>(0)

  const applySvgRect = React.useCallback((r: HoleRect) => {
    currentRenderedRef.current = r
    const w = String(Math.max(0, r.width))
    const h = String(Math.max(0, r.height))
    const x = String(r.x)
    const y = String(r.y)
    for (const node of [cutoutRef.current, borderRectRef.current]) {
      if (node) {
        node.setAttribute("x", x)
        node.setAttribute("y", y)
        node.setAttribute("width", w)
        node.setAttribute("height", h)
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
    goalRectRef.current = next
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
          const el = borderRectRef.current
          if (!el || reduced) return
          pulseAnimRef.current = el.animate(
            [
              { strokeOpacity: "0.4" },
              { strokeOpacity: "1" },
              { strokeOpacity: "0.9" },
            ],
            { duration: PULSE_MS, easing: EASE_OUT_CSS },
          )
        })
      }
      return
    }

    const from = currentRenderedRef.current ?? prev
    cancelAnimations()
    // Record destination immediately so ResizeObserver's initial tick
    // sees goalRectRef === next and does not kill this travel tween.
    goalRectRef.current = next
    const start = performance.now()
    const step = (now: number) => {
      const elapsed = Math.max(0, now - start)
      const rawT = Math.min(1, elapsed / TRAVEL_MS)
      const eased = easeOutQuint(rawT)
      const current = lerpRect(from, next, eased)
      applySvgRect(current)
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
  }, [target, visible, reduced, cancelAnimations, commitHole, applySvgRect])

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
        const goal = goalRectRef.current
        if (goal && sameRect(goal, next)) return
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
          fillOpacity="0.52"
          mask={`url(#${maskId})`}
        />
        <rect
          ref={borderRectRef}
          x={hole.x}
          y={hole.y}
          width={Math.max(0, hole.width)}
          height={Math.max(0, hole.height)}
          rx={CUTOUT_RADIUS}
          ry={CUTOUT_RADIUS}
          fill="none"
          stroke="var(--color-primary)"
          strokeWidth={1.75}
          strokeOpacity={0.9}
        />
      </svg>
      {FRAME_KEYS.map((key) => (
        <div
          key={key}
          className={cn("pointer-events-auto absolute bg-transparent")}
          style={rectStyle(frames[key])}
        />
      ))}
    </div>
  )
}
