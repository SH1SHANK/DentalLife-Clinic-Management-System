import * as React from "react"

/**
 * Sentence-case section heading (Phase 13.6.1): typography and spacing
 * alone establish hierarchy — no decorative accent rules.
 */
export function SectionHeading({
  id,
  title,
  meta,
  action,
}: {
  id?: string
  title: string
  meta?: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <div className="flex items-baseline gap-3">
        <h2
          id={id}
          className="font-heading text-[17px] leading-6 font-semibold tracking-[-0.01em] text-foreground"
        >
          {title}
        </h2>
        {meta && (
          <span className="hidden text-xs text-muted-foreground tabular-nums min-[640px]:inline">{meta}</span>
        )}
      </div>
      {action}
    </div>
  )
}
