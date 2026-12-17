import * as React from "react"
import { cn } from "@/shared/lib/utils"
import { getTargetRect } from "./targets.ts"
import { useTourReducedMotion } from "./useTour.tsx"

/**
 * Spotlight hole over the current tour target: four dim frames block
 * clicks everywhere outside the hole (the hole itself passes clicks
 * through to the target), plus a primary ring around the hole.
 *
 * Rect travel between targets is a WAAPI animation on the frame/ring
 * elements (350ms, strong ease-out), retargetable mid-flight: an
 * interrupt captures the ring's current animated box as the new
 * start. Tracking updates (scroll/resize/target resize) reposition
 * instantly. Reduced motion (workspace preference or OS media query)
 * jumps instantly and skips the one-shot reveal pulse.
 */

const PAD = 6
const TRAVEL_MS = 350
const PULSE_MS = 500
const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)"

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

/** Frame geometries (top/bottom/left/right slabs) around a hole. */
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

  const [hole, setHole] = React.useState<HoleRect | null>(null)
  const holeRef = React.useRef<HoleRect | null>(null)
  const frameRefs = React.useRef<Record<FrameKey, HTMLDivElement | null>>({
    top: null,
    bottom: null,
    left: null,
    right: null,
  })
  const ringRef = React.useRef<HTMLDivElement | null>(null)
  const animationsRef = React.useRef<Animation[]>([])
  const pulsingRef = React.useRef(false)

  const cancelAnimations = React.useCallback(() => {
    for (const anim of animationsRef.current.splice(0)) {
      try {
        anim.cancel()
      } catch {
        // Already finished/cancelled animations are harmless.
      }
    }
  }, [])

  const commitHole = React.useCallback((next: HoleRect | null) => {
    holeRef.current = next
    setHole(next)
  }, [])

  // Retarget / reveal / hide whenever the target or visibility changes.
  React.useEffect(() => {
    if (!visible || !target) {
      cancelAnimations()
      pulsingRef.current = false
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
        // One-shot pulse on first reveal of this mounting.
        pulsingRef.current = true
        const ring = ringRef.current
        // Ring mounts with the committed hole; pulse next frame.
        requestAnimationFrame(() => {
          const el = ringRef.current ?? ring
          if (!el || reduced) return
          const anim = el.animate(
            [
              { transform: "scale(1)" },
              { transform: "scale(1.03)" },
              { transform: "scale(1)" },
            ],
            { duration: PULSE_MS, easing: EASE_OUT },
          )
          animationsRef.current.push(anim)
          anim.finished
            .catch(() => undefined)
            .finally(() => {
              pulsingRef.current = false
            })
        })
      }
      return
    }

    // Interruptible travel: if a previous animation is in flight,
    // its start is wherever the ring currently is on screen.
    let from = prev
    const ring = ringRef.current
    if (ring && animationsRef.current.length > 0) {
      const box = ring.getBoundingClientRect()
      from = { x: box.x, y: box.y, width: box.width, height: box.height }
    }
    cancelAnimations()

    const fromFrames = frameRects(from)
    const toFrames = frameRects(next)
    const keyframe = (a: HoleRect, b: HoleRect) => [
      { left: `${a.x}px`, top: `${a.y}px`, width: `${a.width}px`, height: `${a.height}px` },
      { left: `${b.x}px`, top: `${b.y}px`, width: `${b.width}px`, height: `${b.height}px` },
    ]
    const created: Animation[] = []
    for (const key of FRAME_KEYS) {
      const el = frameRefs.current[key]
      if (el) {
        created.push(
          el.animate(keyframe(fromFrames[key], toFrames[key]), {
            duration: TRAVEL_MS,
            easing: EASE_OUT,
            fill: "both",
          }),
        )
      }
    }
    if (ring) {
      created.push(
        ring.animate(keyframe(from, next), {
          duration: TRAVEL_MS,
          easing: EASE_OUT,
          fill: "both",
        }),
      )
    }
    animationsRef.current = created
    // The committed hole stays at `prev` until the travel finishes;
    // WAAPI fill overrides the inline geometry in the meantime.
    const ringAnim = created[created.length - 1]
    let committed = false
    const commit = () => {
      if (committed) return
      committed = true
      cancelAnimations()
      commitHole(next)
    }
    if (ringAnim) {
      ringAnim.finished
        .then(commit)
        .catch(() => {
          // Cancelled by a retarget/hide: the newer effect owns state.
        })
    } else {
      commit()
    }
    return () => {
      committed = true
    }
  }, [target, visible, reduced, cancelAnimations, commitHole])

  // Instant tracking: target resize, viewport resize, any scroll.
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

  // Unmount: cancel every WAAPI animation we started.
  React.useEffect(() => cancelAnimations, [cancelAnimations])

  if (!hole) return null
  const frames = frameRects(hole)

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[45]">
      {FRAME_KEYS.map((key) => (
        <div
          key={key}
          ref={(el) => {
            frameRefs.current[key] = el
          }}
          className="pointer-events-auto absolute bg-black/50"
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
