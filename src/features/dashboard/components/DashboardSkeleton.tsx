import { Skeleton } from "@/shared/ui/primitives/skeleton"

const cardClass = "rounded-xl border border-border bg-surface p-4 shadow-elev-1 sm:p-5"

/** Structure-matched placeholders mirroring the two independent columns. */
export function DashboardSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading today’s schedule…</span>
      <div
        aria-hidden="true"
        className="grid grid-cols-1 items-start gap-4 @lg:grid-cols-[13fr_7fr] @lg:gap-5"
      >
        <div className="flex min-w-0 flex-col gap-4 @lg:gap-5">
          {/* Next Up timeline */}
          <div className={`${cardClass} min-h-80`}>
            <div className="flex items-baseline justify-between gap-3 border-b border-border pb-2.5">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="h-4 w-16" />
            </div>
            <div className="mt-4 flex items-center gap-3.5 rounded-xl border border-border px-3.5 py-3">
              <Skeleton className="size-14 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-3/5" />
                <Skeleton className="h-3.5 w-2/5" />
              </div>
              <Skeleton className="h-8 w-24 shrink-0" />
            </div>
            <div className="mt-4 space-y-3.5 pl-1">
              {[0, 1].map((row) => (
                <div key={row} className="flex items-center gap-3">
                  <Skeleton className="size-2.5 shrink-0 rounded-full" />
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-4 w-20" />
                </div>
              ))}
            </div>
          </div>
          {/* Upcoming appointments */}
          <div className={`${cardClass} min-h-56`}>
            <div className="border-b border-border pb-2.5">
              <Skeleton className="h-5 w-44" />
            </div>
            <div className="mt-4 space-y-3">
              {[0, 1].map((row) => (
                <div key={row} className="flex items-center gap-3">
                  <Skeleton className="size-12 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3.5 w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-4 @lg:gap-5">
          {/* Today’s overview */}
          <div className={`${cardClass} min-h-64`}>
            <div className="flex items-baseline justify-between gap-3 border-b border-border pb-2.5">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-16" />
            </div>
            <Skeleton className="mt-4 h-8 w-28" />
            <Skeleton className="mt-3 h-1.5 w-full rounded-full" />
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[0, 1, 2].map((metric) => (
                <div key={metric} className="space-y-1.5">
                  <Skeleton className="h-6 w-10" />
                  <Skeleton className="h-3.5 w-16" />
                </div>
              ))}
            </div>
          </div>
          {/* Recent patients */}
          <div className={`${cardClass} min-h-56`}>
            <div className="border-b border-border pb-2.5">
              <Skeleton className="h-5 w-36" />
            </div>
            <div className="mt-2 divide-y divide-border-subtle">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex items-center gap-3 py-3">
                  <Skeleton className="size-9 shrink-0 rounded-full" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-36" />
                    <Skeleton className="h-3.5 w-24" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
