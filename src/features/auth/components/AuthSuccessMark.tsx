import * as React from "react"
import { useSpringValue } from "@/shared/lib/spring"
import { cn } from "@/shared/lib/utils"

export function AuthSuccessMark({ className }: { className?: string }) {
  const [draw, setDraw] = useSpringValue(0, "follow")

  React.useEffect(() => {
    setDraw(1)
  }, [setDraw])

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 48"
      className={cn("size-12 shrink-0 text-success-text", className)}
      fill="none"
    >
      <circle
        cx="24"
        cy="24"
        r="20"
        stroke="currentColor"
        strokeOpacity="0.35"
        strokeWidth="2.5"
      />
      <path
        d="M15 24.5l6 6L33 18"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        strokeDasharray={1}
        strokeDashoffset={1 - draw}
      />
    </svg>
  )
}
