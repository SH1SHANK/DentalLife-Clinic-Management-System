import { Link } from "react-router"
import { cn } from "@/shared/lib/utils"

export type FigureSize = "lead" | "lg" | "md" | "sm"

const FIGURE_SIZE: Record<FigureSize, string> = {
  lead: "text-5xl",
  lg: "text-4xl",
  md: "text-3xl",
  sm: "text-2xl",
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
  return (
    <li>
      <Link
        to={href}
        className="group block rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <span className="block text-meta font-medium text-muted-foreground">{label}</span>
        <span
          className={cn(
            "editorial-figure mt-2 block",
            FIGURE_SIZE[size],
            tone === "ink" && "text-[var(--color-primary-hover)]",
            tone === "warn" && "text-[var(--color-warning-text)]",
            tone === "default" && "text-foreground",
          )}
        >
          {value}
        </span>
        {meter && meter.total > 0 && (
          <span
            aria-hidden="true"
            className="mt-2.5 flex h-1 w-full max-w-40 overflow-hidden rounded-full bg-[var(--color-surface-high)]"
          >
            <span
              className="h-full bg-[var(--color-success)]"
              style={{ width: `${(meter.done / meter.total) * 100}%` }}
            />
            <span
              className="h-full bg-[var(--color-primary)] opacity-60"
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
