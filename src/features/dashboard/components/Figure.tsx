import * as React from "react"
import { Link } from "react-router"
import { animate, useReducedMotion } from "motion/react"
import { cn } from "@/shared/lib/utils"
import { easeOut } from "@/shared/lib/motion"

export type FigureSize = "lead" | "lg" | "md" | "sm"

const FIGURE_SIZE: Record<FigureSize, string> = {
  lead: "text-2xl font-semibold sm:text-3xl",
  lg: "text-2xl font-semibold",
  md: "text-xl font-semibold",
  sm: "text-xl font-semibold",
}

export function Figure({
  label,
  value,
  note,
  href,
  size,
  tone = "default",
  meter,
}: {
  label: string
  value: number
  note: string
  href: string
  size: FigureSize
  tone?: "default" | "ink" | "warn"
  meter?: { done: number; total: number }
}) {
  const reduceMotion = useReducedMotion()
  const [displayed, setDisplayed] = React.useState(reduceMotion ? value : 0)
  const displayedRef = React.useRef(displayed)

  React.useEffect(() => {
    if (reduceMotion) {
      displayedRef.current = value
      setDisplayed(value)
      return
    }
    const controls = animate(displayedRef.current, value, {
      duration: 0.5,
      ease: easeOut,
      onUpdate: (v) => {
        displayedRef.current = v
        setDisplayed(Math.round(v))
      },
    })
    return () => controls.stop()
  }, [value, reduceMotion])

  return (
    <li>
      <Link
        to={href}
        className="group block rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <span className="block text-meta font-medium text-muted-foreground">{label}</span>
        <span
          aria-label={`${label}: ${value}`}
          className={cn(
            "mt-1.5 block font-heading tracking-[-0.02em] tabular-nums",
            FIGURE_SIZE[size],
            tone === "ink" && "text-primary-hover",
            tone === "warn" && "text-warning-text",
            tone === "default" && "text-text",
          )}
        >
          <span aria-hidden="true">{displayed}</span>
        </span>
        {meter && meter.total > 0 && (
          <span
            aria-hidden="true"
            className="mt-2.5 flex h-1 w-full max-w-40 overflow-hidden rounded-full bg-[var(--color-surface-high)]"
          >
            <span
              className="h-full bg-[var(--color-success)] transition-[width] duration-500 ease-out"
              style={{ width: `${(meter.done / meter.total) * 100}%` }}
            />
            <span
              className="h-full bg-[var(--color-primary)] opacity-60 transition-[width] duration-500 ease-out"
              style={{
                width: `${((meter.total - meter.done) / meter.total) * 100}%`,
              }}
            />
          </span>
        )}
        <span className="mt-1.5 block text-meta leading-snug text-muted-foreground group-hover:text-foreground">
          {note}
        </span>
      </Link>
    </li>
  )
}
