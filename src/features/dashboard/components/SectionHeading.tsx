import * as React from "react"
import { cn } from "@/shared/lib/utils"

export function SectionHeading({
  id,
  title,
  meta,
  action,
  accent,
}: {
  id?: string
  title: string
  meta?: string
  action?: React.ReactNode
  accent?: string
}) {
  return (
    <div>
      {accent && (
        <span
          aria-hidden="true"
          className={cn("mb-2 block h-[2px] w-8", accent)}
        />
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex items-baseline gap-3">
          <h2 id={id} className="font-heading text-section font-semibold tracking-[-0.01em] text-foreground">
            {title}
          </h2>
          {meta && (
            <span className="text-meta tabular-nums text-muted-foreground">
              {meta}
            </span>
          )}
        </div>
        {action}
      </div>
    </div>
  )
}
