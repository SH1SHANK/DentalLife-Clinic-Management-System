import * as React from "react"
import { useTourReducedMotion } from "./useTour.tsx"

/**
 * Curved directional SVG arrow anchored cleanly from the Coachmark's
 * facing edge to the Spotlight's outer boundary.
 *
 * Draws in over 230ms (strong ease-out) while the arrowhead fades/scales
 * in near stroke completion so the head never floats disconnected before
 * the path arrives. Reduced motion renders the static path immediately.
 */

const DRAW_MS = 230
const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)"
const MIN_OFFSET = 12
const MAX_OFFSET = 44
const MIN_VISIBLE_DISTANCE = 18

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
  // Gentle perpendicular bend, proportional to chord distance.
  let px = -uy
  let py = ux
  if (py > 0 || (py === 0 && px < 0)) {
    px = -px
    py = -py
  }
  const offset = Math.min(MAX_OFFSET, Math.max(MIN_OFFSET, dist * 0.18))
  const cx = (from.x + to.x) / 2 + px * offset
  const cy = (from.y + to.y) / 2 + py * offset

  // End tangent of the quadratic at t=1 points from control to tip.
  const tx = to.x - cx
  const ty = to.y - cy
  const tLen = Math.hypot(tx, ty) || 1
  const nx = tx / tLen
  const ny = ty / tLen
  const headLen = 9
  const headHalf = 4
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
  const headRef = React.useRef<SVGPolygonElement | null>(null)
  const animsRef = React.useRef<Animation[]>([])

  const dist = Math.hypot(to.x - from.x, to.y - from.y)
  const show = visible && dist >= MIN_VISIBLE_DISTANCE
  const curve = React.useMemo(() => buildCurve(from, to), [from, to])

  React.useEffect(() => {
    const path = pathRef.current
    const head = headRef.current
    if (!path || !show || reduced) return
    let length = 0
    try {
      length = path.getTotalLength()
    } catch {
      return
    }
    if (!length) return
    for (const anim of animsRef.current.splice(0)) {
      try {
        anim.cancel()
      } catch {
        // Ignore already-cancelled animations.
      }
    }
    path.style.strokeDasharray = String(length)
    const pathAnim = path.animate(
      [{ strokeDashoffset: String(length) }, { strokeDashoffset: "0" }],
      { duration: DRAW_MS, easing: EASE_OUT, fill: "backwards" },
    )
    animsRef.current.push(pathAnim)

    if (head) {
      const headAnim = head.animate(
        [{ opacity: "0" }, { opacity: "1" }],
        {
          duration: 100,
          delay: Math.round(DRAW_MS * 0.55),
          easing: EASE_OUT,
          fill: "backwards",
        },
      )
      animsRef.current.push(headAnim)
    }

    pathAnim.finished
      .catch(() => undefined)
      .finally(() => {
        path.style.strokeDasharray = ""
        path.style.strokeDashoffset = ""
      })
    return () => {
      for (const anim of animsRef.current.splice(0)) {
        try {
          anim.cancel()
        } catch {
          // Ignore already-cancelled animations.
        }
      }
      path.style.strokeDasharray = ""
      path.style.strokeDashoffset = ""
    }
    // Coords arrive fresh via props after the draw; do not redraw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, reduced])

  React.useEffect(() => {
    return () => {
      for (const anim of animsRef.current.splice(0)) {
        try {
          anim.cancel()
        } catch {
          // Ignore already-cancelled animations.
        }
      }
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
        strokeWidth={2}
        strokeLinecap="round"
        strokeOpacity={0.9}
      />
      <polygon
        ref={headRef}
        points={curve.arrowPoints}
        fill="currentColor"
        fillOpacity={0.95}
        stroke="none"
      />
    </svg>
  )
}
