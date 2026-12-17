import * as React from "react"
import { useTourReducedMotion } from "./useTour.tsx"

/**
 * Curved guide arrow from the spotlight target to the coachmark.
 *
 * A quadratic bezier whose control point is offset perpendicular to
 * the chord by `distance * 0.25` (clamped), drawn in with a WAAPI
 * stroke-dashoffset animation (line drawing, 450ms ease-out) on
 * mount. Reduced motion renders the full static path. The parent
 * (TourHost) passes fresh `from`/`to` coordinates as the target and
 * coachmark move; a resize listener re-renders in place.
 */

const DRAW_MS = 450
const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)"
const MIN_OFFSET = 16
const MAX_OFFSET = 72
const MIN_VISIBLE_DISTANCE = 8

export interface ArrowGuidePoint {
  x: number
  y: number
}

export interface ArrowGuideProps {
  from: ArrowGuidePoint
  to: ArrowGuidePoint
  visible: boolean
  /** Overrides the internally resolved reduced-motion preference. */
  reduced?: boolean
}

interface Curve {
  d: string
  arrowPoints: string
  length: number
}

function buildCurve(from: ArrowGuidePoint, to: ArrowGuidePoint): Curve {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const dist = Math.hypot(dx, dy)
  const ux = dist > 0 ? dx / dist : 0
  const uy = dist > 0 ? dy / dist : 0
  // Perpendicular, biased to bend upward (negative y) for a calm arc.
  let px = -uy
  let py = ux
  if (py > 0 || (py === 0 && px < 0)) {
    px = -px
    py = -py
  }
  const offset = Math.min(MAX_OFFSET, Math.max(MIN_OFFSET, dist * 0.25))
  const cx = (from.x + to.x) / 2 + px * offset
  const cy = (from.y + to.y) / 2 + py * offset

  // End tangent of the quadratic at t=1 points from control to tip.
  const tx = to.x - cx
  const ty = to.y - cy
  const tLen = Math.hypot(tx, ty) || 1
  const nx = tx / tLen
  const ny = ty / tLen
  const headLen = 11
  const headHalf = 4.5
  const bx = to.x - nx * headLen
  const by = to.y - ny * headLen
  const arrowPoints = [
    `${to.x},${to.y}`,
    `${bx - ny * headHalf},${by + nx * headHalf}`,
    `${bx + ny * headHalf},${by - nx * headHalf}`,
  ].join(" ")

  return {
    d: `M ${from.x} ${from.y} Q ${cx} ${cy} ${to.x} ${to.y}`,
    arrowPoints,
    length: dist,
  }
}

export function ArrowGuide({ from, to, visible, reduced: reducedProp }: ArrowGuideProps) {
  const systemReduced = useTourReducedMotion()
  const reduced = reducedProp ?? systemReduced
  const pathRef = React.useRef<SVGPathElement | null>(null)
  const animRef = React.useRef<Animation | null>(null)
  const [, setResizeTick] = React.useState(0)

  const dist = Math.hypot(to.x - from.x, to.y - from.y)
  const show = visible && dist >= MIN_VISIBLE_DISTANCE
  const curve = React.useMemo(() => buildCurve(from, to), [from, to])

  // Draw-in whenever the guide appears (per-chapter remount via
  // parent key). Reduced motion renders the full static path, and
  // reposition-only updates (scroll) keep the completed stroke.
  React.useEffect(() => {
    const path = pathRef.current
    if (!path || !show || reduced) return
    let length = 0
    try {
      length = path.getTotalLength()
    } catch {
      return
    }
    if (!length) return
    animRef.current?.cancel()
    path.style.strokeDasharray = String(length)
    const anim = path.animate(
      [{ strokeDashoffset: String(length) }, { strokeDashoffset: "0" }],
      { duration: DRAW_MS, easing: EASE_OUT, fill: "backwards" },
    )
    animRef.current = anim
    anim.finished
      .catch(() => undefined)
      .finally(() => {
        path.style.strokeDasharray = ""
        path.style.strokeDashoffset = ""
      })
    return () => {
      anim.cancel()
      path.style.strokeDasharray = ""
      path.style.strokeDashoffset = ""
    }
    // Coords arrive fresh via props after the draw; do not redraw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, reduced])

  React.useEffect(() => {
    const onResize = () => setResizeTick((t) => t + 1)
    window.addEventListener("resize", onResize)
    return () => {
      window.removeEventListener("resize", onResize)
      animRef.current?.cancel()
    }
  }, [])

  if (!show) return null

  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[44] h-full w-full text-primary"
      width="100%"
      height="100%"
    >
      <path
        ref={pathRef}
        d={curve.d}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
      />
      <polygon points={curve.arrowPoints} fill="currentColor" stroke="none" />
    </svg>
  )
}
