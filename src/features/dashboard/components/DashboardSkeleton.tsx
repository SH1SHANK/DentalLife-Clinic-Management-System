import { Skeleton } from "@/shared/ui/primitives/skeleton"

const cardClass = "rounded-xl border border-border bg-surface p-4 sm:p-5"

/** SectionHeading mirror: baselined title/meta row, no bottom rule. */
function HeadingSkeleton({ titleWidth, metaWidth }: { titleWidth: string; metaWidth?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <Skeleton className={`h-6 ${titleWidth}`} />
      {metaWidth && <Skeleton className={`h-4 ${metaWidth}`} />}
    </div>
  )
}

/**
 * Structure-matched placeholders mirroring the real dashboard: the same
 * two-column grid, the same display:contents wrappers and order
 * utilities below @lg (Next Up -> Overview -> Upcoming -> Recent), and
 * cards sized by mirrored content rather than arbitrary min-heights.
 */
export function DashboardSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading today’s schedule…</span>
      <div
        aria-hidden="true"
        className="flex flex-col gap-4 @lg:grid @lg:grid-cols-[13fr_7fr] @lg:gap-5"
      >
        <div className="contents @lg:flex @lg:min-w-0 @lg:flex-col @lg:gap-5">
          {/* Next Up timeline: featured row + standard rows */}
          <div className={`${cardClass} order-1`}>
            <HeadingSkeleton titleWidth="w-28" metaWidth="w-24" />
            <div className="mt-2">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-xl px-2.5 py-3 @lg:flex-nowrap @lg:gap-3.5 @lg:px-3">
                <div className="flex w-[52px] shrink-0 flex-col items-end gap-1 @lg:w-[68px]">
                  <Skeleton className="h-5 w-11" />
                  <Skeleton className="h-4 w-14" />
                </div>
                <Skeleton className="size-3 shrink-0 rounded-full" />
                <Skeleton className="size-11 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1">
                  <Skeleton className="h-5 w-3/5" />
                  <Skeleton className="mt-0.5 h-5 w-2/5" />
                </div>
                <Skeleton className="h-8 w-24 shrink-0" />
              </div>
              {[0, 1].map((row) => (
                <div
                  key={row}
                  className="flex flex-wrap items-center gap-x-2.5 gap-y-2 border-t border-border-subtle px-2.5 py-3 @lg:flex-nowrap @lg:gap-3.5 @lg:px-3"
                >
                  <div className="flex w-[52px] shrink-0 flex-col items-end gap-1 @lg:w-[68px]">
                    <Skeleton className="h-5 w-10" />
                    <Skeleton className="h-4 w-12" />
                  </div>
                  <Skeleton className="size-2.5 shrink-0 rounded-full" />
                  <Skeleton className="size-9 shrink-0 rounded-full" />
                  <div className="min-w-0 flex-1">
                    <Skeleton className="h-5 w-2/5" />
                    <Skeleton className="mt-0.5 h-5 w-1/3" />
                  </div>
                  <Skeleton className="h-8 w-24 shrink-0" />
                </div>
              ))}
            </div>
          </div>
          {/* Upcoming appointments: date-block group with item rows */}
          <div className={`${cardClass} order-3`}>
            <HeadingSkeleton titleWidth="w-44" metaWidth="w-20" />
            <div className="mt-4 flex gap-3.5">
              <Skeleton className="size-12 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1">
                <Skeleton className="h-4 w-28" />
                <div className="mt-0.5 divide-y divide-border-subtle">
                  {[0, 1].map((row) => (
                    <div key={row} className="flex items-center gap-3 px-1 py-2.5">
                      <Skeleton className="size-9 shrink-0 rounded-full" />
                      <div className="min-w-0 flex-1">
                        <Skeleton className="h-5 w-2/3" />
                        <Skeleton className="mt-0.5 h-4 w-1/3" />
                      </div>
                      <Skeleton className="h-5 w-12 shrink-0" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="contents @lg:flex @lg:min-w-0 @lg:flex-col @lg:gap-5">
          {/* Today’s overview: count, bar, metrics, attention, activity */}
          <div className={`${cardClass} order-2`}>
            <HeadingSkeleton titleWidth="w-40" metaWidth="w-20" />
            <div className="mt-3 flex items-baseline gap-2.5">
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-5 w-36" />
            </div>
            <Skeleton className="mt-2.5 h-1.5 w-full rounded-full" />
            <div className="mt-3 grid grid-cols-3 gap-2">
              {[0, 1, 2].map((metric) => (
                <div key={metric}>
                  <Skeleton className="h-6 w-10" />
                  <Skeleton className="mt-0.5 h-4 w-16" />
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-1.5">
              <Skeleton className="size-4 shrink-0 rounded-full" />
              <Skeleton className="h-5 w-48" />
            </div>
            <div className="mt-4 border-t border-border pt-3.5">
              <Skeleton className="h-5 w-32" />
              <div className="mt-1 divide-y divide-border">
                {[0, 1].map((row) => (
                  <div key={row} className="flex items-center gap-2.5 py-2.5">
                    <Skeleton className="size-8 shrink-0 rounded-full" />
                    <div className="min-w-0 flex-1">
                      <Skeleton className="h-5 w-32" />
                      <Skeleton className="mt-0.5 h-4 w-40" />
                    </div>
                    <Skeleton className="ml-auto h-6 w-16 shrink-0 rounded-full" />
                    <Skeleton className="h-8 w-20 shrink-0" />
                  </div>
                ))}
              </div>
            </div>
          </div>
          {/* Recent patients */}
          <div className={`${cardClass} order-4`}>
            <HeadingSkeleton titleWidth="w-36" metaWidth="w-24" />
            <div className="mt-1 divide-y divide-border">
              {[0, 1, 2, 3, 4].map((row) => (
                <div key={row} className="flex items-center gap-3 px-1 py-2">
                  <Skeleton className="size-9 shrink-0 rounded-full" />
                  <div className="min-w-0 flex-1">
                    <Skeleton className="h-5 w-36" />
                    <Skeleton className="mt-0.5 h-4 w-24" />
                  </div>
                  <Skeleton className="h-4 w-12 shrink-0" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
