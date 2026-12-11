import { Link } from "react-router"
import { cn } from "@/shared/lib/utils"

export function RailItem({
  to,
  dot,
  title,
  sub,
  right,
}: {
  to: string
  dot: string
  title: string
  sub: string
  right: React.ReactNode
}) {
  return (
    <li>
      <Link
        to={to}
        className="group flex items-center gap-2.5 rounded-sm py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          aria-hidden="true"
          className={cn("size-1.5 shrink-0 rounded-full", dot)}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground underline-offset-4 group-hover:underline">
            {title}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {sub}
          </span>
        </span>
        <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">
          {right}
        </span>
      </Link>
    </li>
  )
}
