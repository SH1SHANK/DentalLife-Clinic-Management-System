import * as React from "react"
import { useSpringValue } from "@/shared/lib/spring"
import { cn } from "@/shared/lib/utils"

/**
 * Restrained success confirmation (Pass II): circle + check drawn via
 * stroke-dashoffset with a pop-spring scale settle. No confetti, no
 * bounce overshoot beyond the pop preset. Reduced motion: the global
 * CSS guard + spring snap render it settled instantly.
 */
export function AuthSuccessMark({ className }: { className?: string }) {
  const [scale, setScale] = useSpringValue(0.7, "pop")
  const [drawn, setDrawn] = React.useState(false)

  React.useEffect(() => {
    setScale(1)
    const raf = requestAnimationFrame(() => setDrawn(true))
    return () => cancelAnimationFrame(raf)
  }, [setScale])

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 48"
      className={cn("size-12 shrink-0 text-success-text", className)}
      style={{ transform: `scale(${scale})` }}
      fill="none"
    >
      <circle
        cx="24"
        cy="24"
        r="20"
        stroke="currentColor"
        strokeOpacity="0.35"
        strokeWidth="2.5"
        pathLength={1}
        style={{
          strokeDasharray: 1,
          strokeDashoffset: drawn ? 0 : 1,
          transition: "stroke-dashoffset 450ms ease-out",
        }}
      />
      <path
        d="M15 24.5l6 6L33 18"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        style={{
          strokeDasharray: 1,
          strokeDashoffset: drawn ? 0 : 1,
          transition: "stroke-dashoffset 350ms ease-out 150ms",
        }}
      />
    </svg>
  )
}
